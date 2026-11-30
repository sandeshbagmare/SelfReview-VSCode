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
  EntityRef,
  ReviewDocument,
  BridgeSubmission,
} from "../shared/review";
export type { ReviewSession, ReviewDocument } from "../shared/review";
import { parseReviewOperation } from "../shared/reviewValidation";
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
      ["snapshotId", "blobOid", "legacyCommitHash"],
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
    (value.blobOid === undefined || safeId(value.blobOid)) &&
    (value.legacyCommitHash === undefined ||
      boundedString(value.legacyCommitHash, 256))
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

function parseEntityRef(value: unknown): value is EntityRef {
  return (
    isRecord(value) &&
    safeId(value.id) &&
    ((value.kind === "thread" && hasExactKeys(value, ["kind", "id"])) ||
      (value.kind === "comment" &&
        hasExactKeys(value, ["kind", "id", "threadId"]) &&
        safeId(value.threadId)))
  );
}

const refKey = (ref: EntityRef): string => `${ref.kind}:${ref.id}`;
const parentId = (ref: EntityRef): string =>
  ref.kind === "thread" ? ref.id : ref.threadId;

function parseActivity(value: unknown): value is ActivityEntry {
  if (
    !isRecord(value) ||
    !safeId(value.id) ||
    !safeId(value.operationId) ||
    typeof value.operationHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(value.operationHash) ||
    !safeInteger(value.appliedAtRevision) ||
    value.appliedAtRevision < 1 ||
    !utcIso(value.createdAt) ||
    !Array.isArray(value.entityRefs) ||
    value.entityRefs.length === 0 ||
    !value.entityRefs.every(parseEntityRef)
  )
    return false;
  const refs = value.entityRefs;
  if (
    new Set(refs.map(refKey)).size !== refs.length ||
    new Set(refs.map(parentId)).size !== 1
  )
    return false;
  const keys = [
    "id",
    "operationId",
    "operationHash",
    "appliedAtRevision",
    "kind",
    "actor",
    "createdAt",
    "entityRefs",
  ];
  if (value.kind === "legacy.statusPreserved")
    return (
      hasExactKeys(value, [...keys, "legacyStatus"]) &&
      value.legacyStatus === "wontfix" &&
      value.appliedAtRevision === 1 &&
      isRecord(value.actor) &&
      hasExactKeys(value.actor, ["id", "kind"]) &&
      value.actor.kind === "system" &&
      value.actor.id === "selfreview:migration" &&
      refs.length === 1 &&
      refs[0]?.kind === "thread"
    );
  if (!parseAuthor(value.actor)) return false;
  if (value.kind === "review.undone")
    return (
      hasExactKeys(value, [...keys, "targetOperationId", "effect"]) &&
      safeId(value.targetOperationId) &&
      isStringEnum(value.effect, ["remove", "restore", "update"])
    );
  if (!hasExactKeys(value, keys)) return false;
  switch (value.kind) {
    case "thread.added":
      return (
        refs.length === 2 &&
        refs[0]?.kind === "thread" &&
        refs[1]?.kind === "comment"
      );
    case "thread.updated":
    case "thread.resolved":
    case "thread.reopened":
      return refs.length === 1 && refs[0]?.kind === "thread";
    case "comment.replied":
    case "comment.edited":
    case "comment.deleted":
      return refs.length === 1 && refs[0]?.kind === "comment";
    case "thread.deleted":
      return (
        refs.length >= 2 &&
        refs[0]?.kind === "thread" &&
        refs.slice(1).every((ref) => ref.kind === "comment")
      );
    default:
      return false;
  }
}

function parseActivityEntries(value: unknown): value is ActivityEntry[] {
  return Array.isArray(value) && value.every(parseActivity);
}

/** Resolves body-free history without pretending it authenticates locally edited data. */
function validActivityHistory(
  threads: readonly ReviewThread[],
  activity: readonly ActivityEntry[],
): boolean {
  const threadIds = new Set(threads.map((thread) => thread.id));
  const comments = new Map<string, string>();
  const roots = new Map<string, string>();
  const orderEdges = new Map<string, Set<string>>();
  const rememberOrder = (ids: readonly string[]): void => {
    for (let index = 0; index < ids.length; index++) {
      const id = ids[index]!;
      if (!orderEdges.has(id)) orderEdges.set(id, new Set());
      if (index > 0) orderEdges.get(ids[index - 1]!)!.add(id);
    }
  };
  const remember = (refs: readonly EntityRef[]): boolean => {
    for (const ref of refs) {
      if (ref.kind === "thread") threadIds.add(ref.id);
      else {
        const parent = comments.get(ref.id);
        if (parent !== undefined && parent !== ref.threadId) return false;
        comments.set(ref.id, ref.threadId);
      }
    }
    if (refs[0]?.kind === "thread" && refs[1]?.kind === "comment") {
      const root = roots.get(refs[0].id);
      if (root !== undefined && root !== refs[1].id) return false;
      roots.set(refs[0].id, refs[1].id);
    }
    return true;
  };
  for (const thread of threads) {
    roots.set(thread.id, thread.comments[0]!.id);
    for (const comment of thread.comments) comments.set(comment.id, thread.id);
    rememberOrder(thread.comments.map((comment) => comment.id));
  }
  for (const entry of activity) {
    if (
      entry.kind === "thread.deleted" ||
      entry.kind === "comment.deleted" ||
      (entry.kind === "review.undone" && entry.effect === "remove")
    ) {
      if (!remember(entry.entityRefs)) return false;
      if (entry.entityRefs[0]?.kind === "thread")
        rememberOrder(entry.entityRefs.slice(1).map((ref) => ref.id));
    }
  }
  // Recorded relative order must remain consistent even for fully deleted threads.
  const indegree = new Map([...orderEdges.keys()].map((id) => [id, 0]));
  for (const edges of orderEdges.values())
    for (const id of edges) indegree.set(id, indegree.get(id)! + 1);
  const ready = [...indegree]
    .filter(([, degree]) => degree === 0)
    .map(([id]) => id);
  for (let index = 0; index < ready.length; index++) {
    for (const id of orderEdges.get(ready[index]!)!) {
      const remaining = indegree.get(id)! - 1;
      indegree.set(id, remaining);
      if (remaining === 0) ready.push(id);
    }
  }
  if (ready.length !== orderEdges.size) return false;
  const earlier = new Map<string, ActivityEntry>();
  const seen = new Set<string>();
  for (const entry of activity) {
    const refs = entry.entityRefs;
    if (
      !refs.every(
        (ref) =>
          threadIds.has(parentId(ref)) &&
          (ref.kind === "thread" || comments.get(ref.id) === ref.threadId),
      )
    )
      return false;
    if (
      (entry.kind === "thread.added" || entry.kind === "thread.deleted") &&
      roots.get(refs[0].id) !== refs[1]!.id
    )
      return false;
    if (
      (entry.kind === "comment.replied" || entry.kind === "comment.deleted") &&
      roots.get(parentId(refs[0])) === refs[0].id
    )
      return false;
    if (
      (entry.kind === "thread.added" &&
        refs.some((ref) => seen.has(refKey(ref)))) ||
      (entry.kind === "comment.replied" && seen.has(refKey(refs[0])))
    )
      return false;
    if (entry.kind === "review.undone") {
      const target = earlier.get(entry.targetOperationId);
      if (
        !target ||
        target.kind === "review.undone" ||
        target.kind === "legacy.statusPreserved"
      )
        return false;
      const effect =
        target.kind === "thread.added" || target.kind === "comment.replied"
          ? "remove"
          : target.kind === "thread.deleted" ||
              target.kind === "comment.deleted"
            ? "restore"
            : "update";
      if (
        entry.effect !== effect ||
        refs.length !== target.entityRefs.length ||
        !refs.every(
          (ref, index) =>
            refKey(ref) === refKey(target.entityRefs[index]!) &&
            parentId(ref) === parentId(target.entityRefs[index]!),
        )
      )
        return false;
    }
    earlier.set(entry.operationId, entry);
    for (const ref of refs) seen.add(refKey(ref));
  }
  return true;
}

const sessionFields = [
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
] as const;

function activityRevisionsAreOrdered(
  activity: readonly ActivityEntry[],
): boolean {
  return activity.every(
    (entry, index) =>
      index === 0 ||
      entry.appliedAtRevision >= activity[index - 1]!.appliedAtRevision,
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
  if (!hasExactKeys(value, sessionFields)) return error("review.unknownField");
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
    !parseActivityEntries(value.activity) ||
    !activityRevisionsAreOrdered(value.activity) ||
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
  if (!validActivityHistory(value.threads, value.activity))
    return error("review.invalidActivity");
  return ok(value as unknown as ReviewSession);
}

/** Validates the disk/bridge extension without relaxing strict session snapshots. */
export function parseReviewDocument(value: unknown): Result<ReviewDocument> {
  if (!isRecord(value)) return error("review.invalidDocument");
  const size = validateJsonSize(value, 16 * 1024 * 1024);
  if (!size.ok)
    return size.error.code === "sizeLimit"
      ? sizeError()
      : error("review.invalidDocument");
  if (value.schemaVersion !== 2) return unsupported();
  if (!hasExactKeys(value, [...sessionFields, "submissions"]))
    return error("review.unknownField");
  const projected: Record<string, unknown> = {};
  for (const key of sessionFields) projected[key] = value[key];
  const session = parseReviewSession(projected);
  if (!session.ok) return session;
  if (!Array.isArray(value.submissions))
    return error("review.invalidSubmissions");
  if (value.submissions.length > 100) return sizeError();
  const ids = new Set<string>();
  let baseRevision: number | undefined;
  for (const submission of value.submissions) {
    if (
      !isRecord(submission) ||
      !hasExactKeys(
        submission,
        ["operationId", "sessionId", "baseRevision", "clientId", "operation"],
        ["displayName"],
      ) ||
      typeof submission.operationId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        submission.operationId,
      ) ||
      ids.has(submission.operationId) ||
      submission.sessionId !== session.value.id ||
      !safeInteger(submission.baseRevision) ||
      submission.baseRevision < 0 ||
      (baseRevision !== undefined &&
        submission.baseRevision !== baseRevision) ||
      typeof submission.clientId !== "string" ||
      !/^[A-Za-z0-9._-]{1,64}$/.test(submission.clientId) ||
      (submission.displayName !== undefined &&
        (typeof submission.displayName !== "string" ||
          [...submission.displayName].length < 1 ||
          [...submission.displayName].length > 80))
    )
      return error("review.invalidSubmissions");
    const operation = parseReviewOperation(submission.operation);
    if (!operation.ok) return operation;
    if (
      operation.value.type !== "comment.reply" &&
      operation.value.type !== "thread.setStatus"
    )
      return error("review.invalidSubmissions");
    ids.add(submission.operationId);
    baseRevision = submission.baseRevision;
  }
  return ok({
    ...session.value,
    submissions: value.submissions as BridgeSubmission[],
  });
}
