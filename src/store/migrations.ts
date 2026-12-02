import { err, ok, type Result } from "../shared/result";
import type { RepositoryId } from "../shared/git";
import type {
  ActivityEntry,
  ReviewAuthor,
  ReviewDocument,
  ReviewTag,
  ReviewThread,
} from "../shared/review";
import {
  boundedString,
  exactKeys,
  isId,
  isRecord,
  isSafeInteger,
  safePath,
  utcIso,
  validateJsonSize,
} from "../shared/validation";
import { parseReviewDocument } from "./schema";
import { canonicalJson, fingerprint, isUuid } from "./operations/canonical";

class InvalidMigrationId extends Error {}

export interface MigrationContext {
  readonly repositoryId: string;
  readonly sessionId: string;
  readonly now: string;
  readonly createId: () => string;
}

/** Converts the complete recovered v1 envelope; the caller preserves its original bytes. */
export function migrateLegacyComments(
  value: unknown,
  context: MigrationContext,
): Result<ReviewDocument> {
  const invalid = (): Result<never> =>
    err({
      code: "corruptStore",
      messageKey: "store.invalidLegacy",
      retryable: false,
    });
  const size = validateJsonSize(value, 16 * 1024 * 1024);
  if (!size.ok) return size;
  if (!isRecord(value) || !exactKeys(value, ["version", "threads"]))
    return invalid();
  if (value.version !== 1)
    return err({
      code: "unsupportedSchema",
      messageKey: "store.unsupportedLegacy",
      retryable: false,
    });
  if (
    !Array.isArray(value.threads) ||
    !isUuid(context.sessionId) ||
    !utcIso(context.now)
  )
    return invalid();
  const authors = new Map<string, ReviewAuthor>();
  const ids = new Set<string>([context.sessionId]);
  const nextId = (): string => {
    const id = context.createId();
    if (!isUuid(id) || ids.has(id)) throw new InvalidMigrationId();
    ids.add(id);
    return id;
  };
  const threads: ReviewThread[] = [];
  const activity: ActivityEntry[] = [];
  const categoryTags: Record<string, ReviewTag> = {
    bug: "bug",
    security: "security",
    perf: "performance",
    style: "style",
  };
  try {
    for (const thread of value.threads) {
      if (
        !isRecord(thread) ||
        !exactKeys(
          thread,
          [
            "id",
            "anchor",
            "status",
            "origin",
            "comments",
            "createdAt",
            "updatedAt",
          ],
          ["severity"],
        ) ||
        !isId(thread.id) ||
        !isRecord(thread.anchor) ||
        !exactKeys(
          thread.anchor,
          ["filePath", "side", "lineNumber", "contextHash"],
          ["commitHash"],
        ) ||
        !safePath(thread.anchor.filePath) ||
        (thread.anchor.side !== "old" && thread.anchor.side !== "new") ||
        !isSafeInteger(thread.anchor.lineNumber) ||
        thread.anchor.lineNumber < 1 ||
        !boundedString(thread.anchor.contextHash, 4096) ||
        (thread.anchor.commitHash !== undefined &&
          !boundedString(thread.anchor.commitHash, 256)) ||
        (thread.origin !== "human" && thread.origin !== "ai") ||
        (thread.status !== "open" &&
          thread.status !== "resolved" &&
          thread.status !== "wontfix") ||
        (thread.severity !== undefined &&
          (typeof thread.severity !== "string" ||
            !["bug", "security", "perf", "style", "info"].includes(
              thread.severity,
            ))) ||
        !Array.isArray(thread.comments) ||
        !thread.comments.length ||
        !utcIso(thread.createdAt) ||
        !utcIso(thread.updatedAt)
      )
        return invalid();
      const comments = [];
      for (const [index, comment] of thread.comments.entries()) {
        if (
          !isRecord(comment) ||
          !exactKeys(comment, ["id", "author", "body", "createdAt"]) ||
          !isId(comment.id) ||
          !boundedString(comment.author, 4096) ||
          !boundedString(comment.body, 64 * 1024) ||
          !utcIso(comment.createdAt)
        )
          return invalid();
        const kind = index === 0 && thread.origin === "ai" ? "agent" : "user";
        const key = JSON.stringify([kind, comment.author]);
        let author = authors.get(key);
        if (!author) {
          author = { id: nextId(), displayName: comment.author, kind };
          authors.set(key, author);
        }
        comments.push({
          id: comment.id,
          author,
          body: comment.body,
          createdAt: comment.createdAt,
        });
      }
      const tag =
        thread.severity === undefined
          ? undefined
          : categoryTags[thread.severity];
      const migrated: ReviewThread = {
        id: thread.id,
        anchor: {
          kind: "range",
          path: thread.anchor.filePath,
          side: thread.anchor.side,
          startLine: thread.anchor.lineNumber,
          endLine: thread.anchor.lineNumber,
          contextHash: thread.anchor.contextHash,
          mapping: "unmapped",
          ...(thread.anchor.commitHash === undefined
            ? {}
            : { legacyCommitHash: thread.anchor.commitHash }),
        },
        severity: "minor",
        tags: tag ? [tag] : [],
        status: thread.status === "open" ? "open" : "resolved",
        comments,
        createdAt: thread.createdAt,
        updatedAt: thread.updatedAt,
      };
      threads.push(migrated);
      if (thread.status === "wontfix") {
        const actor = {
          kind: "system" as const,
          id: "selfreview:migration" as const,
        };
        const marker = {
          kind: "legacy.statusPreserved" as const,
          legacyStatus: "wontfix" as const,
          entityRefs: [{ kind: "thread" as const, id: thread.id }] as const,
        };
        activity.push({
          ...marker,
          actor,
          id: nextId(),
          operationId: nextId(),
          operationHash: fingerprint(
            canonicalJson({ domain: "selfreview.migration.v1", marker, actor }),
          ),
          appliedAtRevision: 1,
          createdAt: context.now,
        });
      }
    }
  } catch (error) {
    if (error instanceof InvalidMigrationId) return invalid();
    throw error;
  }
  const document: ReviewDocument = {
    schemaVersion: 2,
    id: context.sessionId,
    repositoryId: context.repositoryId,
    revision: 1,
    title: "",
    scope: { kind: "working" },
    description: {
      repositoryId: context.repositoryId as RepositoryId,
      localMarkdown: "",
      syncState: "unpaired",
    },
    threads,
    activity,
    createdAt: context.now,
    updatedAt: context.now,
    submissions: [],
  };
  const parsed = parseReviewDocument(document);
  return parsed.ok ? ok(parsed.value) : parsed;
}
