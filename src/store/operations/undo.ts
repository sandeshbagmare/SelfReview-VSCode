import { err, ok, type Result } from "../../shared/result";
import type {
  ActivityEntry,
  ReviewSession,
  ReviewThread,
} from "../../shared/review";
import type {
  CommentMutation,
  CommentMutationContext,
} from "../commentOperations";
import { canonicalJson } from "./canonical";

const same = (left: unknown, right: unknown): boolean =>
  left === undefined || right === undefined
    ? left === right
    : canonicalJson(left) === canonicalJson(right);

const restoreIndex = (
  originalIds: readonly string[],
  originalIndex: number,
  current: readonly { readonly id: string }[],
): number => {
  const positions = new Map(current.map((entity, index) => [entity.id, index]));
  const next = originalIds
    .slice(originalIndex + 1)
    .find((id) => positions.has(id));
  const previous = originalIds
    .slice(0, originalIndex)
    .reverse()
    .find((id) => positions.has(id));
  return next !== undefined
    ? positions.get(next)!
    : previous !== undefined
      ? positions.get(previous)! + 1
      : Math.min(originalIndex, current.length);
};

/** Restores only the affected entity/fields after checking their expected post-state. */
export function applyUndo(
  session: ReviewSession,
  targetOperationId: string,
  context: CommentMutationContext,
): Result<CommentMutation> {
  const inverse = context.inverses.get(targetOperationId);
  if (!inverse)
    return err({
      code: "undoUnavailable",
      messageKey: "store.undoUnavailable",
      retryable: false,
    });
  const conflict = (): Result<never> =>
    err({
      code: "undoConflict",
      messageKey: "store.undoConflict",
      retryable: false,
    });
  const { before, after, operation } = inverse;
  const id = (before ?? after)!.id;
  const threads = session.threads.slice();
  const index = threads.findIndex((thread) => thread.id === id);
  const current = threads[index];
  const original = before ?? after!;
  const parentMatches =
    current &&
    current.createdAt === original.createdAt &&
    current.comments[0]?.id === original.comments[0]?.id &&
    same(current.anchor, original.anchor);
  let replacement: ReviewThread | undefined;
  let effect: "remove" | "restore" | "update" = "update";
  if (operation.type === "thread.add") {
    if (!same(current, after)) return conflict();
    threads.splice(index, 1);
    effect = "remove";
  } else if (operation.type === "comment.delete" && !after) {
    const restoredIds = new Set(before!.comments.map((comment) => comment.id));
    if (
      current ||
      threads.some((thread) =>
        thread.comments.some((comment) => restoredIds.has(comment.id)),
      )
    )
      return conflict();
    threads.splice(
      restoreIndex(inverse.threadOrder!, inverse.index, threads),
      0,
      before!,
    );
    effect = "restore";
  } else {
    if (!parentMatches || !current) return conflict();
    switch (operation.type) {
      case "thread.update": {
        const updated = { ...current, updatedAt: context.now };
        if (operation.severity !== undefined) {
          if (current.severity !== after!.severity) return conflict();
          updated.severity = before!.severity;
        }
        if (operation.tags !== undefined) {
          if (!same(current.tags, after!.tags)) return conflict();
          updated.tags = before!.tags;
        }
        if (operation.promptOverride !== undefined) {
          if (current.promptOverride !== after!.promptOverride)
            return conflict();
          if (before!.promptOverride === undefined)
            delete updated.promptOverride;
          else updated.promptOverride = before!.promptOverride;
        }
        replacement = updated;
        break;
      }
      case "thread.setStatus":
        if (current.status !== after!.status) return conflict();
        replacement = {
          ...current,
          status: before!.status,
          updatedAt: context.now,
        };
        break;
      case "comment.reply":
      case "comment.edit":
      case "comment.delete": {
        const commentId =
          operation.type === "comment.reply"
            ? inverse.entityRefs[0]!.id
            : operation.commentId;
        const commentIndex = current.comments.findIndex(
          (comment) => comment.id === commentId,
        );
        const comments = current.comments.slice();
        if (operation.type === "comment.delete") {
          if (
            session.threads.some((thread) =>
              thread.comments.some((comment) => comment.id === commentId),
            )
          )
            return conflict();
          const originalIndex = before!.comments.findIndex(
            (comment) => comment.id === commentId,
          );
          const insertIndex = restoreIndex(
            before!.comments.map((comment) => comment.id),
            originalIndex,
            comments,
          );
          comments.splice(insertIndex, 0, before!.comments[originalIndex]!);
          effect = "restore";
        } else {
          const expected = after!.comments.find(
            (comment) => comment.id === commentId,
          );
          if (commentIndex < 0 || !same(comments[commentIndex], expected))
            return conflict();
          if (operation.type === "comment.reply") {
            comments.splice(commentIndex, 1);
            effect = "remove";
          } else
            comments[commentIndex] = before!.comments.find(
              (comment) => comment.id === commentId,
            )!;
        }
        replacement = { ...current, comments, updatedAt: context.now };
        break;
      }
    }
    threads[index] = replacement!;
  }
  const activity: ActivityEntry = {
    kind: "review.undone",
    id: context.createId(),
    operationId: context.operationId,
    operationHash: context.operationHash,
    appliedAtRevision: context.revision,
    createdAt: context.now,
    actor: context.author,
    targetOperationId,
    effect,
    entityRefs: inverse.entityRefs,
  };
  context.inverses.delete(targetOperationId);
  return ok({
    session: {
      ...session,
      threads,
      activity: [...session.activity, activity],
      revision: context.revision,
      updatedAt: context.now,
    },
    activity,
  });
}
