import type { Result } from "./result";
import type { DiffDocument, DiffSide, NormalizedFilePatch } from "./diff";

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

/** Host-only cancellation for potentially expensive Git/disk reads. */
export interface GitReadOptions {
  readonly signal?: AbortSignal;
}

export interface DiffOptions extends GitReadOptions {
  readonly includeUntracked?: boolean;
  readonly ignoreWhitespace?: boolean;
}

export interface LineRange {
  readonly startLine: number;
  readonly endLine: number;
}

/** Physical source line split at LF only; text retains CR, BOM and decoded characters. */
export interface SourceLine {
  readonly lineNumber: number;
  readonly text: string;
  /** True only for the actual final unterminated line, not an intermediate window end. */
  readonly noFinalNewline: boolean;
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
    options?: GitReadOptions,
  ): Promise<Result<readonly RepositoryInfo[]>>;
  getRepository(repositoryId: RepositoryId): Promise<Result<RepositoryInfo>>;
  resolveScope(
    repositoryId: RepositoryId,
    scope: ReviewScope,
    options?: GitReadOptions,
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
    options?: GitReadOptions,
  ): Promise<Result<FileContent>>;
  /** Returns the captured hunk text and trusted file metadata for an opaque snapshot file. */
  getFilePatch(
    snapshotId: SnapshotId,
    fileId: FileId,
    options?: GitReadOptions,
  ): Promise<Result<NormalizedFilePatch>>;
  /** Positive inclusive source range, end clamped at EOF; beyond EOF/empty returns [].
   * An absent side returns notFound/git.sideMissing. Terminal LF adds no phantom line.
   * Reads immutable captured source; alignment into DiffRows belongs to the diff projection.
   */
  getContext(
    snapshotId: SnapshotId,
    fileId: FileId,
    side: DiffSide,
    range: LineRange,
    options?: GitReadOptions,
  ): Promise<Result<readonly SourceLine[]>>;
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
