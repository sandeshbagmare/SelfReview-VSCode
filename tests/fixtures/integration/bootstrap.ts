import type {
  DiffDocument,
  DiffFileSummary,
  NormalizedFilePatch,
} from "../../../src/shared/diff";
import type {
  FileId,
  Oid,
  RepositoryId,
  ReviewScope,
  SnapshotId,
} from "../../../src/shared/git";
import { strings } from "../../../src/shared/i18n";
import type { SliceBootstrap } from "../../../src/panel/sliceData";
import type { ReviewSnapshot } from "../../../src/store/ReviewStore";

export const repositoryId = "repo-selected" as RepositoryId;
export const scopes: readonly ReviewScope[] = [
  { kind: "working" },
  { kind: "staged" },
  {
    kind: "commit",
    commitOid: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as Oid,
  },
  {
    kind: "range",
    startOid: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as Oid,
    endOid: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" as Oid,
  },
  { kind: "branch", baseRef: "refs/heads/main", headRef: "refs/heads/topic" },
];
export function snapshot(
  scope: ReviewScope = { kind: "working" },
): ReviewSnapshot {
  return {
    revision: 0,
    session: {
      schemaVersion: 2,
      id: "session-saved",
      repositoryId,
      revision: 0,
      title: "",
      scope,
      description: { repositoryId, localMarkdown: "", syncState: "unpaired" },
      threads: [],
      activity: [],
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    },
  };
}
export function bootstrap(): SliceBootstrap {
  return {
    protocolVersion: 1,
    capabilities: [],
    locale: "en",
    strings: { ...strings },
    repositories: [{ id: repositoryId, label: "Selected worktree" }],
    activeSession: snapshot(),
    diffState: "notLoaded",
  };
}
export function summary(): DiffFileSummary {
  return {
    fileId: "file-selected" as FileId,
    snapshotId: "snapshot-selected" as SnapshotId,
    oldPath: 'old/quote"\\name\n.ts',
    newPath: "../literal/<source>:name.ts",
    status: "renamed",
    additions: 3,
    deletions: 1,
    isBinary: false,
  };
}
export function document(
  scope: ReviewScope = { kind: "working" },
): DiffDocument {
  return {
    snapshotId: "snapshot-selected" as SnapshotId,
    repositoryId,
    scope,
    files: [summary()],
    createdAt: "2026-12-01T00:00:00.000Z",
    freshnessFingerprint: "fresh-selected",
  };
}
export function patch(): NormalizedFilePatch {
  return {
    ...summary(),
    patchText:
      "@@ -1 +1,3 @@\n-before\n+\uFEFFafter\r\n+--- not a header\n+@@ literal source\n\\ No newline at end of file\n",
  };
}
