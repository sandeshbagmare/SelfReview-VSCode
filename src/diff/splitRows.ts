import type { DiffHunk, DiffRow } from "../shared/diff";
import type { SplitRow } from "./viewModel";
/** Pair contiguous changes positionally, retaining both original source streams. */
export function alignSplitRows(hunk: DiffHunk): readonly SplitRow[] {
  const result: SplitRow[] = [];
  let old: DiffRow[] = [],
    next: DiffRow[] = [];
  const flush = (): void => {
    for (let i = 0; i < Math.max(old.length, next.length); i++)
      result.push({ old: old[i] ?? null, new: next[i] ?? null });
    old = [];
    next = [];
  };
  for (const row of hunk.rows) {
    if (row.kind === "context") {
      flush();
      result.push({ old: row, new: row });
    } else if (row.kind === "delete") old.push(row);
    else next.push(row);
  }
  flush();
  return result;
}
