import type { DiffDocument, DiffFileModel } from "../../../../src/shared/diff";
import type {
  FileId,
  HunkId,
  RepositoryId,
  SnapshotId,
} from "../../../../src/shared/git";
export const snapshotId = "views-snapshot" as SnapshotId;
export const fileId = "views-file" as FileId;
export const hostile =
  '<img src=x onerror="globalThis.compromised=true"> & source';
export const model: DiffFileModel = {
  snapshotId,
  fileId,
  oldPath: "src/before.ts",
  newPath: "src/<svg onload=alert(1)>.ts",
  status: "renamed",
  additions: 2,
  deletions: 1,
  isBinary: false,
  patchText:
    "@@ -1,2 +1,3 @@ function <unsafe>\n context\n-before\n+" +
    hostile +
    "\n+tail\n\\ No newline at end of file\n",
  hunks: [
    {
      id: "h0" as HunkId,
      oldStart: 1,
      oldCount: 2,
      newStart: 1,
      newCount: 3,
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
          kind: "delete",
          oldLine: 2,
          newLine: null,
          text: "before",
          noFinalNewline: false,
        },
        {
          id: "h0:r2",
          kind: "add",
          oldLine: null,
          newLine: 2,
          text: hostile,
          noFinalNewline: false,
        },
        {
          id: "h0:r3",
          kind: "add",
          oldLine: null,
          newLine: 3,
          text: "tail",
          noFinalNewline: true,
        },
      ],
    },
  ],
};
export const documentModel: DiffDocument = {
  snapshotId,
  repositoryId: "views-repo" as RepositoryId,
  scope: { kind: "working" },
  files: [model],
  createdAt: "2026-11-30T00:00:00Z",
  freshnessFingerprint: "views-fresh",
};
