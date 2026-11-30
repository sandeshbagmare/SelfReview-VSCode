import type {
  DiffFileModel,
  DiffFileSummary,
  DiffRow,
  DiffSide,
  NormalizedFilePatch,
} from "../shared/diff";
import type { FileId, HunkId, SnapshotId } from "../shared/git";
import { err, ok, type Result } from "../shared/result";

export interface SplitRow {
  readonly old: DiffRow | null;
  readonly new: DiffRow | null;
}
interface TreeEntry {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly additions: number;
  readonly deletions: number;
}
export type FileTreeNode =
  | (TreeEntry & {
      readonly kind: "folder";
      readonly children: readonly FileTreeNode[];
    })
  | (TreeEntry & { readonly kind: "file"; readonly file: DiffFileSummary });
export interface SourceSelection {
  readonly snapshotId: SnapshotId;
  readonly fileId: FileId;
  readonly hunkId: HunkId;
  readonly rowId: string;
  readonly side: DiffSide;
  readonly line: number;
}
/** Resolve a real semantic source cell. */
export function createSourceSelection(
  model: DiffFileModel,
  hunkId: HunkId,
  rowId: string,
  side: DiffSide,
): Result<SourceSelection> {
  const row = model.hunks
    .find((hunk) => hunk.id === hunkId)
    ?.rows.find((candidate) => candidate.id === rowId);
  const line = side === "old" ? row?.oldLine : row?.newLine;
  if (line == null || !Number.isSafeInteger(line) || line < 1)
    return err({
      code: "invalidInput",
      messageKey: "diff.invalidPatch",
      retryable: false,
    });
  return ok({
    snapshotId: model.snapshotId,
    fileId: model.fileId,
    hunkId,
    rowId,
    side,
    line,
  });
}
/** Check a lazy patch response against the requested identity. */
export function isCurrentPatch(
  patch: NormalizedFilePatch,
  snapshotId: SnapshotId,
  fileId: FileId,
): boolean {
  return patch.snapshotId === snapshotId && patch.fileId === fileId;
}
