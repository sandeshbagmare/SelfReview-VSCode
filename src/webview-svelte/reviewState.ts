import { parseUnifiedPatch } from "../diff/parser";
import { createSourceSelection, type SourceSelection } from "../diff/viewModel";
import type { DiffDocument, DiffFileModel } from "../shared/diff";
import type { FileId, RepositoryId, SnapshotId } from "../shared/git";
import { err, ok, type Result, type ReviewError } from "../shared/result";
import type { ReviewOperationEnvelope } from "../shared/review";
import {
  parseBootstrap,
  parseDocument,
  parseFailure,
  parsePatch,
  parseSnapshot,
  type SliceBootstrap,
} from "../panel/sliceData";
import type { DiffMode, FileRequest, LoadState } from "./diff/types";
import type { ReviewTransport } from "./transport";

export interface ReviewClientState {
  readonly bootstrap: LoadState<SliceBootstrap>;
  readonly document: LoadState<DiffDocument>;
  readonly files: ReadonlyMap<FileId, LoadState<DiffFileModel>>;
  readonly mode: DiffMode;
  readonly selection?: SourceSelection;
}

export interface ReviewState {
  getSnapshot(): ReviewClientState;
  subscribe(listener: (state: ReviewClientState) => void): () => void;
  load(): Promise<void>;
  refresh(): Promise<void>;
  requestFile(request: FileRequest): Promise<void>;
  select(selection: SourceSelection): void;
  setMode(mode: DiffMode): void;
  addComment(body: string): Promise<Result<void>>;
  dispose(): void;
}

const unexpected = (): ReviewError => ({
  code: "ioFailure",
  messageKey: "protocol.unexpectedFailure",
  retryable: true,
});
const invalidResponse = (): ReviewError => ({
  code: "invalidInput",
  messageKey: "review.invalidResponse",
  retryable: false,
});
function controlledError(value: unknown): ReviewError {
  const parsed = parseFailure(value);
  return parsed.ok ? invalidResponse() : parsed.error;
}

/** Owns client generations, lazy file states and visual source selection. */
export function createReviewState(transport: ReviewTransport): ReviewState {
  let state: ReviewClientState = {
    bootstrap: { status: "notLoaded" },
    document: { status: "notLoaded" },
    files: new Map(),
    mode: "split",
  };
  const listeners = new Set<(state: ReviewClientState) => void>();
  const fileRequests = new Map<FileId, Promise<void>>();
  let generation = 0;
  let disposed = false;
  let abortController: AbortController | undefined;
  let currentContext:
    | {
        readonly generation: number;
        readonly repositoryId: RepositoryId;
        readonly sessionId: string;
        readonly revision: number;
        snapshotId?: SnapshotId;
      }
    | undefined;
  let activeLoad:
    | { readonly generation: number; readonly promise: Promise<void> }
    | undefined;

  const isCurrent = (requestGeneration: number): boolean =>
    !disposed && generation === requestGeneration;

  const publish = (update: Partial<ReviewClientState>): void => {
    if (disposed) return;
    state = { ...state, ...update };
    for (const listener of [...listeners]) {
      if (disposed) break;
      try {
        listener(state);
      } catch {
        // An observer cannot interrupt delivery to the remaining subscribers.
      }
    }
  };

  function beginLoad(): Promise<void> {
    generation++;
    const requestGeneration = generation;
    abortController?.abort();
    abortController = new AbortController();
    fileRequests.clear();
    currentContext = undefined;
    activeLoad = undefined;
    let publishedBootstrap = false;

    const signal = abortController.signal;
    let finish!: () => void;
    const promise = new Promise<void>((resolve) => {
      finish = resolve;
    });
    activeLoad = { generation: requestGeneration, promise };
    publish({
      bootstrap: { status: "loading" },
      document: { status: "notLoaded" },
      files: new Map(),
      selection: undefined,
    });
    if (!isCurrent(requestGeneration)) {
      finish();
      return promise;
    }

    void (async () => {
      try {
        if (!isCurrent(requestGeneration)) return;
        const result = await transport.connectWorkspace(signal);
        if (!isCurrent(requestGeneration)) return;
        if (!result.ok) {
          publish({
            bootstrap: {
              status: "error",
              error: controlledError(result.error),
            },
          });
          return;
        }

        const checkedBootstrap = parseBootstrap(result.value);
        if (!checkedBootstrap.ok) {
          publish({
            bootstrap: { status: "error", error: checkedBootstrap.error },
          });
          return;
        }
        const bootstrap = checkedBootstrap.value;
        const loaded = bootstrap.activeSession;
        if (!loaded) {
          publish({ bootstrap: { status: "ready", value: bootstrap } });
          publishedBootstrap = true;
          return;
        }

        const repositoryId = loaded.session.repositoryId as RepositoryId;
        const checkedSnapshot = parseSnapshot(loaded, repositoryId);
        if (!checkedSnapshot.ok) {
          publish({
            bootstrap: { status: "error", error: checkedSnapshot.error },
          });
          return;
        }
        const session = checkedSnapshot.value;
        const repository = bootstrap.repositories.find(
          (candidate) => candidate.id === repositoryId,
        );
        if (!repository) {
          publish({
            bootstrap: { status: "error", error: invalidResponse() },
          });
          return;
        }

        publish({ bootstrap: { status: "ready", value: bootstrap } });
        if (!isCurrent(requestGeneration)) return;
        publishedBootstrap = true;
        currentContext = {
          generation: requestGeneration,
          repositoryId,
          sessionId: session.session.id,
          revision: session.revision,
        };
        publish({ document: { status: "loading" }, files: new Map() });
        if (!isCurrent(requestGeneration)) return;
        const captured = await transport.getDiff(
          repositoryId,
          session.session.scope,
          signal,
        );
        const context = currentContext;
        if (
          !isCurrent(requestGeneration) ||
          !context ||
          context.sessionId !== session.session.id ||
          context.revision !== session.revision
        )
          return;
        if (!captured.ok) {
          publish({
            document: {
              status: "error",
              error: controlledError(captured.error),
            },
          });
          return;
        }

        const checkedDocument = parseDocument(
          captured.value,
          repositoryId,
          session.session.scope,
        );
        if (!checkedDocument.ok) {
          publish({
            document: { status: "error", error: checkedDocument.error },
          });
          return;
        }
        const activeContext = currentContext;
        if (!activeContext) return;
        activeContext.snapshotId = checkedDocument.value.snapshotId;
        publish({
          document: { status: "ready", value: checkedDocument.value },
        });
      } catch {
        if (isCurrent(requestGeneration)) {
          publish({
            bootstrap: publishedBootstrap
              ? state.bootstrap
              : { status: "error", error: unexpected() },
            document: { status: "error", error: unexpected() },
          });
        }
      }
    })().finally(() => {
      if (activeLoad?.promise === promise) activeLoad = undefined;
      finish();
    });
    return promise;
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      if (disposed) return () => {};
      listeners.add(listener);
      try {
        listener(state);
      } catch {
        // A new observer cannot block its own subscription cleanup.
      }
      return () => listeners.delete(listener);
    },
    load() {
      if (disposed) return Promise.resolve();
      if (activeLoad?.generation === generation) return activeLoad.promise;
      if (state.bootstrap.status === "ready") return Promise.resolve();
      return beginLoad();
    },
    refresh() {
      return disposed ? Promise.resolve() : beginLoad();
    },
    requestFile(request) {
      if (
        disposed ||
        !currentContext ||
        currentContext.generation !== generation ||
        !currentContext.snapshotId ||
        request.snapshotId !== currentContext.snapshotId ||
        state.document.status !== "ready"
      )
        return Promise.resolve();
      const summary = state.document.value.files.find(
        (file) => file.fileId === request.fileId,
      );
      if (!summary) return Promise.resolve();
      const existing = fileRequests.get(request.fileId);
      if (existing) return existing;
      if (state.files.get(request.fileId)?.status === "ready")
        return Promise.resolve();

      const requestGeneration = generation;
      const requestContext = currentContext;
      const controller = abortController;
      const files = new Map(state.files);
      files.set(request.fileId, { status: "loading" });
      let resolvePromise!: () => void;
      const promise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });
      fileRequests.set(request.fileId, promise);
      publish({ files });
      if (!isCurrent(requestGeneration)) {
        if (fileRequests.get(request.fileId) === promise)
          fileRequests.delete(request.fileId);
        resolvePromise();
        return promise;
      }
      void (async () => {
        try {
          const result = await transport.getPatch(summary, controller?.signal);
          const context = currentContext;
          if (
            !isCurrent(requestGeneration) ||
            context !== requestContext ||
            context?.snapshotId !== request.snapshotId
          )
            return;
          if (!result.ok) {
            const next = new Map(state.files);
            next.set(request.fileId, {
              status: "error",
              error: controlledError(result.error),
            });
            publish({ files: next });
            return;
          }

          const checkedPatch = parsePatch(result.value, summary);
          if (!checkedPatch.ok) {
            const next = new Map(state.files);
            next.set(request.fileId, {
              status: "error",
              error: checkedPatch.error,
            });
            publish({ files: next });
            return;
          }
          const parsed = parseUnifiedPatch(checkedPatch.value);
          const next = new Map(state.files);
          next.set(
            request.fileId,
            parsed.ok
              ? { status: "ready", value: parsed.value }
              : { status: "error", error: parsed.error },
          );
          publish({ files: next });
        } catch {
          if (!isCurrent(requestGeneration)) return;
          const next = new Map(state.files);
          next.set(request.fileId, {
            status: "error",
            error: unexpected(),
          });
          publish({ files: next });
        }
      })().finally(() => {
        if (fileRequests.get(request.fileId) === promise)
          fileRequests.delete(request.fileId);
        resolvePromise();
      });
      return promise;
    },
    select(selection) {
      if (
        disposed ||
        !currentContext ||
        currentContext.generation !== generation ||
        selection.snapshotId !== currentContext.snapshotId ||
        state.document.status !== "ready" ||
        (selection.side !== "old" && selection.side !== "new")
      )
        return;
      const file = state.files.get(selection.fileId);
      if (file?.status !== "ready") return;
      const resolved = createSourceSelection(
        file.value,
        selection.hunkId,
        selection.rowId,
        selection.side,
      );
      if (!resolved.ok || resolved.value.line !== selection.line) return;
      publish({ selection: resolved.value });
    },
    setMode(mode) {
      if (disposed || (mode !== "split" && mode !== "unified")) return;
      if (state.mode !== mode) publish({ mode });
    },
    async addComment(body) {
      const ready = state.bootstrap;
      const selection = state.selection;
      const doc = state.document;
      const context = currentContext;
      if (
        disposed ||
        ready.status !== "ready" ||
        !ready.value.activeSession ||
        doc.status !== "ready" ||
        !selection ||
        !context ||
        context.generation !== generation ||
        context.snapshotId !== selection.snapshotId
      )
        return err(invalidResponse());
      const session = ready.value.activeSession;
      const summary = doc.value.files.find(
        (file) =>
          file.fileId === selection.fileId &&
          file.snapshotId === selection.snapshotId,
      );
      const path =
        selection.side === "new" ? summary?.newPath : summary?.oldPath;
      if (!summary || !path) return err(invalidResponse());
      const requestGeneration = generation;
      let envelope: ReviewOperationEnvelope;
      try {
        envelope = {
          operationId: globalThis.crypto.randomUUID(),
          sessionId: session.session.id,
          expectedRevision: session.revision,
          operation: {
            type: "thread.add",
            anchor: {
              kind: "range",
              path,
              side: selection.side,
              startLine: selection.line,
              endLine: selection.line,
              snapshotId: selection.snapshotId,
              contextHash: "0".repeat(64),
              mapping: "unmapped",
            },
            severity: "minor",
            tags: [],
            body,
          },
        };
      } catch {
        return err(unexpected());
      }
      try {
        const result = await transport.applyReview(
          envelope,
          context.repositoryId,
          abortController?.signal,
        );
        if (!isCurrent(requestGeneration))
          return err({
            code: "cancelled",
            messageKey: "review.cancelled",
            retryable: true,
          });
        if (!result.ok) return err(controlledError(result.error));
        if (
          result.value.session.id !== session.session.id ||
          result.value.session.repositoryId !== context.repositoryId ||
          result.value.revision < session.revision
        )
          return err(invalidResponse());
        const active = currentContext;
        if (!active || active !== context) return err(invalidResponse());
        currentContext = { ...active, revision: result.value.revision };
        publish({
          bootstrap: {
            status: "ready",
            value: { ...ready.value, activeSession: result.value },
          },
        });
        return ok(undefined);
      } catch {
        return err(
          isCurrent(requestGeneration)
            ? unexpected()
            : {
                code: "cancelled",
                messageKey: "review.cancelled",
                retryable: true,
              },
        );
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      generation++;
      abortController?.abort();
      abortController = undefined;
      activeLoad = undefined;
      currentContext = undefined;
      fileRequests.clear();
      listeners.clear();
      transport.dispose();
    },
  };
}
