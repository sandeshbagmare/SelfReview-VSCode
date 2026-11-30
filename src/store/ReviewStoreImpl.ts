import { err, ok, type Result, type ReviewError } from "../shared/result";
import type { RepositoryId } from "../shared/git";
import type {
  ActivityEntry,
  OperationReceipt,
  ReviewAuthor,
  ReviewDocument,
  ReviewOperationEnvelope,
  ReviewBatchEnvelope,
} from "../shared/review";
import { parseReviewOperation } from "../shared/reviewValidation";
import {
  boundedString,
  exactKeys,
  isId,
  isRecord,
  isSafeInteger,
  utcIso,
  validateJsonSize,
} from "../shared/validation";
import type {
  ReviewStore,
  ReviewSnapshot,
  ReviewOperationResult,
  ReviewMutationContext,
  ReviewStoreListener,
} from "./ReviewStore";
import {
  FilePersistence,
  StorePersistenceError,
  persistenceError,
  type StoredDocument,
  type StoreFileSystem,
} from "./persistence";
import {
  applyCommentOperation,
  type CommentInverse,
} from "./commentOperations";
import { migrateLegacyComments } from "./migrations";
import { parseReviewDocument } from "./schema";
import {
  freeze,
  isUuid,
  operationHash,
  projectSession,
} from "./operations/canonical";

export interface ReviewStoreOptions {
  readonly repositoryRoot: string;
  readonly repositoryId: string;
  readonly clock: () => string;
  readonly createId: () => string;
  readonly filesystem?: StoreFileSystem;
  /** Trusted host registry, never populated from a request or portable JSON. */
  readonly knownSessionIds?: readonly string[];
}

class InvocationCaptureError extends Error {
  constructor(readonly original: unknown) {
    super("store.captureFailure");
  }
}

const receipt = (event: ActivityEntry): OperationReceipt => ({
  operationId: event.operationId,
  operationHash: event.operationHash,
  appliedAtRevision: event.appliedAtRevision,
  entityIds:
    event.entityRefs[0]?.kind === "comment"
      ? [event.entityRefs[0].threadId, ...event.entityRefs.map((ref) => ref.id)]
      : event.entityRefs.map((ref) => ref.id),
});

/** Repository-scoped serialized host boundary. Disk documents never escape as session snapshots. */
export class ReviewStoreImpl implements ReviewStore {
  private readonly persistence: FilePersistence;
  private accepted?: StoredDocument;
  private inverses = new Map<string, CommentInverse>();
  private readonly listeners = new Set<ReviewStoreListener>();
  private readonly known = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: ReviewStoreOptions) {
    this.persistence = new FilePersistence(options);
    for (const id of options.knownSessionIds ?? [])
      if (isUuid(id)) this.known.add(id);
  }

  private enqueue<T>(action: () => Promise<Result<T>>): Promise<Result<T>> {
    const result = this.queue.then(async () => {
      try {
        return await action();
      } catch (error) {
        const uncertain = this.persistence.uncertainError();
        if (uncertain) return this.failure(uncertain);
        if (error instanceof InvocationCaptureError) throw error.original;
        const expected = persistenceError(error);
        if (expected) return this.failure(expected);
        throw error;
      }
    });
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private settleCapture(
    outcome: { error: ReviewError } | { exception: unknown },
  ): Promise<Result<ReviewOperationResult>> {
    return this.enqueue(async () => {
      const uncertain = this.persistence.uncertainError();
      if (uncertain) return this.failure(uncertain);
      if ("exception" in outcome)
        throw new InvocationCaptureError(outcome.exception);
      return this.failure(outcome.error);
    });
  }

  private failure(error: ReviewError): Result<never> {
    if (error.messageKey === "store.commitUncertain" || !this.accepted)
      return err(error);
    return err({
      ...error,
      details: {
        ...error.details,
        sessionId: this.accepted.document.id,
        currentRevision: this.accepted.document.revision,
      },
    });
  }

  private snapshot(): ReviewSnapshot {
    const session = freeze(projectSession(this.accepted!.document));
    return freeze({ session, revision: session.revision });
  }

  private unavailable(): Result<never> {
    return this.failure(
      this.persistence.uncertainError() ?? {
        code: "notAllowed",
        messageKey: "store.notLoaded",
        retryable: false,
      },
    );
  }

  private checkDocument(stored: StoredDocument): Result<StoredDocument> {
    if (stored.document.repositoryId !== this.options.repositoryId)
      return this.failure({
        code: "notAllowed",
        messageKey: "store.repositoryMismatch",
        retryable: false,
      });
    if (!isUuid(stored.document.id))
      return this.failure({
        code: "corruptStore",
        messageKey: "store.unsafeSessionId",
        retryable: false,
      });
    if (stored.document.submissions.length)
      return this.failure({
        code: "notAllowed",
        messageKey: "store.ingestionUnavailable",
        retryable: false,
      });
    return ok(stored);
  }

  load(repositoryId: string): Promise<Result<ReviewSnapshot>> {
    return this.enqueue(async () => {
      if (repositoryId !== this.options.repositoryId || !isId(repositoryId))
        return this.failure({
          code: "notAllowed",
          messageKey: "store.repositoryMismatch",
          retryable: false,
        });
      if (this.persistence.uncertainError()) {
        const reconciled = await this.persistence.reconcile();
        const valid = this.checkDocument(reconciled);
        if (!valid.ok) return valid;
        this.accepted = reconciled;
        freeze(reconciled.document);
        this.inverses.clear();
        this.known.add(reconciled.document.id);
        return ok(this.snapshot());
      }
      const loaded = await this.persistence.withLock(async () => {
        let active = await this.persistence.readActive();
        if (!active) {
          if (this.accepted)
            return this.failure({
              code: "corruptStore",
              messageKey: "store.activeMissing",
              retryable: false,
            });
          const legacy = await this.persistence.readLegacy();
          const now = this.options.clock();
          const id = this.options.createId();
          if (!utcIso(now) || !isUuid(id))
            return this.failure({
              code: "invalidInput",
              messageKey: "store.invalidHostContext",
              retryable: false,
            });
          let document: ReviewDocument;
          if (legacy !== null) {
            const migrated = migrateLegacyComments(legacy, {
              repositoryId,
              sessionId: id,
              now,
              createId: this.options.createId,
            });
            if (!migrated.ok) return this.failure(migrated.error);
            document = migrated.value;
          } else
            document = {
              schemaVersion: 2,
              id,
              repositoryId,
              revision: 0,
              title: "",
              scope: { kind: "working" },
              description: {
                repositoryId: repositoryId as RepositoryId,
                localMarkdown: "",
                syncState: "unpaired",
              },
              threads: [],
              activity: [],
              createdAt: now,
              updatedAt: now,
              submissions: [],
            };
          active = await this.persistence.commit(document, null, 0);
        }
        const valid = this.checkDocument(active);
        if (!valid.ok) return valid;
        await this.persistence.verifyRecovery(active);
        return ok(active);
      });
      if (!loaded.ok) return loaded;
      this.accepted = loaded.value;
      freeze(loaded.value.document);
      this.known.add(loaded.value.document.id);
      this.inverses.clear();
      return ok(this.snapshot());
    });
  }

  getSnapshot(sessionId: string): Promise<Result<ReviewSnapshot>> {
    return this.enqueue(async () => {
      if (!this.accepted || this.persistence.uncertainError())
        return this.unavailable();
      if (sessionId !== this.accepted.document.id)
        return this.failure({
          code: "notFound",
          messageKey: "store.sessionMissing",
          retryable: false,
        });
      return ok(this.snapshot());
    });
  }

  subscribe(listener: ReviewStoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private publish(): void {
    const snapshot = this.snapshot();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        /* A consumer callback cannot undo an acknowledged disk transaction. */
      }
    }
  }

  apply(
    envelope: ReviewOperationEnvelope,
    context: ReviewMutationContext,
  ): Promise<Result<ReviewOperationResult>> {
    try {
      const size = validateJsonSize(envelope, 16 * 1024 * 1024);
      if (!size.ok) return this.settleCapture({ error: size.error });
      if (
        !isRecord(envelope) ||
        !exactKeys(envelope, [
          "operationId",
          "sessionId",
          "expectedRevision",
          "operation",
        ])
      )
        return this.settleCapture({
          error: {
            code: "invalidInput",
            messageKey: "store.invalidEnvelope",
            retryable: false,
          },
        });
      return this.applyBatch(
        {
          sessionId: envelope.sessionId,
          expectedRevision: envelope.expectedRevision,
          operations: [
            {
              operationId: envelope.operationId,
              operation: envelope.operation,
            },
          ],
        },
        context,
      );
    } catch (exception) {
      return this.settleCapture({ exception });
    }
  }

  async applyBatch(
    input: ReviewBatchEnvelope,
    context: ReviewMutationContext,
  ): Promise<Result<ReviewOperationResult>> {
    try {
      const invalidError: ReviewError = {
        code: "invalidInput" as const,
        messageKey: "store.invalidEnvelope",
        retryable: false,
      };
      const invalid = () => this.settleCapture({ error: invalidError });
      const size = validateJsonSize(input, 16 * 1024 * 1024);
      if (!size.ok) return this.settleCapture({ error: size.error });
      const envelope = JSON.parse(JSON.stringify(input)) as ReviewBatchEnvelope;
      if (
        !isRecord(envelope) ||
        !exactKeys(envelope, ["sessionId", "expectedRevision", "operations"]) ||
        !isId(envelope.sessionId) ||
        !isSafeInteger(envelope.expectedRevision) ||
        envelope.expectedRevision < 0 ||
        !Array.isArray(envelope.operations) ||
        !envelope.operations.length ||
        envelope.operations.length > 100 ||
        !context ||
        typeof context.authors?.get !== "function"
      )
        return invalid();
      const ids = new Set<string>();
      const hashes = new Map<string, string>();
      const actors = new Map<string, ReviewAuthor>();
      for (const entry of envelope.operations) {
        if (
          !isRecord(entry) ||
          !exactKeys(entry, ["operationId", "operation"]) ||
          !isId(entry.operationId) ||
          ids.has(entry.operationId)
        )
          return invalid();
        ids.add(entry.operationId);
        const parsed = parseReviewOperation(entry.operation);
        if (!parsed.ok) return this.settleCapture({ error: parsed.error });
        const actor = context.authors.get(entry.operationId);
        if (
          !validateJsonSize(actor, 8192).ok ||
          !isRecord(actor) ||
          !exactKeys(actor, ["id", "displayName", "kind"]) ||
          !isId(actor.id) ||
          !boundedString(actor.displayName, 4096) ||
          (actor.kind !== "user" && actor.kind !== "agent")
        )
          return invalid();
        const author = { ...actor } as unknown as ReviewAuthor;
        actors.set(entry.operationId, author);
        hashes.set(entry.operationId, operationHash(parsed.value, author));
      }
      const requestedIds = [...ids];
      return this.enqueue<ReviewOperationResult>(async () => {
        if (!this.accepted || this.persistence.uncertainError())
          return this.unavailable();
        const accepted = this.accepted;
        const session = projectSession(accepted.document);
        if (envelope.sessionId !== session.id)
          return this.failure({
            code: "notFound",
            messageKey: "store.sessionMissing",
            retryable: false,
          });
        const receipts = new Map(
          session.activity.map((event) => [event.operationId, receipt(event)]),
        );
        const fresh = [];
        for (const entry of envelope.operations) {
          const previous = receipts.get(entry.operationId);
          if (
            previous &&
            previous.operationHash !== hashes.get(entry.operationId)
          )
            return this.failure({
              code: "idempotencyConflict",
              messageKey: "store.idempotencyConflict",
              retryable: false,
            });
          if (!previous)
            fresh.push({
              operationId: entry.operationId,
              operation: JSON.parse(
                JSON.stringify(entry.operation),
              ) as typeof entry.operation,
            });
        }
        if (!fresh.length)
          return ok(
            freeze({
              ...this.snapshot(),
              receipts: requestedIds.map((id) => receipts.get(id)!),
              replayed: true,
            }),
          );
        if (envelope.expectedRevision !== session.revision)
          return this.failure({
            code: "revisionConflict",
            messageKey: "store.revisionConflict",
            retryable: false,
          });
        if (session.revision >= Number.MAX_SAFE_INTEGER)
          return this.failure({
            code: "sizeLimit",
            messageKey: "store.revisionLimit",
            retryable: false,
          });
        const now = this.options.clock();
        if (!utcIso(now)) return this.failure(invalidError);
        const usedIds = new Set([
          session.id,
          ...session.threads.flatMap((thread) => [
            thread.id,
            ...thread.comments.map((comment) => comment.id),
          ]),
          ...session.activity.flatMap((event) => [
            event.id,
            ...event.entityRefs.map((ref) => ref.id),
          ]),
        ]);
        const createId = () => {
          const id = this.options.createId();
          if (!isUuid(id) || usedIds.has(id))
            throw new StorePersistenceError({
              code: "invalidInput",
              messageKey: "store.invalidGeneratedId",
              retryable: false,
            });
          usedIds.add(id);
          return id;
        };
        const stagedInverses = new Map(this.inverses);
        let candidate = session;
        for (const entry of fresh) {
          const result = applyCommentOperation(candidate, entry.operation, {
            author: actors.get(entry.operationId)!,
            now,
            createId,
            operationId: entry.operationId,
            operationHash: hashes.get(entry.operationId)!,
            revision: session.revision + 1,
            inverses: stagedInverses,
          });
          if (!result.ok) return this.failure(result.error);
          candidate = result.value.session;
          receipts.set(entry.operationId, receipt(result.value.activity));
        }
        const document = parseReviewDocument({ ...candidate, submissions: [] });
        if (!document.ok) return this.failure(document.error);
        const stored = await this.persistence.withLock(() =>
          this.persistence.commit(
            document.value,
            accepted.fingerprint,
            session.revision,
          ),
        );
        this.accepted = stored;
        freeze(stored.document);
        this.inverses = stagedInverses;
        this.publish();
        return ok(
          freeze({
            ...this.snapshot(),
            receipts: requestedIds.map((id) => receipts.get(id)!),
            replayed: false,
          }),
        );
      });
    } catch (exception) {
      return this.settleCapture({ exception });
    }
  }

  switchSession(sessionId: string): Promise<Result<ReviewSnapshot>> {
    return this.enqueue(async () => {
      if (!this.accepted || this.persistence.uncertainError())
        return this.unavailable();
      if (sessionId === this.accepted.document.id) return ok(this.snapshot());
      if (!isUuid(sessionId) || !this.known.has(sessionId))
        return this.failure({
          code: "notFound",
          messageKey: "store.sessionMissing",
          retryable: false,
        });
      const switched = await this.persistence.withLock(async () => {
        const accepted = this.accepted!;
        const active = await this.persistence.readActive();
        if (!active || active.fingerprint !== accepted.fingerprint)
          return this.failure({
            code: "revisionConflict",
            messageKey: "store.externalChange",
            retryable: false,
          });
        await this.persistence.verifyRecovery(active);
        const target = await this.persistence.readSession(sessionId);
        if (!target)
          return this.failure({
            code: "notFound",
            messageKey: "store.sessionMissing",
            retryable: false,
          });
        const checked = this.checkDocument(target);
        if (!checked.ok) return checked;
        if (target.document.id !== sessionId)
          return this.failure({
            code: "corruptStore",
            messageKey: "store.sessionMismatch",
            retryable: false,
          });
        return ok(await this.persistence.activate(target, accepted));
      });
      if (!switched.ok) return switched;
      this.accepted = switched.value;
      freeze(switched.value.document);
      this.inverses.clear();
      this.publish();
      return ok(this.snapshot());
    });
  }
}
