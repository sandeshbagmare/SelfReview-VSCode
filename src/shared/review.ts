import type { ReviewScope as GitReviewScope } from "./git";
import type { DescriptionState } from "./remote";
export type { DescriptionState } from "./remote";

export type ReviewScope = GitReviewScope;

export type Severity =
  "blocker" | "major" | "minor" | "nit" | "suggestion" | "question";
export type ReviewTag =
  "bug" | "security" | "performance" | "style" | "test" | "docs";
export type ThreadStatus = "open" | "resolved";
export type ReviewAnchor =
  | { readonly kind: "review" }
  | { readonly kind: "file"; readonly path: string }
  | {
      readonly kind: "range";
      readonly path: string;
      readonly side: "old" | "new";
      readonly startLine: number;
      readonly endLine: number;
      readonly snapshotId?: string;
      readonly blobOid?: string;
      /** Migration-only opaque provenance; never a Git object or snapshot authority. */
      readonly legacyCommitHash?: string;
      readonly contextHash: string;
      readonly mapping: "current" | "outdated" | "unmapped";
    };

export interface ReviewAuthor {
  readonly id: string;
  readonly displayName: string;
  readonly kind: "user" | "agent";
}

export interface ReviewComment {
  readonly id: string;
  readonly author: ReviewAuthor;
  readonly body: string;
  readonly createdAt: string;
  readonly updatedAt?: string;
}

export interface ReviewThread {
  readonly id: string;
  readonly anchor: ReviewAnchor;
  readonly severity: Severity;
  readonly tags: readonly ReviewTag[];
  readonly status: ThreadStatus;
  readonly promptOverride?: string;
  readonly comments: readonly ReviewComment[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type CommentOperation =
  | {
      readonly type: "thread.add";
      readonly anchor: ReviewAnchor;
      readonly severity: Severity;
      readonly tags: readonly ReviewTag[];
      readonly body: string;
      readonly promptOverride?: string;
    }
  | {
      readonly type: "thread.update";
      readonly threadId: string;
      readonly severity?: Severity;
      readonly tags?: readonly ReviewTag[];
      readonly promptOverride?: string | null;
    }
  | {
      readonly type: "comment.reply";
      readonly threadId: string;
      readonly body: string;
    }
  | {
      readonly type: "comment.edit";
      readonly threadId: string;
      readonly commentId: string;
      readonly body: string;
    }
  | {
      readonly type: "comment.delete";
      readonly threadId: string;
      readonly commentId: string;
    }
  | {
      readonly type: "thread.setStatus";
      readonly threadId: string;
      readonly status: ThreadStatus;
    }
  | { readonly type: "review.undo"; readonly targetOperationId: string };

export type ReviewOperation = CommentOperation;

export interface ReviewOperationEnvelope {
  readonly operationId: string;
  readonly sessionId: string;
  readonly expectedRevision: number;
  readonly operation: ReviewOperation;
}

export type ThreadRef = { readonly kind: "thread"; readonly id: string };
export type CommentRef = {
  readonly kind: "comment";
  readonly id: string;
  readonly threadId: string;
};
export type EntityRef = ThreadRef | CommentRef;
export type ActivityActor =
  | ReviewAuthor
  | {
      readonly kind: "system";
      readonly id: "selfreview:migration";
    };

interface ActivityBase {
  readonly id: string;
  readonly operationId: string;
  readonly operationHash: string;
  readonly appliedAtRevision: number;
  readonly createdAt: string;
}

export type ActivityEntry = ActivityBase &
  (
    | ({ readonly actor: ReviewAuthor } & (
        | {
            readonly kind: "thread.added";
            readonly entityRefs: readonly [ThreadRef, CommentRef];
          }
        | {
            readonly kind:
              "thread.updated" | "thread.resolved" | "thread.reopened";
            readonly entityRefs: readonly [ThreadRef];
          }
        | {
            readonly kind:
              "comment.replied" | "comment.edited" | "comment.deleted";
            readonly entityRefs: readonly [CommentRef];
          }
        | {
            readonly kind: "thread.deleted";
            readonly entityRefs: readonly [
              ThreadRef,
              CommentRef,
              ...CommentRef[],
            ];
          }
        | {
            readonly kind: "review.undone";
            readonly targetOperationId: string;
            readonly effect: "remove" | "restore" | "update";
            readonly entityRefs: readonly EntityRef[];
          }
      ))
    | {
        readonly kind: "legacy.statusPreserved";
        readonly actor: Extract<ActivityActor, { kind: "system" }>;
        readonly legacyStatus: "wontfix";
        readonly entityRefs: readonly [ThreadRef];
      }
  );

export interface ReviewSession {
  readonly schemaVersion: 2;
  readonly id: string;
  readonly revision: number;
  readonly repositoryId: string;
  readonly title: string;
  readonly scope: ReviewScope;
  readonly description: DescriptionState;
  readonly threads: readonly ReviewThread[];
  readonly activity: readonly ActivityEntry[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type BridgeOperation = Extract<
  CommentOperation,
  { type: "comment.reply" | "thread.setStatus" }
>;

export interface BridgeSubmission {
  readonly operationId: string;
  readonly sessionId: string;
  readonly baseRevision: number;
  readonly clientId: string;
  readonly displayName?: string;
  readonly operation: BridgeOperation;
}

/** On-disk extension; consumers must explicitly project strict session fields. */
export interface ReviewDocument extends ReviewSession {
  readonly submissions: readonly BridgeSubmission[];
}

export interface ReviewSubmission {
  readonly operationId: string;
  readonly operation: ReviewOperation;
}

export interface ReviewBatchEnvelope {
  readonly sessionId: string;
  readonly expectedRevision: number;
  readonly operations: readonly ReviewSubmission[];
}

export interface OperationReceipt {
  readonly operationId: string;
  readonly operationHash: string;
  readonly appliedAtRevision: number;
  readonly entityIds: readonly string[];
}
