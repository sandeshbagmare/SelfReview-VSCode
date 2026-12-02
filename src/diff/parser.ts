import type {
  DiffFileModel,
  DiffHunk,
  DiffRow,
  NormalizedFilePatch,
} from "../shared/diff";
import type { HunkId } from "../shared/git";
import { err, ok, type Result } from "../shared/result";

const PATCH_LIMIT = 16 * 1024 * 1024;
const ROW_LIMIT = 100000;
const invalid = (): Result<never> =>
  err({
    code: "invalidInput",
    messageKey: "diff.invalidPatch",
    retryable: false,
  });
const tooLarge = (): Result<never> =>
  err({
    code: "sizeLimit",
    messageKey: "diff.patchTooLarge",
    retryable: false,
  });

/** Parse complete normalized hunk-only text without altering physical source lines. */
export function parseUnifiedPatch(
  patch: NormalizedFilePatch,
): Result<DiffFileModel> {
  const text = patch.patchText;
  if (text.length > PATCH_LIMIT) return tooLarge();
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit === 0) return invalid();
    if (unit < 0x80) bytes++;
    else if (unit < 0x800) bytes += 2;
    else if (
      unit >= 0xd800 &&
      unit <= 0xdbff &&
      i + 1 < text.length &&
      text.charCodeAt(i + 1) >= 0xdc00 &&
      text.charCodeAt(i + 1) <= 0xdfff
    ) {
      bytes += 4;
      i++;
    } else bytes += 3;
    if (bytes > PATCH_LIMIT) return tooLarge();
  }
  if (
    ![patch.additions, patch.deletions].every(
      (value) => Number.isSafeInteger(value) && value >= 0,
    )
  )
    return invalid();
  if (text === "")
    return patch.isBinary || (patch.additions === 0 && patch.deletions === 0)
      ? ok({ ...patch, hunks: [] })
      : invalid();
  if (patch.isBinary || !text.endsWith("\n")) return invalid();
  const hunks: DiffHunk[] = [];
  let current:
    | {
        id: HunkId;
        oldStart: number;
        oldCount: number;
        newStart: number;
        newCount: number;
        rows: DiffRow[];
      }
    | undefined;
  let oldUsed = 0,
    newUsed = 0,
    previousOldEnd = 0,
    previousNewEnd = 0;
  let oldEof = false,
    newEof = false,
    additions = 0,
    deletions = 0,
    rowCount = 0;
  const finish = (): boolean => {
    if (!current) return true;
    if (oldUsed !== current.oldCount || newUsed !== current.newCount)
      return false;
    let beforeContext = 0,
      afterContext = 0;
    for (const row of current.rows) {
      if (row.kind !== "context") break;
      beforeContext++;
    }
    for (let i = current.rows.length - 1; i >= 0; i--) {
      if (current.rows[i]?.kind !== "context") break;
      afterContext++;
    }
    hunks.push({ ...current, beforeContext, afterContext });
    return true;
  };
  let offset = 0;
  while (offset < text.length) {
    const end = text.indexOf("\n", offset);
    const record = text.slice(offset, end);
    offset = end + 1;
    if (record.startsWith("@@")) {
      if (!finish()) return invalid();
      const match =
        /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?: [^\r]*)?$/.exec(record);
      if (!match) return invalid();
      const oldStart = Number(match[1]),
        oldCount = Number(match[2] ?? 1),
        newStart = Number(match[3]),
        newCount = Number(match[4] ?? 1);
      if (
        ![oldStart, oldCount, newStart, newCount].every(Number.isSafeInteger) ||
        (oldCount > 0 && oldStart < 1) ||
        (newCount > 0 && newStart < 1) ||
        (oldCount === 0 && newCount === 0)
      )
        return invalid();
      const oldBefore = oldCount === 0 ? oldStart : oldStart - 1;
      const newBefore = newCount === 0 ? newStart : newStart - 1;
      const oldEnd = oldBefore + oldCount,
        newEnd = newBefore + newCount;
      if (
        !Number.isSafeInteger(oldEnd) ||
        !Number.isSafeInteger(newEnd) ||
        oldBefore < previousOldEnd ||
        newBefore < previousNewEnd ||
        (oldEof && oldBefore > previousOldEnd) ||
        (newEof && newBefore > previousNewEnd) ||
        oldBefore - previousOldEnd !== newBefore - previousNewEnd ||
        (hunks.length > 0 &&
          oldEnd === previousOldEnd &&
          newEnd === previousNewEnd)
      )
        return invalid();
      previousOldEnd = oldEnd;
      previousNewEnd = newEnd;
      current = {
        id: `h${hunks.length}` as HunkId,
        oldStart,
        oldCount,
        newStart,
        newCount,
        rows: [],
      };
      oldUsed = 0;
      newUsed = 0;
      continue;
    }
    if (!current) return invalid();
    if (record === "\\ No newline at end of file") {
      const row = current.rows[current.rows.length - 1];
      if (!row || row.noFinalNewline) return invalid();
      current.rows[current.rows.length - 1] = { ...row, noFinalNewline: true };
      if (row.oldLine !== null) oldEof = true;
      if (row.newLine !== null) newEof = true;
      continue;
    }
    const prefix = record[0];
    if (prefix !== " " && prefix !== "+" && prefix !== "-") return invalid();
    const hasOld = prefix !== "+",
      hasNew = prefix !== "-";
    if (
      (hasOld && (oldEof || oldUsed >= current.oldCount)) ||
      (hasNew && (newEof || newUsed >= current.newCount))
    )
      return invalid();
    if (++rowCount > ROW_LIMIT) return tooLarge();
    const row: DiffRow = {
      id: `${current.id}:r${current.rows.length}`,
      kind: prefix === " " ? "context" : prefix === "+" ? "add" : "delete",
      oldLine: hasOld ? current.oldStart + oldUsed : null,
      newLine: hasNew ? current.newStart + newUsed : null,
      text: record.slice(1),
      noFinalNewline: false,
    };
    current.rows.push(row);
    if (hasOld) oldUsed++;
    if (hasNew) newUsed++;
    if (prefix === "+") additions++;
    if (prefix === "-") deletions++;
  }
  if (
    !finish() ||
    additions !== patch.additions ||
    deletions !== patch.deletions
  )
    return invalid();
  return ok({ ...patch, hunks });
}
