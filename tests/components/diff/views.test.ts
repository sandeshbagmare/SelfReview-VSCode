import { afterEach, expect, it, vi } from "vitest";
import { mount, unmount } from "svelte";
import DiffView from "../../../src/webview-svelte/diff/DiffView.svelte";
import type { DiffViewProps } from "../../../src/webview-svelte/diff/types";
import type { DiffDocument, DiffFileModel } from "../../../src/shared/diff";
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
afterEach(async () => {
  if (instance) await unmount(instance);
  instance = undefined;
  document.body.replaceChildren();
});
function render(mode: "split" | "unified" = "split") {
  const props: DiffViewProps = {
    document: { status: "ready", value: documentModel },
    files: new Map([[fileId, { status: "ready", value: model }]]),
    mode,
    onRequestDocument: vi.fn(),
    onRequestFile: vi.fn(),
    onSelect: vi.fn(),
    onModeChange: vi.fn(),
  };
  instance = mount(DiffView, { target: document.body, props });
  return props;
}
it.each(["split", "unified"] as const)(
  "renders hostile source and rename paths as literal text in %s",
  async (mode) => {
    render(mode);
    await expect
      .poll(() =>
        Array.from(document.querySelectorAll(".line code")).map(
          (e) => e.textContent,
        ),
      )
      .toContain(hostile);
    expect(document.body.textContent).toContain("src/<svg onload=alert(1)>.ts");
    expect(document.body.textContent).toContain("src/before.ts");
    expect(document.querySelector("img, svg[onload], script")).toBeNull();
  },
);
