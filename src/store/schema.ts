import { err, ok, type Result } from "../shared/result";
import type {
  ActivityEntry,
  DescriptionState,
  ReviewAnchor,
  ReviewComment,
  ReviewSession,
  ReviewThread,
  ReviewAuthor,
  ReviewTag,
} from "../shared/review";
export type { ReviewSession } from "../shared/review";
import {
  isRecord,
  exactKeys as hasExactKeys,
  isId as safeId,
  boundedString,
  safePath,
  utcIso,
  isSafeInteger as safeInteger,
  validScope as parseScope,
  validLocator,
  validRevision,
  utf8Length,
  isStringEnum,
  validateJsonSize,
} from "../shared/validation";

const MAX_TITLE_CODE_POINTS = 256;
const MAX_DESCRIPTION_BYTES = 1024 * 1024;
const MAX_COMMENT_BYTES = 64 * 1024;
const MAX_PROMPT_BYTES = 16 * 1024;
const MAX_THREADS = 10_000;
const MAX_COMMENTS = 100_000;
const severity = new Set<string>([
  "blocker",
  "major",
  "minor",
  "nit",
  "suggestion",
  "question",
]);
const tags = new Set<ReviewTag>([
  "bug",
  "security",
  "performance",
  "style",
  "test",
  "docs",
]);
const status = new Set(["open", "resolved"]);
const authorKinds = new Set(["user", "agent"]);
const anchorKinds = new Set(["review", "file", "range"]);
const mappings = new Set(["current", "outdated", "unmapped"]);
const sides = new Set(["old", "new"]);

const stringValue = (value: unknown): value is string =>
  typeof value === "string";
const positiveInteger = (value: unknown): value is number =>
  safeInteger(value) && value > 0;
const error = (messageKey: string): Result<never> =>
  err({ code: "invalidInput", messageKey, retryable: false });
const sizeError = (): Result<never> =>
  err({ code: "sizeLimit", messageKey: "review.sizeLimit", retryable: false });
const unsupported = (): Result<never> =>
  err({
    code: "unsupportedSchema",
    messageKey: "review.unsupportedSchema",
    retryable: false,
  });

function parseDescription(value: unknown): value is DescriptionState {
  return (
    isRecord(value) &&
    hasExactKeys(
      value,
      ["repositoryId", "localMarkdown", "syncState"],
      ["baseMarkdown", "remoteRevision", "pairing"],
    ) &&
    safeId(value.repositoryId) &&
    boundedString(value.localMarkdown, MAX_DESCRIPTION_BYTES) &&
    (value.baseMarkdown === undefined ||
      boundedString(value.baseMarkdown, MAX_DESCRIPTION_BYTES)) &&
    (value.remoteRevision === undefined ||
      validRevision(value.remoteRevision)) &&
    (value.pairing === undefined || validLocator(value.pairing)) &&
    isStringEnum(value.syncState, [
      "unpaired",
      "inSync",
      "localChanges",
      "remoteChanged",
      "conflict",
    ])
  );
}

function parseAuthor(value: unknown): value is ReviewAuthor {
  return (
    isRecord(value) &&
    hasExactKeys(value, ["id", "displayName", "kind"]) &&
    safeId(value.id) &&
    boundedString(value.displayName, 4096) &&
    typeof value.kind === "string" &&
    authorKinds.has(value.kind)
  );
}

function parseAnchor(value: unknown): value is ReviewAnchor {
  if (
    !isRecord(value) ||
    typeof value.kind !== "string" ||
    !anchorKinds.has(value.kind)
  )
    return false;
  if (value.kind === "review") return hasExactKeys(value, ["kind"]);
  if (value.kind === "file")
    return hasExactKeys(value, ["kind", "path"]) && safePath(value.path);
  return (
    hasExactKeys(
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
      ["snapshotId", "blobOid"],
    ) &&
    safePath(value.path) &&
    typeof value.side === "string" &&
    sides.has(value.side) &&
    positiveInteger(value.startLine) &&
    positiveInteger(value.endLine) &&
    value.startLine <= value.endLine &&
    boundedString(value.contextHash, 4096) &&
    typeof value.mapping === "string" &&
    mappings.has(value.mapping) &&
    (value.snapshotId === undefined || safeId(value.snapshotId)) &&
    (value.blobOid === undefined || safeId(value.blobOid))
  );
}

function parseComment(value: unknown): value is ReviewComment {
  return (
    isRecord(value) &&
    hasExactKeys(value, ["id", "author", "body", "createdAt"], ["updatedAt"]) &&
    safeId(value.id) &&
    parseAuthor(value.author) &&
    boundedString(value.body, MAX_COMMENT_BYTES) &&
    utcIso(value.createdAt) &&
    (value.updatedAt === undefined || utcIso(value.updatedAt))
  );
}

function parseThread(value: unknown): value is ReviewThread {
  if (
    !isRecord(value) ||
    !hasExactKeys(
      value,
      [
        "id",
        "anchor",
        "severity",
        "tags",
        "status",
        "comments",
        "createdAt",
        "updatedAt",
      ],
      ["promptOverride"],
    )
  )
    return false;
  if (
    !safeId(value.id) ||
    !parseAnchor(value.anchor) ||
    typeof value.severity !== "string" ||
    !severity.has(value.severity) ||
    !Array.isArray(value.tags) ||
    value.tags.length > 6
  )
    return false;
  if (
    !value.tags.every(
      (tag) => typeof tag === "string" && tags.has(tag as ReviewTag),
    ) ||
    new Set(value.tags).size !== value.tags.length
  )
    return false;
  if (
    typeof value.status !== "string" ||
    !status.has(value.status) ||
    !Array.isArray(value.comments) ||
    value.comments.length === 0 ||
    !value.comments.every(parseComment)
  )
    return false;
  if (
    !utcIso(value.createdAt) ||
    !utcIso(value.updatedAt) ||
    (value.promptOverride !== undefined &&
      !boundedString(value.promptOverride, MAX_PROMPT_BYTES))
  )
    return false;
  return (
    new Set(value.comments.map((comment) => comment.id)).size ===
    value.comments.length
  );
}

function parseActivity(value: unknown): value is ActivityEntry {
  return (
    isRecord(value) &&
    hasExactKeys(
      value,
      [
        "id",
        "operationId",
        "operationHash",
        "appliedAtRevision",
        "kind",
        "actor",
        "createdAt",
      ],
      ["entityIds"],
    ) &&
    safeId(value.id) &&
    safeId(value.operationId) &&
    safeId(value.operationHash) &&
    safeInteger(value.appliedAtRevision) &&
    value.appliedAtRevision >= 0 &&
    boundedString(value.kind, 256) &&
    parseAuthor(value.actor) &&
    utcIso(value.createdAt) &&
    (value.entityIds === undefined ||
      (Array.isArray(value.entityIds) && value.entityIds.every(safeId)))
  );
}

export function parseReviewSession(value: unknown): Result<ReviewSession> {
  if (!isRecord(value)) return error("review.invalidDocument");
  const size = validateJsonSize(value, 16 * 1024 * 1024);
  if (!size.ok)
    return size.error.code === "sizeLimit"
      ? sizeError()
      : error("review.invalidDocument");
  if (
    typeof value.title === "string" &&
    [...value.title].length > MAX_TITLE_CODE_POINTS
  )
    return sizeError();
  if (
    isRecord(value.description) &&
    [value.description.localMarkdown, value.description.baseMarkdown].some(
      (text) =>
        typeof text === "string" && utf8Length(text) > MAX_DESCRIPTION_BYTES,
    )
  )
    return sizeError();
  if (Array.isArray(value.threads)) {
    if (value.threads.length > MAX_THREADS) return sizeError();
    let count = 0;
    for (const thread of value.threads) {
      if (!isRecord(thread)) continue;
      if (
        typeof thread.promptOverride === "string" &&
        utf8Length(thread.promptOverride) > MAX_PROMPT_BYTES
      )
        return sizeError();
      if (Array.isArray(thread.comments)) {
        count += thread.comments.length;
        if (
          count > MAX_COMMENTS ||
          thread.comments.some(
            (comment) =>
              isRecord(comment) &&
              typeof comment.body === "string" &&
              utf8Length(comment.body) > MAX_COMMENT_BYTES,
          )
        )
          return sizeError();
      }
    }
  }
  if (value.schemaVersion !== 2) return unsupported();
  if (
    !hasExactKeys(value, [
      "schemaVersion",
      "id",
      "revision",
      "repositoryId",
      "title",
      "scope",
      "description",
      "threads",
      "activity",
      "createdAt",
      "updatedAt",
    ])
  )
    return error("review.unknownField");
  if (
    !safeId(value.id) ||
    !safeId(value.repositoryId) ||
    !stringValue(value.title) ||
    [...value.title].length > MAX_TITLE_CODE_POINTS ||
    !parseScope(value.scope) ||
    !parseDescription(value.description) ||
    value.description.repositoryId !== value.repositoryId ||
    !utcIso(value.createdAt) ||
    !utcIso(value.updatedAt)
  )
    return error("review.invalidMetadata");
  if (
    !safeInteger(value.revision) ||
    value.revision < 0 ||
    !Array.isArray(value.threads) ||
    value.threads.length > MAX_THREADS ||
    !value.threads.every(parseThread) ||
    !Array.isArray(value.activity) ||
    !value.activity.every(parseActivity) ||
    value.activity.some(
      (entry) => entry.appliedAtRevision > (value.revision as number),
    ) ||
    new Set(value.activity.map((entry) => entry.id)).size !==
      value.activity.length ||
    new Set(value.activity.map((entry) => entry.operationId)).size !==
      value.activity.length
  )
    return error("review.invalidCollections");
  const allComments = value.threads.reduce(
    (count, thread) => count + thread.comments.length,
    0,
  );
  if (
    allComments > MAX_COMMENTS ||
    new Set(value.threads.map((thread) => thread.id)).size !==
      value.threads.length
  )
    return error("review.duplicateEntity");
  const commentIds = value.threads.flatMap((thread) =>
    thread.comments.map((comment) => comment.id),
  );
  if (new Set(commentIds).size !== commentIds.length)
    return error("review.duplicateEntity");
  return ok(value as unknown as ReviewSession);
}
