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

export interface ActivityEntry {
  readonly id: string;
  readonly operationId: string;
  readonly operationHash: string;
  readonly appliedAtRevision: number;
  readonly kind: string;
  readonly actor: ReviewAuthor;
  readonly createdAt: string;
  readonly entityIds?: readonly string[];
}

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
