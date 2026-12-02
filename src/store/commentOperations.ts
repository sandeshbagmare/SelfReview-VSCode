import { err, ok, type Result } from "../shared/result";
import type {
  ActivityEntry,
  CommentOperation,
  EntityRef,
  ReviewAuthor,
  ReviewSession,
  ReviewThread,
} from "../shared/review";
import { applyUndo } from "./operations/undo";

export interface CommentInverse {
  readonly operation: Exclude<CommentOperation, { type: "review.undo" }>;
  readonly before?: ReviewThread;
  readonly after?: ReviewThread;
  readonly index: number;
  readonly threadOrder?: readonly string[];
  readonly entityRefs: readonly EntityRef[];
}

export interface CommentMutationContext {
  readonly author: ReviewAuthor;
  readonly now: string;
  readonly createId: () => string;
  readonly operationId: string;
  readonly operationHash: string;
  readonly revision: number;
  readonly inverses: Map<string, CommentInverse>;
}

export interface CommentMutation {
  readonly session: ReviewSession;
  readonly activity: ActivityEntry;
}

/** Applies a validated operation to a staged session, without I/O or accepted-state mutation. */
export function applyCommentOperation(
  session: ReviewSession,
  operation: CommentOperation,
  context: CommentMutationContext,
): Result<CommentMutation> {
  if (operation.type === "review.undo")
    return applyUndo(session, operation.targetOperationId, context);
  const threads = session.threads.slice();
  const index =
    operation.type === "thread.add"
      ? threads.length
      : threads.findIndex((thread) => thread.id === operation.threadId);
  const before = threads[index];
  if (operation.type !== "thread.add" && !before)
    return err({
      code: "notFound",
      messageKey: "store.threadMissing",
      retryable: false,
    });
  let after: ReviewThread | undefined;
  let details: Pick<ActivityEntry, "kind" | "entityRefs">;
  switch (operation.type) {
    case "thread.add": {
      const id = context.createId();
      const commentId = context.createId();
      after = {
        id,
        anchor: operation.anchor,
        severity: operation.severity,
        tags: operation.tags,
        status: "open",
        comments: [
          {
            id: commentId,
            author: context.author,
            body: operation.body,
            createdAt: context.now,
          },
        ],
        createdAt: context.now,
        updatedAt: context.now,
        ...(operation.promptOverride === undefined
          ? {}
          : { promptOverride: operation.promptOverride }),
      };
      details = {
        kind: "thread.added",
        entityRefs: [
          { kind: "thread", id },
          { kind: "comment", id: commentId, threadId: id },
        ],
      };
      break;
    }
    case "thread.update": {
      const updated = { ...before!, updatedAt: context.now };
      if (operation.severity !== undefined)
        updated.severity = operation.severity;
      if (operation.tags !== undefined) updated.tags = operation.tags;
      if (operation.promptOverride === null) delete updated.promptOverride;
      else if (operation.promptOverride !== undefined)
        updated.promptOverride = operation.promptOverride;
      after = updated;
      details = {
        kind: "thread.updated",
        entityRefs: [{ kind: "thread", id: before!.id }],
      };
      break;
    }
    case "thread.setStatus":
      after = { ...before!, status: operation.status, updatedAt: context.now };
      details = {
        kind:
          operation.status === "resolved"
            ? "thread.resolved"
            : "thread.reopened",
        entityRefs: [{ kind: "thread", id: before!.id }],
      };
      break;
    case "comment.reply": {
      const comment = {
        id: context.createId(),
        author: context.author,
        body: operation.body,
        createdAt: context.now,
      };
      after = {
        ...before!,
        updatedAt: context.now,
        comments: [...before!.comments, comment],
      };
      details = {
        kind: "comment.replied",
        entityRefs: [{ kind: "comment", id: comment.id, threadId: before!.id }],
      };
      break;
    }
    case "comment.edit":
    case "comment.delete": {
      const commentIndex = before!.comments.findIndex(
        (comment) => comment.id === operation.commentId,
      );
      if (commentIndex < 0)
        return err({
          code: "notFound",
          messageKey: "store.commentMissing",
          retryable: false,
        });
      const comments = before!.comments.slice();
      if (operation.type === "comment.delete" && commentIndex === 0) {
        details = {
          kind: "thread.deleted",
          entityRefs: [
            { kind: "thread", id: before!.id },
            ...comments.map((comment) => ({
              kind: "comment" as const,
              id: comment.id,
              threadId: before!.id,
            })),
          ],
        };
      } else {
        if (operation.type === "comment.edit")
          comments[commentIndex] = {
            ...comments[commentIndex]!,
            body: operation.body,
            updatedAt: context.now,
          };
        else comments.splice(commentIndex, 1);
        after = { ...before!, comments, updatedAt: context.now };
        details = {
          kind:
            operation.type === "comment.edit"
              ? "comment.edited"
              : "comment.deleted",
          entityRefs: [
            { kind: "comment", id: operation.commentId, threadId: before!.id },
          ],
        };
      }
      break;
    }
  }
  if (after)
    threads.splice(index, operation.type === "thread.add" ? 0 : 1, after);
  else threads.splice(index, 1);
  const activity = {
    ...details,
    id: context.createId(),
    operationId: context.operationId,
    operationHash: context.operationHash,
    appliedAtRevision: context.revision,
    createdAt: context.now,
    actor: context.author,
  } as ActivityEntry;
  context.inverses.set(context.operationId, {
    operation,
    before,
    after,
    index,
    threadOrder:
      before && !after ? session.threads.map((thread) => thread.id) : undefined,
    entityRefs: details.entityRefs,
  });
  return ok({
    session: {
      ...session,
      revision: context.revision,
      updatedAt: context.now,
      threads,
      activity: [...session.activity, activity],
    },
    activity,
  });
}
