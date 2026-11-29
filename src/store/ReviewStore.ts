import type { Result } from "../shared/result";
import type {
  ReviewSession,
  ReviewOperationEnvelope,
  ReviewBatchEnvelope,
  OperationReceipt,
  ReviewAuthor,
} from "../shared/review";
export type {
  CommentOperation,
  ReviewOperation,
  ReviewOperationEnvelope,
  ReviewBatchEnvelope,
  OperationReceipt,
} from "../shared/review";

export interface ReviewSnapshot {
  readonly session: ReviewSession;
  readonly revision: number;
}

export interface ReviewOperationResult extends ReviewSnapshot {
  readonly receipts: readonly OperationReceipt[];
  readonly replayed: boolean;
}

export type ReviewStoreListener = (snapshot: ReviewSnapshot) => void;

/** Host-resolved authors for every incoming operation ID, including exact replays. Never JSON. */
export interface ReviewMutationContext {
  readonly authors: ReadonlyMap<string, ReviewAuthor>;
}

/** Extension-host-only serialized persistence boundary, implemented by the comment task. */
export interface ReviewStore {
  load(repositoryId: string): Promise<Result<ReviewSnapshot>>;
  getSnapshot(sessionId: string): Promise<Result<ReviewSnapshot>>;
  subscribe(listener: ReviewStoreListener): () => void;
  apply(
    envelope: ReviewOperationEnvelope,
    context: ReviewMutationContext,
  ): Promise<Result<ReviewOperationResult>>;
  applyBatch(
    envelope: ReviewBatchEnvelope,
    context: ReviewMutationContext,
  ): Promise<Result<ReviewOperationResult>>;
  switchSession(sessionId: string): Promise<Result<ReviewSnapshot>>;
}
