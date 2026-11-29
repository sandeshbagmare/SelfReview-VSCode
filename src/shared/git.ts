import type { Result } from "./result";
import type { DiffDocument, DiffRow, NormalizedFilePatch } from "./diff";

export type RepositoryId = string & { readonly __brand: "RepositoryId" };
export type SnapshotId = string & { readonly __brand: "SnapshotId" };
export type FileId = string & { readonly __brand: "FileId" };
export type HunkId = string & { readonly __brand: "HunkId" };
export type Oid = string & { readonly __brand: "Oid" };

export type ReviewScope =
  | { readonly kind: "working" }
  | { readonly kind: "staged" }
  | { readonly kind: "commit"; readonly commitOid: Oid }
  | { readonly kind: "range"; readonly startOid: Oid; readonly endOid: Oid }
  | {
      readonly kind: "branch";
      readonly baseRef: string;
      readonly headRef: string;
    };

export type RepositoryState =
  | "normal"
  | "merging"
  | "rebasing"
  | "cherryPicking"
  | "reverting"
  | "bisecting";

export interface RepositoryInfo {
  readonly id: RepositoryId;
  readonly rootUri: string;
  readonly gitDir: string;
  readonly commonDir: string;
  readonly branchName?: string;
  readonly headOid?: Oid;
  readonly upstreamRef?: string;
  readonly defaultBaseCandidates: readonly string[];
  readonly repositoryState: RepositoryState;
}

export interface ResolvedReviewScope {
  readonly scope: ReviewScope;
  readonly baseOid: Oid | null;
  readonly headOid: Oid | null;
  readonly mergeBaseOid?: Oid;
}

export interface DiffOptions {
  readonly includeUntracked?: boolean;
  readonly ignoreWhitespace?: boolean;
  readonly signal?: AbortSignal;
}

export interface LineRange {
  readonly startLine: number;
  readonly endLine: number;
}

export interface FileContent {
  readonly snapshotId: SnapshotId;
  readonly fileId: FileId;
  readonly side: "old" | "new";
  readonly content: string;
  readonly truncated: boolean;
}

export interface PatchSelection {
  readonly fileId: FileId;
  readonly hunkId: HunkId;
  readonly firstChange: number;
  readonly lastChange: number;
}

export interface PatchPlan {
  readonly planId: string;
  readonly snapshotId: SnapshotId;
  readonly repositoryId: RepositoryId;
  readonly fileId: FileId;
  readonly operation: "stage" | "unstage";
  readonly selectedChangeCount: number;
  readonly patchDigest?: string;
  readonly expiresAt: string;
  readonly requiresConfirmation: boolean;
}

export interface ConfirmationReceipt {
  readonly token: string;
  readonly repositoryId: RepositoryId;
  readonly snapshotId: SnapshotId;
  readonly operation: "discardHunk" | "rewriteHistory" | "push";
  readonly targetId: string;
  readonly expiresAt: string;
}

export interface MutationReceipt {
  readonly repositoryId: RepositoryId;
  readonly previousSnapshotId: SnapshotId;
  readonly affectedFileIds: readonly FileId[];
  readonly nextSnapshot?: DiffDocument;
}

export interface GitService {
  discoverRepositories(
    workspaceUris: readonly string[],
  ): Promise<Result<readonly RepositoryInfo[]>>;
  getRepository(repositoryId: RepositoryId): Promise<Result<RepositoryInfo>>;
  resolveScope(
    repositoryId: RepositoryId,
    scope: ReviewScope,
  ): Promise<Result<ResolvedReviewScope>>;
  getDiff(
    repositoryId: RepositoryId,
    scope: ReviewScope,
    options?: DiffOptions,
  ): Promise<Result<DiffDocument>>;
  getFileContent(
    snapshotId: SnapshotId,
    fileId: FileId,
    side: "old" | "new",
  ): Promise<Result<FileContent>>;
  /** Returns the captured hunk text and trusted file metadata for an opaque snapshot file. */
  getFilePatch(
    snapshotId: SnapshotId,
    fileId: FileId,
  ): Promise<Result<NormalizedFilePatch>>;
  getContext(
    snapshotId: SnapshotId,
    fileId: FileId,
    range: LineRange,
  ): Promise<Result<readonly DiffRow[]>>;
  stageFiles(
    snapshotId: SnapshotId,
    fileIds: readonly FileId[],
  ): Promise<Result<MutationReceipt>>;
  unstageFiles(
    snapshotId: SnapshotId,
    fileIds: readonly FileId[],
  ): Promise<Result<MutationReceipt>>;
  planPatch(
    snapshotId: SnapshotId,
    selection: PatchSelection,
    operation: "stage" | "unstage",
  ): Promise<Result<PatchPlan>>;
  applyPatch(planId: string): Promise<Result<MutationReceipt>>;
  discardHunk(
    snapshotId: SnapshotId,
    fileId: FileId,
    hunkId: HunkId,
    confirmation: ConfirmationReceipt,
  ): Promise<Result<MutationReceipt>>;
}
