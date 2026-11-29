import { err, ok, type Result } from "./result";
import type { ReviewAnchor, ReviewOperation } from "./review";
import {
  boundedString,
  isStringEnum,
  exactKeys,
  isId,
  isRecord,
  isSafeInteger,
  safePath,
  utf8Length,
} from "./validation";

export const severities = [
  "blocker",
  "major",
  "minor",
  "nit",
  "suggestion",
  "question",
] as const;
export const reviewTags = [
  "bug",
  "security",
  "performance",
  "style",
  "test",
  "docs",
] as const;
const validTags = (value: unknown): boolean =>
  Array.isArray(value) &&
  value.length <= 6 &&
  value.every((tag) => isStringEnum(tag, reviewTags)) &&
  new Set(value).size === value.length;
const validBody = (value: unknown): boolean =>
  boundedString(value, 64 * 1024) && value.trim().length > 0;
const validSeverity = (value: unknown): boolean =>
  isStringEnum(value, severities);

/** Validates portable anchors without interpreting them as filesystem paths. */
export function validAnchor(value: unknown): value is ReviewAnchor {
  if (!isRecord(value)) return false;
  if (value.kind === "review") return exactKeys(value, ["kind"]);
  if (value.kind === "file")
    return exactKeys(value, ["kind", "path"]) && safePath(value.path);
  return (
    value.kind === "range" &&
    exactKeys(
      value,
      [
        "kind",
        "path",
        "side",
        "startLine",
        "endLine",
        "contextHash",
        "mapping",
      ],
      ["snapshotId", "blobOid", "legacyCommitHash"],
    ) &&
    safePath(value.path) &&
    (value.side === "old" || value.side === "new") &&
    isSafeInteger(value.startLine) &&
    isSafeInteger(value.endLine) &&
    value.startLine > 0 &&
    value.endLine >= value.startLine &&
    boundedString(value.contextHash, 4096) &&
    isStringEnum(value.mapping, ["current", "outdated", "unmapped"]) &&
    (value.snapshotId === undefined || isId(value.snapshotId)) &&
    (value.blobOid === undefined || isId(value.blobOid)) &&
    (value.legacyCommitHash === undefined ||
      boundedString(value.legacyCommitHash, 256))
  );
}

/** Validates complete command payloads before a store or handler sees them. */
export function parseReviewOperation(value: unknown): Result<ReviewOperation> {
  const invalid = () =>
    err({
      code: "invalidInput",
      messageKey: "review.invalidOperation",
      retryable: false,
    });
  if (!isRecord(value)) return invalid();
  if (
    (typeof value.body === "string" && utf8Length(value.body) > 64 * 1024) ||
    (typeof value.promptOverride === "string" &&
      utf8Length(value.promptOverride) > 16 * 1024)
  )
    return err({
      code: "sizeLimit",
      messageKey: "review.sizeLimit",
      retryable: false,
    });
  let valid = false;
  switch (value.type) {
    case "thread.add":
      valid =
        exactKeys(
          value,
          ["type", "anchor", "severity", "tags", "body"],
          ["promptOverride"],
        ) &&
        validAnchor(value.anchor) &&
        validSeverity(value.severity) &&
        validTags(value.tags) &&
        validBody(value.body) &&
        (value.promptOverride === undefined ||
          boundedString(value.promptOverride, 16 * 1024));
      break;
    case "thread.update":
      valid =
        exactKeys(
          value,
          ["type", "threadId"],
          ["severity", "tags", "promptOverride"],
        ) &&
        isId(value.threadId) &&
        (value.severity !== undefined ||
          value.tags !== undefined ||
          value.promptOverride !== undefined) &&
        (value.severity === undefined || validSeverity(value.severity)) &&
        (value.tags === undefined || validTags(value.tags)) &&
        (value.promptOverride === undefined ||
          value.promptOverride === null ||
          boundedString(value.promptOverride, 16 * 1024));
      break;
    case "comment.reply":
      valid =
        exactKeys(value, ["type", "threadId", "body"]) &&
        isId(value.threadId) &&
        validBody(value.body);
      break;
    case "comment.edit":
      valid =
        exactKeys(value, ["type", "threadId", "commentId", "body"]) &&
        isId(value.threadId) &&
        isId(value.commentId) &&
        validBody(value.body);
      break;
    case "comment.delete":
      valid =
        exactKeys(value, ["type", "threadId", "commentId"]) &&
        isId(value.threadId) &&
        isId(value.commentId);
      break;
    case "thread.setStatus":
      valid =
        exactKeys(value, ["type", "threadId", "status"]) &&
        isId(value.threadId) &&
        (value.status === "open" || value.status === "resolved");
      break;
    case "review.undo":
      valid =
        exactKeys(value, ["type", "targetOperationId"]) &&
        isId(value.targetOperationId);
      break;
  }
  return valid ? ok(value as unknown as ReviewOperation) : invalid();
}
