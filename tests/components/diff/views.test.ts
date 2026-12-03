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
  Oid,
} from "../../../src/shared/git";

const snapshotId = "views-snapshot" as SnapshotId;
const fileId = "views-file" as FileId;
const hostile = '<img src=x onerror="globalThis.compromised=true"> & source';
const model: DiffFileModel = {
  snapshotId,
  fileId,
  oldPath: "src/before.ts",
  newPath: "src/<svg onload=alert(1)>.ts",
  oldBlobOid: "old-blob-1" as Oid,
  newBlobOid: "new-blob-1" as Oid,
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
const oldSideAnchor = {
  kind: "range",
  path: "src/before.ts",
  side: "old",
  startLine: 1,
  endLine: 1,
  snapshotId,
  contextHash: "a".repeat(64),
  mapping: "current",
} as const;
const oldSideThread: ReviewThread = {
  id: "old-side-thread",
  anchor: oldSideAnchor,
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
const reopenedAnchor = {
  ...oldSideAnchor,
  snapshotId: "previous-review-snapshot" as SnapshotId,
  blobOid: "old-blob-1" as Oid,
};
type RangeReviewAnchor = Extract<ReviewThread["anchor"], { kind: "range" }>;
function withoutSnapshotId(anchor: RangeReviewAnchor): RangeReviewAnchor {
  const copy = { ...anchor };
  delete copy.snapshotId;
  return copy;
}
function withoutBlobOid(anchor: RangeReviewAnchor): RangeReviewAnchor {
  const copy = { ...anchor };
  delete copy.blobOid;
  return copy;
}
const reopenedThread: ReviewThread = {
  ...oldSideThread,
  id: "reopened-thread",
  anchor: reopenedAnchor,
  comments: [
    {
      ...oldSideThread.comments[0]!,
      id: "reopened-comment",
      body: "This note should remain attached after reopening.",
    },
  ],
};
const changedFileThread: ReviewThread = {
  ...reopenedThread,
  id: "changed-file-thread",
  anchor: { ...reopenedAnchor, blobOid: "different-old-blob" as Oid },
  comments: [
    {
      ...reopenedThread.comments[0]!,
      id: "changed-file-comment",
      body: "Do not attach to changed file content.",
    },
  ],
};
const missingSnapshotThread: ReviewThread = {
  ...reopenedThread,
  id: "missing-snapshot-thread",
  anchor: withoutSnapshotId(reopenedAnchor),
  comments: [
    {
      ...reopenedThread.comments[0]!,
      id: "missing-snapshot-comment",
      body: "Do not attach without the original snapshot ID.",
    },
  ],
};
const missingBlobThread: ReviewThread = {
  ...reopenedThread,
  id: "missing-blob-thread",
  anchor: withoutBlobOid(reopenedAnchor),
  comments: [
    {
      ...reopenedThread.comments[0]!,
      id: "missing-blob-comment",
      body: "Do not attach without the original blob ID.",
    },
  ],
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

it.each(["split", "unified"] as const)(
  "rebinds a persisted comment only when its side's blob is unchanged in %s mode",
  async (mode) => {
    render(mode, [
      reopenedThread,
      changedFileThread,
      missingSnapshotThread,
      missingBlobThread,
    ]);
    const comments = () =>
      componentRoot().querySelectorAll<HTMLElement>("[data-inline-comment]");
    await expect.poll(comments).toHaveLength(1);
    expect(comments()[0]?.textContent).toContain(
      "This note should remain attached after reopening.",
    );
    expect(
      comments()[0]?.closest("[data-diff-row]")?.querySelector("code")
        ?.textContent,
    ).toBe("context");
    expect(componentRoot().textContent).not.toContain(
      "Do not attach to changed file content.",
    );
    expect(componentRoot().textContent).not.toContain(
      "Do not attach without the original snapshot ID.",
    );
    expect(componentRoot().textContent).not.toContain(
      "Do not attach without the original blob ID.",
    );
  },
);
