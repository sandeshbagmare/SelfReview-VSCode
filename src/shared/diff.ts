import type {
  FileId,
  HunkId,
  Oid,
  RepositoryId,
  ReviewScope,
  SnapshotId,
} from "./git";

export type DiffSide = "old" | "new";
export type DiffLineKind = "context" | "add" | "delete";
export type DiffFileStatus =
  | "added"
  | "modified"
  | "deleted"
  | "renamed"
  | "copied"
  | "typeChanged"
  | "untracked";

export interface DiffFileSummary {
  readonly fileId: FileId;
  readonly snapshotId: SnapshotId;
  readonly oldPath?: string;
  readonly newPath?: string;
  readonly status: DiffFileStatus;
  readonly additions: number;
  readonly deletions: number;
  readonly isBinary: boolean;
}

export interface DiffDocument {
  readonly snapshotId: SnapshotId;
  readonly repositoryId: RepositoryId;
  readonly scope: ReviewScope;
  readonly files: readonly DiffFileSummary[];
  readonly createdAt: string;
  readonly headOid?: Oid;
  readonly indexFingerprint?: string;
  readonly freshnessFingerprint: string;
}

export interface NormalizedFilePatch extends DiffFileSummary {
  readonly oldBlobOid?: Oid;
  readonly newBlobOid?: Oid;
  /** Bounded unified hunk text only. This value is never used to resolve a path. */
  readonly patchText: string;
}

export interface DiffRow {
  readonly id: string;
  readonly kind: DiffLineKind;
  readonly oldLine: number | null;
  readonly newLine: number | null;
  readonly text: string;
  readonly noFinalNewline: boolean;
}

export interface DiffHunk {
  readonly id: HunkId;
  readonly oldStart: number;
  readonly oldCount: number;
  readonly newStart: number;
  readonly newCount: number;
  readonly rows: readonly DiffRow[];
  readonly beforeContext: number;
  readonly afterContext: number;
}

export interface DiffFileModel extends NormalizedFilePatch {
  readonly hunks: readonly DiffHunk[];
}

export interface DiffContextWindow {
  readonly snapshotId: SnapshotId;
  readonly fileId: FileId;
  readonly requestedRange: {
    readonly old: readonly [number, number];
    readonly new: readonly [number, number];
  };
  readonly rows: readonly DiffRow[];
}
