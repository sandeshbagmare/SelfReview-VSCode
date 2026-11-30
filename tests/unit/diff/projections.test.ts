import { expect, it } from "vitest";
import { alignSplitRows } from "../../../src/diff/splitRows";
import { buildFileTree } from "../../../src/diff/fileTree";
import {
  createSourceSelection,
  isCurrentPatch,
} from "../../../src/diff/viewModel";
import type {
  DiffHunk,
  DiffRow,
  DiffFileSummary,
} from "../../../src/shared/diff";
import type { HunkId, FileId, SnapshotId } from "../../../src/shared/git";
import { patch, value } from "../../fixtures/diff/models";
const hunkId = "hunk" as HunkId;
const row = (
  id: string,
  kind: DiffRow["kind"],
  oldLine: number | null,
  newLine: number | null,
  text = "same",
): DiffRow => ({ id, kind, oldLine, newLine, text, noFinalNewline: false });
const context = row("c", "context", 1, 1);
const del = row("d", "delete", 2, null);
const add = row("a", "add", null, 2);
const extra = row("e", "add", null, 3, "");
const hunk: DiffHunk = {
  id: hunkId,
  oldStart: 1,
  newStart: 1,
  oldCount: 2,
  newCount: 3,
  rows: [context, del, add, extra],
  beforeContext: 1,
  afterContext: 0,
};
it("pairs unequal replacement with a null gap and original row identity", () => {
  expect(() => alignSplitRows(hunk)).not.toThrow();
  const split = alignSplitRows(hunk);
  expect(split).toEqual([
    { old: context, new: context },
    { old: del, new: add },
    { old: null, new: extra },
  ]);
  expect(split[0]!.old).toBe(context);
  expect(split[1]!.new).toBe(add);
});
it("reconstructs both streams for bounded interleaved source sequences", () => {
  for (let n = 0; n < 24; n++) {
    const source: DiffRow[] = [];
    let old = 1;
    let next = 1;
    for (let i = 0; i < n; i++) {
      const kind = (["context", "delete", "add"] as const)[(i + n) % 3]!;
      source.push(
        row(
          String(i),
          kind,
          kind === "add" ? null : old++,
          kind === "delete" ? null : next++,
          i % 2 ? "" : "same",
        ),
      );
    }
    const split = alignSplitRows({ ...hunk, rows: source });
    expect(split.flatMap((r) => (r.old ? [r.old] : []))).toEqual(
      source.filter((r) => r.kind !== "add"),
    );
    expect(split.flatMap((r) => (r.new ? [r.new] : []))).toEqual(
      source.filter((r) => r.kind !== "delete"),
    );
    for (const pair of split) {
      if (pair.old) expect(source).toContain(pair.old);
      if (pair.new) expect(source).toContain(pair.new);
    }
  }
});
it("selects exact physical sides and rejects gaps, stale hunks and marker identities", () => {
  const model = { ...patch(""), hunks: [hunk] };
  expect(() => createSourceSelection(model, hunkId, "c", "old")).not.toThrow();
  expect(value(createSourceSelection(model, hunkId, "c", "old"))).toEqual({
    snapshotId: model.snapshotId,
    fileId: model.fileId,
    hunkId,
    rowId: "c",
    side: "old",
    line: 1,
  });
  expect(value(createSourceSelection(model, hunkId, "c", "new"))).toMatchObject(
    { side: "new", line: 1 },
  );
  expect(value(createSourceSelection(model, hunkId, "e", "new"))).toMatchObject(
    { side: "new", line: 3 },
  );
  expect(createSourceSelection(model, hunkId, "e", "old").ok).toBe(false);
  expect(createSourceSelection(model, "stale" as HunkId, "c", "old").ok).toBe(
    false,
  );
  expect(createSourceSelection(model, hunkId, "marker", "new").ok).toBe(false);
  expect(
    value(
      createSourceSelection(
        {
          ...model,
          hunks: [{ ...hunk, rows: [{ ...add, noFinalNewline: true }] }],
        },
        hunkId,
        "a",
        "new",
      ),
    ),
  ).toMatchObject({ line: 2 });
});
it("matches both immutable lazy response identity dimensions", () => {
  const input = patch("");
  expect(() =>
    isCurrentPatch(input, input.snapshotId, input.fileId),
  ).not.toThrow();
  expect(isCurrentPatch(input, input.snapshotId, input.fileId)).toBe(true);
  expect(isCurrentPatch(input, "other" as SnapshotId, input.fileId)).toBe(
    false,
  );
  expect(isCurrentPatch(input, input.snapshotId, "other" as FileId)).toBe(
    false,
  );
});
it("keeps hostile tree keys, literal backslashes and file-folder collisions distinct", () => {
  const paths = [
    "__proto__/constructor",
    "same",
    "same/child",
    "a\\b",
    "<img>\n.txt",
    "Case/x",
    "case/x",
  ];
  const files: DiffFileSummary[] = paths.map((newPath, i) => ({
    ...patch("", i, 1),
    fileId: String(i) as FileId,
    newPath,
  }));
  expect(() => buildFileTree(files)).not.toThrow();
  const tree = buildFileTree(files);
  const leaves: DiffFileSummary[] = [];
  const ids: string[] = [];
  const walk = (nodes: ReturnType<typeof buildFileTree>) => {
    for (const node of nodes) {
      ids.push(node.id);
      if (node.kind === "file") leaves.push(node.file);
      else {
        const descendants: DiffFileSummary[] = [];
        const collect = (ns: typeof nodes) => {
          for (const n of ns)
            if (n.kind === "file") descendants.push(n.file);
            else collect(n.children);
        };
        collect(node.children);
        expect(node.additions).toBe(
          descendants.reduce((a, f) => a + f.additions, 0),
        );
        walk(node.children);
      }
    }
  };
  walk(tree);
  expect(leaves).toHaveLength(files.length);
  expect(new Set(ids).size).toBe(ids.length);
  for (const file of files) expect(leaves).toContain(file);
  expect(tree.find((n) => n.path === "a\\b")?.kind).toBe("file");
  expect(tree.filter((n) => n.name === "same").map((n) => n.kind)).toEqual([
    "folder",
    "file",
  ]);
  expect(buildFileTree(files)).toEqual(tree);
});
it("uses destination once for rename and source for deleted files", () => {
  const renamed = {
    ...patch("", 2, 3),
    status: "renamed" as const,
    oldPath: "before/name",
    newPath: "after/name",
  };
  const deleted = {
    ...patch("", 0, 1),
    fileId: "deleted" as FileId,
    status: "deleted" as const,
    oldPath: "gone",
  };
  delete (deleted as { newPath?: string }).newPath;
  const tree = buildFileTree([renamed, deleted]);
  expect(tree.map((n) => n.path)).toEqual(["after", "gone"]);
  const folder = tree[0]!;
  expect(folder.kind).toBe("folder");
  if (folder.kind === "folder")
    expect(folder.children[0]).toMatchObject({
      file: renamed,
      additions: 2,
      deletions: 3,
    });
});
it("aggregates duplicate display paths by distinct opaque files and leaves input untouched", () => {
  const first = {
    ...patch("", 1, 2),
    newPath: "folder/equal",
    status: "copied" as const,
  };
  const second = {
    ...patch("", 3, 4),
    fileId: "second" as FileId,
    newPath: "folder/equal",
    isBinary: true,
  };
  const files = Object.freeze([Object.freeze(first), Object.freeze(second)]);
  const tree = buildFileTree(files);
  expect(tree).toHaveLength(1);
  expect(tree[0]).toMatchObject({ kind: "folder", additions: 4, deletions: 6 });
  if (tree[0]!.kind === "folder") {
    expect(tree[0].children).toHaveLength(2);
    expect(new Set(tree[0].children.map((n) => n.id)).size).toBe(2);
  }
  expect(first.newPath).toBe("folder/equal");
});
