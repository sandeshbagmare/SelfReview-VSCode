import {
  parseRequestEnvelope,
  type ResponseEnvelope,
} from "../shared/protocol";
import type {
  FileId,
  RepositoryId,
  ReviewScope,
  SnapshotId,
} from "../shared/git";
import { err, type Result } from "../shared/result";
import { isId, isRecord } from "../shared/validation";

interface DispatchContext {
  readonly trusted: boolean;
  readonly readOnly: boolean;
  readonly bootstrap: () => Promise<Result<unknown>>;
  readonly getReview?: (sessionId: string) => Promise<Result<unknown>>;
  readonly getDiff?: (
    repositoryId: RepositoryId,
    scope: ReviewScope,
  ) => Promise<Result<unknown>>;
  readonly getPatch?: (
    snapshotId: SnapshotId,
    fileId: FileId,
  ) => Promise<Result<unknown>>;
  readonly onUnexpectedFailure?: () => void;
}

const readRequests = new Set([
  "bootstrap",
  "review.get",
  "diff.get",
  "diff.patch",
  "diff.content",
  "diff.context",
  "commits.list",
]);
const denied = (messageKey: string): Result<never> =>
  err({ code: "notAllowed", messageKey, retryable: false });

/** Rejects untrusted input and unavailable routes before host operations run. */
export async function dispatchRequest(
  input: unknown,
  context: DispatchContext,
): Promise<ResponseEnvelope<unknown> | null> {
  let response:
    ((result: Result<unknown>) => ResponseEnvelope<unknown>) | undefined;
  try {
    if (
      !isRecord(input) ||
      !isId(input.requestId) ||
      input.requestId.length > 128
    )
      return null;
    const requestId = input.requestId;
    response = (result) => ({
      protocolVersion: 1,
      type: "response",
      requestId,
      result,
    });
    const parsed = parseRequestEnvelope(input);
    if (!parsed.ok) return response(parsed);
    if (!context.trusted)
      return response(denied("protocol.workspaceUntrusted"));
    if (context.readOnly && !readRequests.has(parsed.value.type))
      return response(denied("protocol.readOnly"));
    if (parsed.value.type !== "bootstrap")
      return response(denied("protocol.routeNotAvailable"));
    return response(await context.bootstrap());
  } catch {
    return (
      response?.(
        err({
          code: "ioFailure",
          messageKey: "protocol.unexpectedFailure",
          retryable: true,
        }),
      ) ?? null
    );
  }
}
