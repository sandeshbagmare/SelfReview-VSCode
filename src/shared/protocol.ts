import { err, ok, type Result } from "./result";
import { validateThemeSnapshot } from "./theme";
import { parseReviewOperation } from "./reviewValidation";
import {
  isRecord,
  exactKeys,
  isId,
  isSafeInteger,
  validScope,
  validLocator,
  isStringEnum,
  MAX_REQUEST_BYTES,
  MAX_REQUEST_SERIALIZED_BYTES,
  remoteLocatorExceedsLimits,
  validateJsonSize,
} from "./validation";

export type RequestType =
  | "bootstrap"
  | "review.get"
  | "review.apply"
  | "diff.get"
  | "diff.content"
  | "diff.patch"
  | "diff.context"
  | "git.planPatch"
  | "git.applyPatch"
  | "git.stageFiles"
  | "git.unstageFiles"
  | "git.discardHunk"
  | "commits.list"
  | "commits.reword"
  | "git.push"
  | "description.pull"
  | "description.push"
  | "export.create"
  | "bridge.copy"
  | "theme.update"
  | "viewer.open";

export interface RequestEnvelope<
  T extends RequestType = RequestType,
  P = unknown,
> {
  readonly protocolVersion: 1;
  readonly requestId: string;
  readonly type: T;
  readonly payload: P;
}

export interface ResponseEnvelope<T> {
  readonly protocolVersion: 1;
  readonly requestId: string;
  readonly type: "response";
  readonly result: Result<T>;
}

const requestTypes: ReadonlySet<string> = new Set<RequestType>([
  "bootstrap",
  "review.get",
  "review.apply",
  "diff.get",
  "diff.content",
  "diff.patch",
  "diff.context",
  "git.planPatch",
  "git.applyPatch",
  "git.stageFiles",
  "git.unstageFiles",
  "git.discardHunk",
  "commits.list",
  "commits.reword",
  "git.push",
  "description.pull",
  "description.push",
  "export.create",
  "bridge.copy",
  "theme.update",
  "viewer.open",
]);

const invalid = (messageKey: string): Result<never> =>
  err({ code: "invalidInput", messageKey, retryable: false });
const unsupported = (): Result<never> =>
  err({
    code: "unsupportedSchema",
    messageKey: "protocol.unsupportedVersion",
    retryable: false,
  });
const isListOfIds = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= 10_000 &&
  value.every(isId) &&
  new Set(value).size === value.length;

function validPayload(
  type: RequestType,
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
    case "diff.content":
      return (
        exactKeys(payload, ["snapshotId", "fileId", "side"]) &&
        isId(payload.snapshotId) &&
        isId(payload.fileId) &&
        isStringEnum(payload.side, ["old", "new"])
      );
    case "diff.context":
      return (
        exactKeys(payload, ["snapshotId", "fileId", "range"]) &&
        isId(payload.snapshotId) &&
        isId(payload.fileId) &&
        isRecord(payload.range) &&
        exactKeys(payload.range, ["startLine", "endLine"]) &&
        isSafeInteger(payload.range.startLine) &&
        isSafeInteger(payload.range.endLine) &&
        payload.range.startLine > 0 &&
        payload.range.endLine >= payload.range.startLine
      );
    case "git.planPatch":
      return (
        exactKeys(payload, ["snapshotId", "selection", "operation"]) &&
        isId(payload.snapshotId) &&
        isRecord(payload.selection) &&
        exactKeys(payload.selection, [
          "fileId",
          "hunkId",
          "firstChange",
          "lastChange",
        ]) &&
        isId(payload.selection.fileId) &&
        isId(payload.selection.hunkId) &&
        isSafeInteger(payload.selection.firstChange) &&
        isSafeInteger(payload.selection.lastChange) &&
        payload.selection.firstChange >= 0 &&
        payload.selection.lastChange >= payload.selection.firstChange &&
        isStringEnum(payload.operation, ["stage", "unstage"])
      );
    case "git.applyPatch":
      return exactKeys(payload, ["planId"]) && isId(payload.planId);
    case "git.stageFiles":
    case "git.unstageFiles":
      return (
        exactKeys(payload, ["snapshotId", "fileIds"]) &&
        isId(payload.snapshotId) &&
        isListOfIds(payload.fileIds)
      );
    case "git.discardHunk":
      return (
        exactKeys(payload, [
          "snapshotId",
          "fileId",
          "hunkId",
          "confirmation",
        ]) &&
        isId(payload.snapshotId) &&
        isId(payload.fileId) &&
        isId(payload.hunkId) &&
        isId(payload.confirmation)
      );
    case "commits.list":
      return exactKeys(payload, ["repositoryId"]) && isId(payload.repositoryId);
    case "commits.reword":
    case "git.push":
      return (
        exactKeys(payload, ["planId", "confirmation"]) &&
        isId(payload.planId) &&
        isId(payload.confirmation)
      );
    case "description.pull":
      return exactKeys(payload, ["locator"]) && validLocator(payload.locator);
    case "description.push":
      return (
        exactKeys(payload, ["locator", "markdown", "expected"]) &&
        validLocator(payload.locator) &&
        typeof payload.markdown === "string" &&
        new TextEncoder().encode(payload.markdown).length <= 1_048_576 &&
        isRecord(payload.expected) &&
        exactKeys(payload.expected, ["token", "mode"]) &&
        isId(payload.expected.token) &&
        isStringEnum(payload.expected.mode, ["conditional", "preflight"])
      );
    case "export.create":
      return (
        exactKeys(payload, ["sessionId", "format"]) &&
        isId(payload.sessionId) &&
        isStringEnum(payload.format, ["markdown", "html"])
      );
    case "bridge.copy":
      return exactKeys(payload, ["sessionId"]) && isId(payload.sessionId);
    case "theme.update":
      return (
        exactKeys(payload, ["snapshot"]) &&
        validateThemeSnapshot(payload.snapshot).ok
      );
    case "viewer.open":
      return (
        exactKeys(payload, ["mode"]) &&
        isStringEnum(payload.mode, ["owner", "readOnly", "static"])
      );
  }
}

export function parseRequestEnvelope(value: unknown): Result<RequestEnvelope> {
  const size = validateJsonSize(
    value,
    MAX_REQUEST_BYTES,
    MAX_REQUEST_SERIALIZED_BYTES,
  );
  if (!size.ok) return size;
  if (
    !isRecord(value) ||
    !exactKeys(value, ["protocolVersion", "requestId", "type", "payload"])
  )
    return invalid("protocol.invalidEnvelope");
  if (value.protocolVersion !== 1) return unsupported();
  if (
    typeof value.requestId !== "string" ||
    value.requestId.length === 0 ||
    value.requestId.length > 128 ||
    !isId(value.requestId)
  )
    return invalid("protocol.invalidRequestId");
  if (typeof value.type !== "string" || !requestTypes.has(value.type))
    return invalid("protocol.invalidType");
  if (
    (value.type === "description.pull" || value.type === "description.push") &&
    isRecord(value.payload) &&
    remoteLocatorExceedsLimits(value.payload.locator)
  )
    return err({
      code: "sizeLimit",
      messageKey: "protocol.remoteSizeLimit",
      retryable: false,
    });
  if (value.type === "review.apply" && isRecord(value.payload)) {
    const operation = parseReviewOperation(value.payload.operation);
    if (!operation.ok) return operation;
  }
  if (
    !isRecord(value.payload) ||
    !validPayload(value.type as RequestType, value.payload)
  )
    return invalid("protocol.invalidPayload");
  return ok(value as unknown as RequestEnvelope);
}
