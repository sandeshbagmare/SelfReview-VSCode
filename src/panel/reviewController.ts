import type { DiffDocument, NormalizedFilePatch } from "../shared/diff";
import type {
  FileId,
  GitService,
  RepositoryId,
  RepositoryInfo,
  ReviewScope,
  SnapshotId,
} from "../shared/git";
import { err, type Result } from "../shared/result";
import type { ReviewSnapshot, ReviewStore } from "../store/ReviewStore";
import type { ReviewStoreOptions } from "../store/ReviewStoreImpl";
import type { SliceBootstrap } from "./sliceData";

/** Host-only dependencies; no repository selection authority comes from a request. */
export interface ReviewControllerOptions {
  readonly git: Pick<
    GitService,
    "discoverRepositories" | "getRepository" | "getDiff" | "getFilePatch"
  >;
  readonly createStore?: (options: ReviewStoreOptions) => ReviewStore;
  readonly workspaceUris: () => readonly string[];
  readonly chooseRepository: (
    repositories: readonly RepositoryInfo[],
  ) => Promise<RepositoryId | undefined>;
  readonly isTrusted: () => boolean;
  readonly isReadOnly: () => boolean;
  readonly locale: string;
  readonly clock: () => string;
  readonly createId: () => string;
  readonly onUnexpectedFailure?: () => void;
}
const unavailable = (): Result<never> =>
  err({
    code: "notAllowed",
    messageKey: "protocol.routeNotAvailable",
    retryable: false,
  });

/** Extension-owned saved-review composition; success waits for independent RED evidence. */
export class ReviewController {
  constructor(options: ReviewControllerOptions) {
    void options;
  }
  /** Initializes the current attachment using a native host-selected repository. */
  bootstrap(): Promise<Result<SliceBootstrap>> {
    return Promise.resolve(unavailable());
  }
  /** Reads only the active saved session attached to this host. */
  getReview(_sessionId: string): Promise<Result<ReviewSnapshot>> {
    return Promise.resolve(unavailable());
  }
  /** Captures only the active session's saved repository and scope. */
  getDiff(
    _repositoryId: RepositoryId,
    _scope: ReviewScope,
  ): Promise<Result<DiffDocument>> {
    return Promise.resolve(unavailable());
  }
  /** Reads a patch only from the current captured document's file set. */
  getPatch(
    _snapshotId: SnapshotId,
    _fileId: FileId,
  ): Promise<Result<NormalizedFilePatch>> {
    return Promise.resolve(unavailable());
  }
  /** Invalidates an attachment while retaining its root-level Store ownership. */
  invalidate(): void {}
  /** Ends extension ownership; panel closure uses invalidate instead. */
  dispose(): void {}
}
