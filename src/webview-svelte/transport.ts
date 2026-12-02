import type {
  DiffDocument,
  DiffFileSummary,
  NormalizedFilePatch,
} from "../shared/diff";
import type { RepositoryId, ReviewScope } from "../shared/git";
import type { ReviewOperationEnvelope } from "../shared/review";
import type { ReviewOperationResult } from "../store/ReviewStore";
import { err, type Result } from "../shared/result";
import { parseReviewOperation } from "../shared/reviewValidation";
import {
  exactKeys,
  isId,
  isRecord,
  isSafeInteger,
  validScope,
  validateJsonSize,
} from "../shared/validation";
import {
  parseBootstrap,
  parseDocument,
  parseFailure,
  parsePatch,
  parseSnapshot,
  type SliceBootstrap,
} from "../panel/sliceData";
import type { ReviewSnapshot } from "../store/ReviewStore";

export interface ReviewTransport {
  connectWorkspace(signal?: AbortSignal): Promise<Result<SliceBootstrap>>;
  getReview(
    sessionId: string,
    repositoryId: RepositoryId,
    signal?: AbortSignal,
  ): Promise<Result<ReviewSnapshot>>;
  getDiff(
    repositoryId: RepositoryId,
    scope: ReviewScope,
    signal?: AbortSignal,
  ): Promise<Result<DiffDocument>>;
  getPatch(
    summary: DiffFileSummary,
    signal?: AbortSignal,
  ): Promise<Result<NormalizedFilePatch>>;
  applyReview(
    envelope: ReviewOperationEnvelope,
    repositoryId: RepositoryId,
    signal?: AbortSignal,
  ): Promise<Result<ReviewOperationResult>>;
  dispose(): void;
}
export interface ReviewTransportOptions {
  readonly postMessage: (message: unknown) => void;
  readonly target: Pick<Window, "addEventListener" | "removeEventListener">;
}
const unavailable = (): Result<never> =>
  err({
    code: "ioFailure",
    messageKey: "app.connectionFailed",
    retryable: true,
  });
const cancelled = (): Result<never> =>
  err({
    code: "cancelled",
    messageKey: "review.cancelled",
    retryable: true,
  });
const invalidResponse = (): Result<never> =>
  err({
    code: "invalidInput",
    messageKey: "review.invalidResponse",
    retryable: false,
  });

const MIB = 1024 * 1024;
const RESPONSE_BYTES = 18 * MIB;
const RESPONSE_SERIALIZED_BYTES = 108 * MIB;

function ownValue(value: object, key: string): unknown {
  const property = Object.getOwnPropertyDescriptor(value, key);
  return property && "value" in property ? property.value : undefined;
}

function parseResult<T>(
  response: unknown,
  parseValue: (value: unknown) => Result<T>,
): Result<T> {
  if (!isRecord(response)) return invalidResponse();
  const okValue = ownValue(response, "ok");
  if (okValue === true) {
    if (!exactKeys(response, ["ok", "value"])) return invalidResponse();
    return parseValue(ownValue(response, "value"));
  }
  if (okValue !== false || !exactKeys(response, ["ok", "error"]))
    return invalidResponse();
  return parseFailure(ownValue(response, "error")) as Result<T>;
}

function validRequest(
  type: "bootstrap" | "review.get" | "review.apply" | "diff.get" | "diff.patch",
  payload: Record<string, unknown>,
): boolean {
  switch (type) {
    case "bootstrap":
      return exactKeys(payload, []);
    case "review.get":
      return exactKeys(payload, ["sessionId"]) && isId(payload.sessionId);
    case "review.apply":
      return (
        exactKeys(payload, [
          "operationId",
          "sessionId",
          "expectedRevision",
          "operation",
        ]) &&
        isId(payload.operationId) &&
        isId(payload.sessionId) &&
        isSafeInteger(payload.expectedRevision) &&
        payload.expectedRevision >= 0 &&
        parseReviewOperation(payload.operation).ok
      );
    case "diff.get":
      return (
        exactKeys(payload, ["repositoryId", "scope"]) &&
        isId(payload.repositoryId) &&
        validScope(payload.scope)
      );
    case "diff.patch":
      return (
        exactKeys(payload, ["snapshotId", "fileId"]) &&
        isId(payload.snapshotId) &&
        isId(payload.fileId)
      );
  }
}

function parseApplyResult(
  value: unknown,
  repositoryId: RepositoryId,
  sessionId: string,
  operationId: string,
  expectedRevision: number,
): Result<ReviewOperationResult> {
  if (
    !isRecord(value) ||
    !exactKeys(value, ["session", "revision", "receipts", "replayed"]) ||
    !isSafeInteger(value.revision) ||
    value.revision < expectedRevision ||
    typeof value.replayed !== "boolean" ||
    !Array.isArray(value.receipts) ||
    value.receipts.length !== 1
  )
    return invalidResponse();
  const snapshot = parseSnapshot(
    { session: value.session, revision: value.revision },
    repositoryId,
  );
  if (!snapshot.ok || snapshot.value.session.id !== sessionId)
    return invalidResponse();
  const receipt = value.receipts[0];
  if (
    !isRecord(receipt) ||
    !exactKeys(receipt, [
      "operationId",
      "operationHash",
      "appliedAtRevision",
      "entityIds",
    ]) ||
    receipt.operationId !== operationId ||
    typeof receipt.operationHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(receipt.operationHash) ||
    !isSafeInteger(receipt.appliedAtRevision) ||
    receipt.appliedAtRevision < 1 ||
    receipt.appliedAtRevision > value.revision ||
    !Array.isArray(receipt.entityIds) ||
    receipt.entityIds.length < 1 ||
    receipt.entityIds.length > 10_000 ||
    !receipt.entityIds.every(isId)
  )
    return invalidResponse();
  return {
    ok: true,
    value: {
      ...snapshot.value,
      receipts: [
        receipt as unknown as ReviewOperationResult["receipts"][number],
      ],
      replayed: value.replayed,
    },
  };
}

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };

let sequence = 0;
let cachedApi: { postMessage(message: unknown): void } | null | undefined;
function defaultPostMessage(): ((message: unknown) => void) | undefined {
  if (cachedApi === undefined) {
    try {
      cachedApi =
        typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : null;
    } catch {
      cachedApi = null;
    }
  }
  return cachedApi?.postMessage.bind(cachedApi);
}

/** Creates the restricted four-route client transport. */
export function createReviewTransport(
  options?: ReviewTransportOptions,
): ReviewTransport {
  const target =
    options?.target ?? (typeof window === "undefined" ? undefined : window);
  const postMessage = options?.postMessage ?? defaultPostMessage();
  const pending = new Map<string, () => void>();
  let disposed = false;

  function request<T>(
    type:
      "bootstrap" | "review.get" | "review.apply" | "diff.get" | "diff.patch",
    payload: Record<string, unknown>,
    parse: (value: unknown) => Result<T>,
    signal: AbortSignal | undefined,
    timeoutMs: number,
  ): Promise<Result<T>> {
    if (disposed || signal?.aborted) return Promise.resolve(cancelled());
    try {
      if (!validRequest(type, payload))
        return Promise.resolve(invalidResponse());
    } catch {
      return Promise.resolve(invalidResponse());
    }
    if (!target || !postMessage) return Promise.resolve(unavailable());

    const requestId = `review-${++sequence}`;
    return new Promise((resolve) => {
      let settled = false;
      const cleanup = (): void => {
        clearTimeout(timeout);
        try {
          target.removeEventListener("message", onMessage);
        } catch {
          // Cleanup failure must not prevent the request from settling.
        }
        try {
          signal?.removeEventListener("abort", onAbort);
        } catch {
          // Cleanup failure must not prevent the request from settling.
        }
        pending.delete(requestId);
      };
      const finish = (result: Result<T>): void => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      };
      const onAbort = (): void => finish(cancelled());
      const onMessage = (event: Event): void => {
        try {
          const data = (event as MessageEvent<unknown>).data;
          if (!isRecord(data)) return;
          if (
            ownValue(data, "protocolVersion") !== 1 ||
            ownValue(data, "type") !== "response" ||
            ownValue(data, "requestId") !== requestId
          )
            return;
          const size = validateJsonSize(
            data,
            RESPONSE_BYTES,
            RESPONSE_SERIALIZED_BYTES,
          );
          if (!size.ok) {
            finish(err(size.error));
            return;
          }
          if (
            !exactKeys(data, ["protocolVersion", "type", "requestId", "result"])
          ) {
            finish(invalidResponse());
            return;
          }
          finish(parseResult(ownValue(data, "result"), parse));
        } catch {
          finish(invalidResponse());
        }
      };
      const timeout = setTimeout(() => finish(unavailable()), timeoutMs);
      pending.set(requestId, () => finish(cancelled()));
      try {
        target.addEventListener("message", onMessage);
        signal?.addEventListener("abort", onAbort, { once: true });
        if (signal?.aborted || disposed) {
          finish(cancelled());
          return;
        }
        postMessage({ protocolVersion: 1, requestId, type, payload });
      } catch {
        finish(unavailable());
      }
    });
  }

  return {
    connectWorkspace: (signal) =>
      request("bootstrap", {}, parseBootstrap, signal, 10_000),
    getReview: (sessionId, repositoryId, signal) =>
      request(
        "review.get",
        { sessionId },
        (value) => {
          const snapshot = parseSnapshot(value, repositoryId);
          if (!snapshot.ok) return snapshot;
          return snapshot.value.session.id === sessionId
            ? snapshot
            : invalidResponse();
        },
        signal,
        10_000,
      ),
    getDiff: (repositoryId, scope, signal) =>
      request(
        "diff.get",
        { repositoryId, scope },
        (value) => parseDocument(value, repositoryId, scope),
        signal,
        65_000,
      ),
    getPatch: (summary, signal) => {
      let captured: DiffFileSummary;
      try {
        const projection: Record<string, unknown> = {};
        for (const key of [
          "fileId",
          "snapshotId",
          "status",
          "additions",
          "deletions",
          "isBinary",
        ])
          projection[key] = ownValue(summary, key);
        for (const key of ["oldPath", "newPath"] as const) {
          const path = ownValue(summary, key);
          if (path !== undefined) projection[key] = path;
        }
        const size = validateJsonSize(projection, 64 * 1024);
        if (!size.ok) return Promise.resolve(err(size.error));
        captured = projection as unknown as DiffFileSummary;
      } catch {
        return Promise.resolve(invalidResponse());
      }
      const snapshotId = captured.snapshotId;
      const fileId = captured.fileId;
      return request(
        "diff.patch",
        { snapshotId, fileId },
        (value) => parsePatch(value, captured),
        signal,
        65_000,
      );
    },
    applyReview: (envelope, repositoryId, signal) =>
      request(
        "review.apply",
        envelope as unknown as Record<string, unknown>,
        (value) =>
          parseApplyResult(
            value,
            repositoryId,
            envelope.sessionId,
            envelope.operationId,
            envelope.expectedRevision,
          ),
        signal,
        10_000,
      ),
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const cancel of [...pending.values()]) cancel();
    },
  };
}

/** Connects the current review workspace through the restricted transport. */
const defaultTransport = createReviewTransport();
export function connectWorkspace(
  signal?: AbortSignal,
): Promise<Result<SliceBootstrap>> {
  return defaultTransport.connectWorkspace(signal);
}
