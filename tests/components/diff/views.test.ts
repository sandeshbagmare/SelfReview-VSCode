import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page } from "@vitest/browser/context";
import { mount, unmount } from "svelte";
import DiffView from "../../../src/webview-svelte/diff/DiffView.svelte";
import type { DiffViewProps } from "../../../src/webview-svelte/diff/types";
import type { DiffDocument, DiffFileModel } from "../../../src/shared/diff";
import type { ReviewThread } from "../../../src/shared/review";
import type {
  FileId,
  SnapshotId,
  RepositoryId,
  HunkId,
} from "../../../src/shared/git";

const snapshotId = "views-snapshot" as SnapshotId;
const fileId = "views-file" as FileId;
const hostile = '<img src=x onerror="globalThis.compromised=true"> & source';
const model: DiffFileModel = {
  snapshotId,
  fileId,
  oldPath: "src/before.ts",
  newPath: "src/<svg onload=alert(1)>.ts",
  status: "renamed",
  additions: 1,
  deletions: 0,
  isBinary: false,
  patchText:
    "@@ -1 +1,2 @@\n context\n+" + hostile + "\n\\ No newline at end of file\n",
  hunks: [
    {
      id: "h0" as HunkId,
      oldStart: 1,
      oldCount: 1,
      newStart: 1,
      newCount: 2,
      beforeContext: 1,
      afterContext: 0,
      rows: [
        {
          id: "h0:r0",
          kind: "context",
          oldLine: 1,
          newLine: 1,
          text: "context",
          noFinalNewline: false,
        },
        {
          id: "h0:r1",
          kind: "add",
          oldLine: null,
          newLine: 2,
          text: hostile,
          noFinalNewline: true,
        },
      ],
    },
  ],
};
const documentModel: DiffDocument = {
  snapshotId,
  repositoryId: "views-repo" as RepositoryId,
  scope: { kind: "working" },
  files: [model],
  createdAt: "2026-11-30T00:00:00Z",
  freshnessFingerprint: "views-fresh",
};
let instance: ReturnType<typeof mount> | undefined;
let target: HTMLDivElement | undefined;
beforeEach(async () => {
  await page.viewport(1200, 800);
});
afterEach(async () => {
  if (instance) await unmount(instance);
  instance = undefined;
  document.body.replaceChildren();
  target = undefined;
  await page.viewport(1200, 800);
});
function render(
  mode: "split" | "unified" = "split",
  threads: readonly ReviewThread[] = [],
) {
  const props: DiffViewProps = {
    document: { status: "ready", value: documentModel },
    files: new Map([[fileId, { status: "ready", value: model }]]),
    mode,
    threads,
    onRequestDocument: vi.fn(),
    onRequestFile: vi.fn(),
    onSelect: vi.fn(),
    onModeChange: vi.fn(),
  };
  target = document.createElement("div");
  document.body.append(target);
  instance = mount(DiffView, { target, props });
  return props;
}
const oldSideThread: ReviewThread = {
  id: "old-side-thread",
  anchor: {
    kind: "range",
    path: "src/before.ts",
    side: "old",
    startLine: 1,
    endLine: 1,
    snapshotId,
    contextHash: "a".repeat(64),
    mapping: "current",
  },
  severity: "minor",
  tags: [],
  status: "open",
  comments: [
    {
      id: "old-side-comment",
      author: { id: "reviewer", displayName: "Reviewer", kind: "user" },
      body: "Check the removed context line.",
      createdAt: "2026-11-30T00:00:00Z",
    },
  ],
  createdAt: "2026-11-30T00:00:00Z",
  updatedAt: "2026-11-30T00:00:00Z",
};
function componentRoot(): HTMLDivElement {
  expect(target).toBeDefined();
  return target!;
}
it.each(["split", "unified"] as const)(
  "renders hostile source and rename paths as literal text in %s",
  async (mode) => {
    render(mode);
    await expect
      .poll(() =>
        Array.from(componentRoot().querySelectorAll(".line code")).map(
          (e) => e.textContent,
        ),
      )
      .toContain(hostile);
    expect(componentRoot().textContent).toContain(
      "src/<svg onload=alert(1)>.ts",
    );
    expect(componentRoot().textContent).toContain("src/before.ts");
    expect(
      componentRoot().querySelector("img, svg[onload], script"),
    ).toBeNull();
  },
);

it.each(["split", "unified"] as const)(
  "renders an old-side context comment beside its source row in %s mode",
  async (mode) => {
    render(mode, [oldSideThread]);
    const comment = () =>
      componentRoot().querySelector<HTMLElement>("[data-inline-comment]");
    await expect.poll(comment).not.toBeNull();
    expect(
      comment()?.closest<HTMLElement>("[data-diff-row]")?.querySelector("code")
        ?.textContent,
    ).toBe("context");
    expect(
      componentRoot().querySelectorAll("[data-inline-comment]"),
    ).toHaveLength(1);
  },
);
