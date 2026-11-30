import type {
  NormalizedFilePatch,
  DiffFileModel,
} from "../../../src/shared/diff";
import type { FileId, SnapshotId } from "../../../src/shared/git";
import type { Result } from "../../../src/shared/result";
export function patch(
  patchText: string,
  additions = 1,
  deletions = 1,
): NormalizedFilePatch {
  return {
    snapshotId: "snapshot-a" as SnapshotId,
    fileId: "file-a" as FileId,
    oldPath: "old.txt",
    newPath: "new.txt",
    status: "modified",
    isBinary: false,
    additions,
    deletions,
    patchText,
  };
}
export function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}
export function rows(model: DiffFileModel) {
  return model.hunks
    .flatMap((h) => h.rows)
    .map((r) => [r.kind, r.oldLine, r.newLine, r.text, r.noFinalNewline]);
}
