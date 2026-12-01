import type {
  DiffDocument,
  DiffFileSummary,
  NormalizedFilePatch,
} from "../shared/diff";
import type { RepositoryId, ReviewScope } from "../shared/git";
import { err, type Result } from "../shared/result";
import type { SliceBootstrap } from "../panel/sliceData";
import type { ReviewSnapshot } from "../store/ReviewStore";

export interface ReviewTransport {
  connectWorkspace(signal?: AbortSignal): Promise<Result<SliceBootstrap>>;
  getReview(
    sessionId: string,
    repositoryId: RepositoryId,
    signal?: AbortSignal,
  ): Promise<Result<ReviewSnapshot>>;
  getDiff(
    repositoryId: RepositoryId,
    scope: ReviewScope,
    signal?: AbortSignal,
  ): Promise<Result<DiffDocument>>;
  getPatch(
    summary: DiffFileSummary,
    signal?: AbortSignal,
  ): Promise<Result<NormalizedFilePatch>>;
  dispose(): void;
}
export interface ReviewTransportOptions {
  readonly postMessage: (message: unknown) => void;
  readonly target: Pick<Window, "addEventListener" | "removeEventListener">;
}
const unavailable = (): Result<never> =>
  err({
    code: "notAllowed",
    messageKey: "protocol.routeNotAvailable",
    retryable: false,
  });

/** Creates the restricted four-route client transport. */
export function createReviewTransport(
  _options?: ReviewTransportOptions,
): ReviewTransport {
  return {
    connectWorkspace: async () => unavailable(),
    getReview: async () => unavailable(),
    getDiff: async () => unavailable(),
    getPatch: async () => unavailable(),
    dispose() {},
  };
}

/** Connects the current review workspace through the restricted transport. */
export async function connectWorkspace(
  _signal?: AbortSignal,
): Promise<Result<SliceBootstrap>> {
  return unavailable();
}
