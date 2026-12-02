import * as filesystem from "node:fs/promises";
import { createHash } from "node:crypto";
import { basename, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseUnifiedPatch } from "../diff/parser";
import type { DiffDocument, NormalizedFilePatch } from "../shared/diff";
import type {
  FileId,
  DiffOptions,
  GitReadOptions,
  GitService,
  RepositoryId,
  RepositoryInfo,
  ReviewScope,
  SnapshotId,
} from "../shared/git";
import { strings } from "../shared/i18n";
import { err, ok, type Result, type ReviewError } from "../shared/result";
import type { ReviewAuthor, ReviewOperationEnvelope } from "../shared/review";
import { boundedString, isId } from "../shared/validation";
import type {
  ReviewOperationResult,
  ReviewSnapshot,
  ReviewStore,
} from "../store/ReviewStore";
import type { ReviewStoreOptions } from "../store/ReviewStoreImpl";
import { persistenceError } from "../store/persistence";
import {
  parseDocument,
  parsePatch,
  projectSnapshot,
  type SliceBootstrap,
} from "./sliceData";
import { createStoreAccess } from "./storeAccess";
import { openDirectoryHandle } from "../store/nativeCleanup";

/** Host-only dependencies; no repository selection authority comes from a request. */
export interface ReviewControllerOptions {
  readonly git: Pick<
    GitService,
    | "discoverRepositories"
    | "getRepository"
    | "getDiff"
    | "getFilePatch"
    | "getContext"
  >;
  readonly createStore?: (options: ReviewStoreOptions) => ReviewStore;
  readonly workspaceUris: () => readonly string[];
  readonly chooseRepository: (
    repositories: readonly RepositoryInfo[],
  ) => Promise<RepositoryId | undefined>;
  readonly isTrusted: () => boolean;
  readonly isReadOnly: () => boolean;
  readonly locale: string;
  readonly clock: () => string;
  readonly createId: () => string;
  readonly getLocalAuthor?: () => ReviewAuthor;
  readonly onUnexpectedFailure?: () => void;
}
const unavailable = (): Result<never> =>
  err({
    code: "notAllowed",
    messageKey: "protocol.routeNotAvailable",
    retryable: false,
  });

const contextChanged = (): Result<never> =>
  err({
    code: "notAllowed",
    messageKey: "review.contextChanged",
    retryable: false,
  });

const unexpected = (): Result<never> =>
  err({
    code: "ioFailure",
    messageKey: "protocol.unexpectedFailure",
    retryable: true,
  });

const knownCodes = new Set<ReviewError["code"]>([
  "invalidInput",
  "sizeLimit",
  "unsupportedSchema",
  "corruptStore",
  "revisionConflict",
  "staleSnapshot",
  "notFound",
  "notAllowed",
  "gitUnavailable",
  "gitFailure",
  "remoteConflict",
  "authentication",
  "offline",
  "cancelled",
  "ioFailure",
  "idempotencyConflict",
  "undoConflict",
  "undoUnavailable",
]);

const isUncertain = (result: Result<unknown>): boolean =>
  !result.ok &&
  result.error.code === "ioFailure" &&
  result.error.messageKey === "store.commitUncertain";

function safeError(value: unknown): ReviewError | undefined {
  try {
    if (typeof value !== "object" || value === null) return undefined;
    const candidate = value as Record<string, unknown>;
    if (
      !knownCodes.has(candidate.code as ReviewError["code"]) ||
      typeof candidate.messageKey !== "string" ||
      candidate.messageKey.length === 0 ||
      !boundedString(candidate.messageKey, 4096) ||
      !/^[a-zA-Z0-9._-]+$/.test(candidate.messageKey) ||
      typeof candidate.retryable !== "boolean"
    )
      return undefined;
    const error: ReviewError = {
      code: candidate.code as ReviewError["code"],
      messageKey: candidate.messageKey,
      retryable: candidate.retryable,
    };
    if (typeof candidate.details === "object" && candidate.details !== null) {
      const source = candidate.details as Record<string, unknown>;
      const details: Record<string, string | number | boolean> = {};
      if (isId(source.sessionId)) details.sessionId = source.sessionId;
      for (const key of [
        "currentRevision",
        "lastAcceptedRevision",
        "candidateRevision",
      ]) {
        const revision = source[key];
        if (
          typeof revision === "number" &&
          Number.isSafeInteger(revision) &&
          revision >= 0
        )
          details[key] = revision;
      }
      if (source.outcome === "unknown" || source.outcome === "uncertain")
        details.outcome = source.outcome;
      if (Object.keys(details).length > 0) error.details = details;
    }
    return error;
  } catch {
    return undefined;
  }
}

function sameScope(left: ReviewScope, right: ReviewScope): boolean {
  if (left.kind !== right.kind) return false;
  switch (left.kind) {
    case "working":
    case "staged":
      return true;
    case "commit":
      return right.kind === "commit" && left.commitOid === right.commitOid;
    case "range":
      return (
        right.kind === "range" &&
        left.startOid === right.startOid &&
        left.endOid === right.endOid
      );
    case "branch":
      return (
        right.kind === "branch" &&
        left.baseRef === right.baseRef &&
        left.headRef === right.headRef
      );
  }
}

function canonicalRoot(uri: string): string | undefined {
  try {
    const path = resolve(normalize(fileURLToPath(uri)));
    return process.platform === "win32" ? path.toLowerCase() : path;
  } catch {
    return undefined;
  }
}

function workspaceKeys(uris: readonly string[]): readonly string[] {
  return [
    ...new Set(
      uris.map(canonicalRoot).filter((key): key is string => key !== undefined),
    ),
  ].sort();
}

function sameWorkspaces(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return (
    left.length === right.length &&
    left.every((key, index) => key === right[index])
  );
}

interface RootState {
  readonly key: string;
  readonly info: RepositoryInfo;
  readonly root: string;
  store?: ReviewStore;
  workspaces: readonly string[];
  registered: boolean;
  load?: Promise<Result<ReviewSnapshot>>;
  snapshot?: ReviewSnapshot;
  recovery?: ReviewError;
  unsubscribe?: () => void;
  attachment?: object;
  document?: DiffDocument;
  captureContextChanged: boolean;
  capture?: AbortController;
  readonly operations: Set<AbortController>;
  patches: Map<string, Promise<Result<NormalizedFilePatch>>>;
}

interface Operation {
  readonly generation: number;
  readonly controller: AbortController;
}

/** Binds the active panel's read requests to an extension-owned saved review. */
export class ReviewController {
  private readonly roots = new Map<string, RootState>();
  private readonly operations = new Set<AbortController>();
  private generation = 0;
  private disposed = false;
  private selected?: RootState;

  constructor(private readonly options: ReviewControllerOptions) {}

  private reportUnexpected(): void {
    try {
      this.options.onUnexpectedFailure?.();
    } catch {
      // Diagnostics must never alter the safe public result.
    }
  }

  private begin(root?: RootState): Operation {
    const controller = new AbortController();
    this.operations.add(controller);
    root?.operations.add(controller);
    return { generation: this.generation, controller };
  }

  private end(operation: Operation, root?: RootState): void {
    this.operations.delete(operation.controller);
    root?.operations.delete(operation.controller);
  }

  private current(operation: Operation, root?: RootState): boolean {
    return (
      !this.disposed &&
      operation.generation === this.generation &&
      !operation.controller.signal.aborted &&
      (!root || (this.selected === root && this.registeredRoot(root)))
    );
  }

  private authority(requireWritable = false): boolean {
    return (
      !this.disposed &&
      this.options.isTrusted() &&
      (!requireWritable || !this.options.isReadOnly())
    );
  }

  private resultError(value: unknown): Result<never> {
    const error = safeError(persistenceError(value) ?? value);
    return error ? err(error) : unexpected();
  }

  private storeFailure(root: RootState, value: unknown): Result<never> {
    const result = this.resultError(value);
    if (!result.ok && isUncertain(result)) {
      root.recovery = result.error;
      this.clearCapture(root);
    }
    return result;
  }

  private rootKey(info: RepositoryInfo): string | undefined {
    const root = canonicalRoot(info.rootUri);
    if (!root || !isId(info.id)) return undefined;
    return `${info.id}\0${root}`;
  }

  private label(info: RepositoryInfo, root: string): string {
    return basename(root) || info.id;
  }

  private attach(root: RootState, operation: Operation): void {
    const generation = operation.generation;
    const sessionId = root.snapshot?.session.id;
    const attachment = {};
    root.attachment = attachment;
    root.unsubscribe = root.store?.subscribe((value) => {
      if (
        this.generation !== generation ||
        this.selected !== root ||
        root.attachment !== attachment ||
        !this.registeredRoot(root) ||
        root.recovery
      )
        return;
      const projected = projectSnapshot(value, root.info.id);
      if (
        !projected.ok ||
        projected.value.session.id !== sessionId ||
        (root.snapshot && projected.value.revision <= root.snapshot.revision)
      )
        return;
      const scopeChanged =
        root.snapshot !== undefined &&
        !sameScope(root.snapshot.session.scope, projected.value.session.scope);
      if (scopeChanged) this.clearCapture(root, undefined, true);
      root.snapshot = projected.value;
    });
  }

  private select(root: RootState | undefined): void {
    if (this.selected === root) return;
    if (this.selected) this.detach(this.selected);
    this.selected = root;
  }

  private detach(root: RootState): void {
    this.clearCapture(root);
    root.attachment = undefined;
    const unsubscribe = root.unsubscribe;
    root.unsubscribe = undefined;
    unsubscribe?.();
  }

  private clearCapture(
    root: RootState,
    except?: AbortController,
    contextChanged = false,
  ): void {
    root.capture?.abort();
    root.capture = undefined;
    for (const operation of root.operations) {
      if (operation === except) continue;
      operation.abort();
      root.operations.delete(operation);
    }
    root.document = undefined;
    root.patches.clear();
    root.captureContextChanged ||= contextChanged;
  }

  private createRoot(
    info: RepositoryInfo,
    workspaces: readonly string[],
  ): Result<RootState> {
    const key = this.rootKey(info);
    const root = canonicalRoot(info.rootUri);
    if (!key || !root)
      return err({
        code: "invalidInput",
        messageKey: "review.invalidResponse",
        retryable: false,
      });
    const existing = this.roots.get(key);
    if (existing) {
      existing.workspaces = workspaces;
      existing.registered = true;
      return ok(existing);
    }
    if (!this.options.createStore) return unavailable();
    try {
      const state: RootState = {
        key,
        info,
        root: fileURLToPath(info.rootUri),
        workspaces,
        registered: true,
        captureContextChanged: false,
        operations: new Set(),
        patches: new Map(),
      };
      state.store = this.options.createStore({
        repositoryRoot: state.root,
        repositoryId: info.id,
        clock: this.options.clock,
        createId: this.options.createId,
        filesystem: createStoreAccess(
          state.root,
          { ...filesystem, openDirectoryHandle },
          () =>
            this.roots.get(key) === state &&
            this.authority(true) &&
            this.registeredRoot(state),
        ),
      });
      this.roots.set(key, state);
      return ok(state);
    } catch (error) {
      this.reportUnexpected();
      return this.resultError(error);
    }
  }

  private load(root: RootState): Promise<Result<ReviewSnapshot>> {
    if (root.load) return root.load;
    if (root.snapshot && !root.recovery)
      return Promise.resolve(ok(root.snapshot));
    const store = root.store;
    if (!store) return Promise.resolve(unavailable());
    const pending = (async () => {
      try {
        const loaded = await store.load(root.info.id);
        if (!loaded.ok) return this.storeFailure(root, loaded.error);
        const projected = projectSnapshot(loaded.value, root.info.id);
        if (!projected.ok) return projected;
        root.snapshot = projected.value;
        root.recovery = undefined;
        return projected;
      } catch (error) {
        this.reportUnexpected();
        return this.storeFailure(root, error);
      }
    })();
    root.load = pending;
    void pending.finally(() => {
      if (root.load === pending) root.load = undefined;
    });
    return pending;
  }

  private bootstrapValue(
    repositories: readonly { id: RepositoryId; label: string }[],
    activeSession: ReviewSnapshot | null,
    diffState: SliceBootstrap["diffState"],
  ): SliceBootstrap {
    return {
      protocolVersion: 1,
      capabilities: [],
      locale: this.options.locale,
      strings: { ...strings },
      repositories,
      activeSession,
      diffState,
    };
  }

  private availableRoot(root: RootState): boolean {
    return (
      this.authority(true) &&
      this.registeredRoot(root) &&
      sameWorkspaces(
        root.workspaces,
        workspaceKeys(this.options.workspaceUris()),
      )
    );
  }

  private registeredRoot(root: RootState): boolean {
    if (!this.authority() || !root.registered) return false;
    const current = workspaceKeys(this.options.workspaceUris());
    // Discovery may resolve a nested workspace or symlink to its canonical Git root.
    return (
      current.includes(canonicalRoot(root.info.rootUri) ?? "") ||
      (root.workspaces.length > 0 &&
        root.workspaces.every((key) => current.includes(key)))
    );
  }

  private async validateRoot(
    root: RootState,
    operation: Operation,
  ): Promise<Result<true>> {
    if (!this.current(operation, root) || !this.registeredRoot(root))
      return contextChanged();
    const registered = await this.options.git.getRepository(root.info.id);
    if (!this.current(operation, root) || !this.registeredRoot(root))
      return contextChanged();
    if (!registered.ok) {
      if (registered.error.code !== "notFound") return err(registered.error);
      root.registered = false;
      this.clearCapture(root);
      return contextChanged();
    }
    if (this.rootKey(registered.value) !== root.key) {
      root.registered = false;
      this.clearCapture(root);
      return contextChanged();
    }
    return ok(true);
  }
  /** Initializes the current attachment using a native host-selected repository. */
  async bootstrap(): Promise<Result<SliceBootstrap>> {
    if (this.disposed) return contextChanged();
    if (!this.options.isTrusted())
      return this.selected?.recovery
        ? err(this.selected.recovery)
        : err({
            code: "notAllowed",
            messageKey: "protocol.workspaceUntrusted",
            retryable: false,
          });
    if (this.options.isReadOnly())
      return this.selected?.recovery
        ? err(this.selected.recovery)
        : err({
            code: "notAllowed",
            messageKey: "protocol.readOnly",
            retryable: false,
          });
    const operation = this.begin();
    try {
      let root = this.selected;
      const uris = this.options
        .workspaceUris()
        .filter((uri) => canonicalRoot(uri) !== undefined);
      const workspaces = workspaceKeys(uris);
      const unchanged = () =>
        this.current(operation) &&
        this.authority(true) &&
        sameWorkspaces(workspaces, workspaceKeys(this.options.workspaceUris()));
      let repositories: readonly RepositoryInfo[];
      if (root && this.availableRoot(root)) {
        repositories = [root.info];
      } else {
        const discovered = await this.options.git.discoverRepositories(uris, {
          signal: operation.controller.signal,
        });
        if (!unchanged()) return contextChanged();
        if (!discovered.ok) return this.resultError(discovered.error);
        const unique = new Map<string, RepositoryInfo>();
        for (const info of discovered.value) {
          const key = canonicalRoot(info.rootUri);
          if (key && !unique.has(key)) unique.set(key, info);
        }
        repositories = [...unique.values()];
        if (repositories.length === 0) {
          this.select(undefined);
          return ok(this.bootstrapValue([], null, "noRepository"));
        }
        let chosen: RepositoryInfo | undefined;
        if (repositories.length === 1) chosen = repositories[0];
        else {
          const chosenId = await this.options.chooseRepository(repositories);
          if (!unchanged()) return contextChanged();
          chosen = repositories.find((item) => item.id === chosenId);
        }
        if (!chosen)
          return err({
            code: "cancelled",
            messageKey: "review.cancelled",
            retryable: false,
          });
        const registered = await this.options.git.getRepository(chosen.id);
        if (!unchanged()) return contextChanged();
        if (!registered.ok) return this.resultError(registered.error);
        if (
          registered.value.id !== chosen.id ||
          canonicalRoot(registered.value.rootUri) !==
            canonicalRoot(chosen.rootUri)
        )
          return contextChanged();
        if (workspaces.length === 0) return contextChanged();
        const created = this.createRoot(registered.value, workspaces);
        if (!created.ok) return created;
        root = created.value;
      }
      if (!root || !this.current(operation) || !this.authority(true))
        return contextChanged();
      this.select(root);
      const initialValidation = await this.validateRoot(root, operation);
      if (!initialValidation.ok) return initialValidation;
      if (!this.current(operation, root) || !this.authority(true))
        return contextChanged();
      const loaded = await this.load(root);
      if (!loaded.ok) {
        if (isUncertain(loaded)) return loaded;
        if (
          !this.current(operation, root) ||
          !this.authority(true) ||
          !this.registeredRoot(root)
        )
          return contextChanged();
        return loaded;
      }
      const finalValidation = await this.validateRoot(root, operation);
      if (!finalValidation.ok) return finalValidation;
      if (!this.current(operation, root) || !this.authority(true))
        return contextChanged();
      const projected = projectSnapshot(loaded.value, root.info.id);
      if (!projected.ok) return projected;
      if (root.snapshot?.session.id !== projected.value.session.id)
        return contextChanged();
      if (!root.unsubscribe) this.attach(root, operation);
      return ok(
        this.bootstrapValue(
          [{ id: root.info.id, label: this.label(root.info, root.root) }],
          root.snapshot,
          "notLoaded",
        ),
      );
    } catch (error) {
      this.reportUnexpected();
      return this.resultError(error);
    } finally {
      this.end(operation);
    }
  }
  /** Reads only the active saved session attached to this host. */
  async getReview(sessionId: string): Promise<Result<ReviewSnapshot>> {
    const root = this.selected;
    if (!root || !root.store || !this.authority()) return unavailable();
    if (root.recovery) return err(root.recovery);
    if (!this.registeredRoot(root)) return contextChanged();
    if (!root.snapshot || root.snapshot.session.id !== sessionId)
      return err({
        code: "notFound",
        messageKey: "store.sessionMissing",
        retryable: false,
      });
    const operation = this.begin(root);
    try {
      const initialValidation = await this.validateRoot(root, operation);
      if (!initialValidation.ok) return initialValidation;
      if (!this.current(operation, root)) return contextChanged();
      const value = await root.store.getSnapshot(sessionId);
      if (!value.ok) {
        const failure = this.storeFailure(root, value.error);
        if (isUncertain(failure)) return failure;
        if (!this.current(operation, root) || !this.registeredRoot(root))
          return contextChanged();
        return failure;
      }
      const finalValidation = await this.validateRoot(root, operation);
      if (!finalValidation.ok) return finalValidation;
      if (!this.current(operation, root)) return contextChanged();
      const projected = projectSnapshot(value.value, root.info.id);
      if (!projected.ok) return projected;
      if (
        projected.value.session.id !== sessionId ||
        root.snapshot?.session.id !== sessionId ||
        projected.value.revision < root.snapshot.revision
      )
        return contextChanged();
      this.clearCapture(root, operation.controller);
      root.snapshot = projected.value;
      return projected;
    } catch (error) {
      this.reportUnexpected();
      const failure = this.storeFailure(root, error);
      return isUncertain(failure) || this.current(operation, root)
        ? failure
        : contextChanged();
    } finally {
      this.end(operation, root);
    }
  }
  /** Captures only the active session's saved repository and scope. */
  async getDiff(
    repositoryId: RepositoryId,
    scope: ReviewScope,
  ): Promise<Result<DiffDocument>> {
    const root = this.selected;
    const saved = root?.snapshot;
    if (!root || !saved || !this.authority()) return unavailable();
    if (root.recovery) return err(root.recovery);
    if (!this.registeredRoot(root)) return contextChanged();
    if (
      repositoryId !== root.info.id ||
      saved.session.repositoryId !== root.info.id ||
      !sameScope(scope, saved.session.scope)
    )
      return err({
        code: "invalidInput",
        messageKey: "review.contextChanged",
        retryable: false,
      });
    this.clearCapture(root);
    root.captureContextChanged = false;
    const operation = this.begin(root);
    root.capture = operation.controller;
    try {
      const initialValidation = await this.validateRoot(root, operation);
      if (!initialValidation.ok) return initialValidation;
      if (!this.current(operation, root) || root.snapshot !== saved)
        return contextChanged();
      const result = await this.options.git.getDiff(
        root.info.id,
        saved.session.scope,
        {
          signal: operation.controller.signal,
        } satisfies DiffOptions,
      );
      const finalValidation = await this.validateRoot(root, operation);
      if (!finalValidation.ok) return finalValidation;
      if (!this.current(operation, root) || root.snapshot !== saved)
        return contextChanged();
      if (!result.ok) return this.resultError(result.error);
      const document = parseDocument(
        result.value,
        root.info.id,
        saved.session.scope,
      );
      if (!document.ok) return document;
      root.document = document.value;
      return document;
    } catch (error) {
      this.reportUnexpected();
      return this.current(operation, root)
        ? this.resultError(error)
        : contextChanged();
    } finally {
      if (root.capture === operation.controller) root.capture = undefined;
      this.end(operation, root);
    }
  }
  /** Reads a patch only from the current captured document's file set. */
  getPatch(
    snapshotId: SnapshotId,
    fileId: FileId,
  ): Promise<Result<NormalizedFilePatch>> {
    const root = this.selected;
    const document = root?.document;
    if (root?.captureContextChanged) return Promise.resolve(contextChanged());
    if (!root || !document || !this.authority())
      return Promise.resolve(unavailable());
    if (root.recovery) return Promise.resolve(err(root.recovery));
    if (!this.registeredRoot(root)) return Promise.resolve(contextChanged());
    if (snapshotId !== document.snapshotId)
      return Promise.resolve(contextChanged());
    const summary = document.files.find((file) => file.fileId === fileId);
    if (!summary) return Promise.resolve(contextChanged());
    const key = `${snapshotId}\0${fileId}`;
    const existing = root.patches.get(key);
    if (existing) return existing;
    const operation = this.begin(root);
    const pending = (async (): Promise<Result<NormalizedFilePatch>> => {
      try {
        const initialValidation = await this.validateRoot(root, operation);
        if (!initialValidation.ok) return initialValidation;
        if (!this.current(operation, root) || root.document !== document)
          return contextChanged();
        const result = await this.options.git.getFilePatch(snapshotId, fileId, {
          signal: operation.controller.signal,
        } satisfies GitReadOptions);
        const finalValidation = await this.validateRoot(root, operation);
        if (!finalValidation.ok) return finalValidation;
        if (!this.current(operation, root) || root.document !== document)
          return contextChanged();
        if (!result.ok) return this.resultError(result.error);
        return parsePatch(result.value, summary);
      } catch (error) {
        this.reportUnexpected();
        return this.current(operation, root)
          ? this.resultError(error)
          : contextChanged();
      } finally {
        this.end(operation, root);
      }
    })();
    root.patches.set(key, pending);
    void pending.finally(() => {
      if (root.patches.get(key) === pending) root.patches.delete(key);
    });
    return pending;
  }
  /** Applies one host-authoritative inline comment to the captured changed line. */
  async applyReview(
    envelope: ReviewOperationEnvelope,
  ): Promise<Result<ReviewOperationResult>> {
    const root = this.selected;
    const saved = root?.snapshot;
    if (!root || !root.store || !saved || !this.authority(true))
      return unavailable();
    if (root.recovery) return err(root.recovery);
    if (!this.registeredRoot(root)) return contextChanged();
    if (envelope.sessionId !== saved.session.id) return contextChanged();
    const operation = this.begin(root);
    try {
      const initialValidation = await this.validateRoot(root, operation);
      if (!initialValidation.ok) return initialValidation;
      if (!this.current(operation, root) || root.snapshot !== saved)
        return contextChanged();
      const requested = envelope.operation;
      if (requested.type !== "thread.add")
        return err({
          code: "invalidInput",
          messageKey: "review.invalidResponse",
          retryable: false,
        });
      const requestedAnchor = requested.anchor;
      if (requestedAnchor.kind !== "range")
        return err({
          code: "invalidInput",
          messageKey: "review.invalidResponse",
          retryable: false,
        });
      const document = root.document;
      if (!document) return contextChanged();
      if (requestedAnchor.snapshotId !== document.snapshotId)
        return contextChanged();
      const side = requestedAnchor.side;
      const candidates = document.files.filter(
        (file) =>
          (side === "new" ? file.newPath : file.oldPath) ===
          requestedAnchor.path,
      );
      if (candidates.length !== 1) return contextChanged();
      const summary = candidates[0]!;
      const patch = await this.getPatch(document.snapshotId, summary.fileId);
      if (!patch.ok) return patch;
      const model = parseUnifiedPatch(patch.value);
      if (!model.ok) return model;
      const line =
        requestedAnchor.startLine === requestedAnchor.endLine
          ? requestedAnchor.startLine
          : 0;
      const selected = model.value.hunks
        .flatMap((hunk) => hunk.rows)
        .find(
          (row) =>
            row.kind === (side === "new" ? "add" : "delete") &&
            (side === "new" ? row.newLine : row.oldLine) === line,
        );
      if (!selected || !Number.isSafeInteger(line) || line < 1)
        return err({
          code: "invalidInput",
          messageKey: "review.invalidResponse",
          retryable: false,
        });
      const context = await this.options.git.getContext(
        document.snapshotId,
        summary.fileId,
        side,
        { startLine: line, endLine: line },
        { signal: operation.controller.signal },
      );
      const finalValidation = await this.validateRoot(root, operation);
      if (!finalValidation.ok) return finalValidation;
      if (!context.ok) return this.resultError(context.error);
      if (
        !this.current(operation, root) ||
        root.snapshot !== saved ||
        root.document !== document
      )
        return contextChanged();
      const blobOid =
        side === "new" ? patch.value.newBlobOid : patch.value.oldBlobOid;
      const preimage = [
        "selfreview.range-anchor.v1",
        document.snapshotId,
        summary.fileId,
        side === "new" ? patch.value.newPath : patch.value.oldPath,
        side,
        line,
        line,
        blobOid ?? null,
        context.value.map((source) => [
          source.lineNumber,
          source.text,
          source.noFinalNewline,
        ]),
      ] as const;
      const contextHash = createHash("sha256")
        .update(JSON.stringify(preimage), "utf8")
        .digest("hex");
      const anchor = {
        kind: "range" as const,
        path: side === "new" ? patch.value.newPath! : patch.value.oldPath!,
        side,
        startLine: line,
        endLine: line,
        snapshotId: document.snapshotId,
        ...(blobOid === undefined ? {} : { blobOid }),
        contextHash,
        mapping: "current" as const,
      };
      const hostEnvelope: ReviewOperationEnvelope = {
        ...envelope,
        operation: { ...requested, anchor },
      };
      const author =
        this.options.getLocalAuthor?.() ??
        ({
          id: "00000000-0000-4000-8000-000000000001",
          displayName: "You",
          kind: "user",
        } satisfies ReviewAuthor);
      const applied = await root.store.apply(hostEnvelope, {
        authors: new Map([[hostEnvelope.operationId, author]]),
      });
      if (!applied.ok) return this.storeFailure(root, applied.error);
      const projected = projectSnapshot(applied.value, root.info.id);
      if (!projected.ok) return projected;
      if (this.current(operation, root) && root.snapshot === saved) {
        root.snapshot = projected.value;
      }
      return applied;
    } catch (error) {
      this.reportUnexpected();
      const failure = this.storeFailure(root, error);
      return this.current(operation, root) ? failure : contextChanged();
    } finally {
      this.end(operation, root);
    }
  }
  /** Invalidates an attachment while retaining its root-level Store ownership. */
  invalidate(): void {
    if (this.disposed) return;
    this.generation += 1;
    for (const operation of this.operations) operation.abort();
    this.operations.clear();
    for (const root of this.roots.values()) this.detach(root);
  }
  /** Ends extension ownership; panel closure uses invalidate instead. */
  dispose(): void {
    if (this.disposed) return;
    this.invalidate();
    this.disposed = true;
  }
}
