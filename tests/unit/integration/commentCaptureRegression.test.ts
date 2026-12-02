import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type {
  DiffDocument,
  NormalizedFilePatch,
} from "../../../src/shared/diff";
import {
  ReviewController,
  type ReviewControllerOptions,
} from "../../../src/panel/reviewController";
import type {
  FileId,
  RepositoryId,
  RepositoryInfo,
  ReviewScope,
  SnapshotId,
} from "../../../src/shared/git";
import { err, ok, type Result } from "../../../src/shared/result";
import type {
  ReviewOperationEnvelope,
  ReviewAuthor,
} from "../../../src/shared/review";
import type {
  ReviewSnapshot,
  ReviewStoreListener,
} from "../../../src/store/ReviewStore";
import {
  ReviewStoreImpl,
  type ReviewStoreOptions,
} from "../../../src/store/ReviewStoreImpl";

const filePath = "src/example.ts";
const scope: ReviewScope = { kind: "working" };
const author: ReviewAuthor = {
  id: "00000000-0000-4000-8000-000000000002",
  displayName: "Test user",
  kind: "user",
};

const uuid = (n: number) =>
  `40000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

interface Capture {
  readonly document: DiffDocument;
  readonly patch: NormalizedFilePatch;
  readonly lineText: string;
}

function capture(
  snapshotId: SnapshotId,
  lineText: string,
  freshness: string,
  captureScope: ReviewScope = scope,
): Capture {
  const fileId = "file-regression" as FileId;
  const summary = {
    fileId,
    snapshotId,
    oldPath: filePath,
    newPath: filePath,
    status: "modified" as const,
    additions: 1,
    deletions: 1,
    isBinary: false,
  };
  return {
    document: {
      snapshotId,
      repositoryId: "repo-regression" as RepositoryId,
      scope: captureScope,
      files: [summary],
      createdAt: "2026-12-01T00:00:00.000Z",
      freshnessFingerprint: freshness,
    },
    patch: {
      ...summary,
      patchText: `@@ -1 +1 @@\n-old\n+${lineText}\n`,
    },
    lineText,
  };
}

class EmittingStore extends ReviewStoreImpl {
  private attached?: ReviewStoreListener;

  subscribe(listener: ReviewStoreListener): () => void {
    this.attached = listener;
    const unsubscribe = super.subscribe(listener);
    return () => {
      if (this.attached === listener) this.attached = undefined;
      unsubscribe();
    };
  }

  emit(snapshot: ReviewSnapshot): void {
    this.attached?.(snapshot);
  }
}

interface Harness {
  readonly root: string;
  readonly repositoryId: RepositoryId;
  readonly controller: ReviewController;
  readonly captures: readonly Capture[];
  readonly store?: ReviewStoreImpl;
  readonly emittingStore?: EmittingStore;
  cleanup(): Promise<void>;
}

async function createHarness(withEmittingStore = false): Promise<Harness> {
  const root = await mkdtemp(join(tmpdir(), "selfreview-t006-capture-"));
  const repositoryId = "repo-regression" as RepositoryId;
  const uri = pathToFileURL(root).href;
  const repository: RepositoryInfo = {
    id: repositoryId,
    rootUri: uri,
    gitDir: join(root, ".git"),
    commonDir: join(root, ".git"),
    defaultBaseCandidates: [],
    repositoryState: "normal",
  };
  const captures = [
    capture("snapshot-a" as SnapshotId, "alpha", "fresh-a"),
    capture("snapshot-b" as SnapshotId, "bravo", "fresh-b"),
  ];
  const stagedCapture = capture(
    "snapshot-staged" as SnapshotId,
    "staged-change",
    "fresh-staged",
    { kind: "staged" },
  );
  const allCaptures = [...captures, stagedCapture];
  let captureIndex = 0;
  let emittingStore: EmittingStore | undefined;
  let store: ReviewStoreImpl | undefined;
  const git: ReviewControllerOptions["git"] = {
    discoverRepositories: async () => ok([repository]),
    getRepository: async () => ok(repository),
    getDiff: async (_repositoryId, requestedScope) => {
      if (requestedScope.kind === "staged") return ok(stagedCapture.document);
      const value = captures[Math.min(captureIndex++, captures.length - 1)]!;
      return ok(value.document);
    },
    getFilePatch: async (snapshotId, fileId) => {
      const value = allCaptures.find(
        (item) => item.document.snapshotId === snapshotId,
      );
      if (!value || fileId !== value.patch.fileId)
        return err({
          code: "notFound",
          messageKey: "git.fileNotFound",
          retryable: false,
        });
      return ok(value.patch);
    },
    getContext: async (snapshotId, fileId, side, range) => {
      const value = allCaptures.find(
        (item) => item.document.snapshotId === snapshotId,
      );
      if (
        !value ||
        fileId !== value.patch.fileId ||
        side !== "new" ||
        range.startLine !== 1 ||
        range.endLine !== 1
      )
        return err({
          code: "notFound",
          messageKey: "git.fileNotFound",
          retryable: false,
        });
      return ok([
        { lineNumber: 1, text: value.lineText, noFinalNewline: false },
      ]);
    },
  };
  let id = 0;
  const controller = new ReviewController({
    git,
    workspaceUris: () => [uri],
    chooseRepository: async () => repositoryId,
    isTrusted: () => true,
    isReadOnly: () => false,
    locale: "en",
    clock: () => "2026-12-01T00:00:00.000Z",
    createId: () => uuid(++id),
    getLocalAuthor: () => author,
    createStore: (options: ReviewStoreOptions) => {
      const created = withEmittingStore
        ? new EmittingStore(options)
        : new ReviewStoreImpl(options);
      store = created;
      if (created instanceof EmittingStore) emittingStore = created;
      return created;
    },
  });
  return {
    root,
    repositoryId,
    controller,
    captures,
    get store() {
      return store;
    },
    get emittingStore() {
      return emittingStore;
    },
    cleanup: async () => {
      controller.dispose();
      await rm(root, { recursive: true, force: true });
    },
  };
}

function requireValue<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

function addEnvelope(
  sessionId: string,
  expectedRevision: number,
  snapshotId: SnapshotId | undefined,
  operationId: string,
  body: string,
): ReviewOperationEnvelope {
  return {
    operationId,
    sessionId,
    expectedRevision,
    operation: {
      type: "thread.add",
      anchor: {
        kind: "range",
        path: filePath,
        side: "new",
        startLine: 1,
        endLine: 1,
        ...(snapshotId === undefined ? {} : { snapshotId }),
        contextHash: "caller-provided-context",
        mapping: "unmapped",
      },
      severity: "minor",
      tags: [],
      body,
    },
  };
}

async function persistedDocument(
  root: string,
): Promise<Record<string, unknown>> {
  return JSON.parse(
    await readFile(join(root, ".selfreview", "review.json"), "utf8"),
  ) as Record<string, unknown>;
}

describe("ReviewController comment capture regressions", () => {
  it("rejects a thread.add from recaptured snapshot A instead of rebinding it to B", async () => {
    const harness = await createHarness();
    try {
      const initial = requireValue(
        await harness.controller.bootstrap(),
      ).activeSession!;
      const snapshotA = requireValue(
        await harness.controller.getDiff(harness.repositoryId, scope),
      );
      const snapshotB = requireValue(
        await harness.controller.getDiff(harness.repositoryId, scope),
      );
      const fileA = snapshotA.files[0]!;
      const fileB = snapshotB.files[0]!;
      expect(snapshotB.snapshotId).not.toBe(snapshotA.snapshotId);
      expect(fileB).toMatchObject({
        fileId: fileA.fileId,
        oldPath: filePath,
        newPath: filePath,
      });
      expect(
        requireValue(
          await harness.controller.getPatch(snapshotB.snapshotId, fileB.fileId),
        ).patchText,
      ).toContain("+bravo");

      const result = await harness.controller.applyReview(
        addEnvelope(
          initial.session.id,
          initial.revision,
          snapshotA.snapshotId,
          uuid(900),
          "must not follow a newer capture",
        ),
      );

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(["notAllowed", "staleSnapshot"]).toContain(result.error.code);
      expect([
        "review.contextChanged",
        "git.snapshotExpired",
        "git.captureChanged",
      ]).toContain(result.error.messageKey);

      const raw = await persistedDocument(harness.root);
      expect(raw.threads).toEqual([]);
      const reloaded = requireValue(
        await new ReviewStoreImpl({
          repositoryRoot: harness.root,
          repositoryId: harness.repositoryId,
          clock: () => "2026-12-01T00:00:00.000Z",
          createId: () => uuid(901),
        }).load(harness.repositoryId),
      );
      expect(reloaded.session.threads).toHaveLength(0);
    } finally {
      await harness.cleanup();
    }
  });

  it("keeps a same-snapshot capture usable across two subscribed comment commits", async () => {
    const harness = await createHarness();
    try {
      const initial = requireValue(
        await harness.controller.bootstrap(),
      ).activeSession!;
      const captured = requireValue(
        await harness.controller.getDiff(harness.repositoryId, scope),
      );
      const file = captured.files[0]!;
      const first = requireValue(
        await harness.controller.applyReview(
          addEnvelope(
            initial.session.id,
            initial.revision,
            captured.snapshotId,
            uuid(910),
            "first same-line comment",
          ),
        ),
      );

      const patchAfterFirstComment = await harness.controller.getPatch(
        captured.snapshotId,
        file.fileId,
      );
      expect(patchAfterFirstComment).toMatchObject({
        ok: true,
        value: { snapshotId: captured.snapshotId, fileId: file.fileId },
      });
      if (!patchAfterFirstComment.ok) return;
      expect(patchAfterFirstComment.value.patchText).toContain("+alpha");

      const second = await harness.controller.applyReview(
        addEnvelope(
          initial.session.id,
          first.revision,
          captured.snapshotId,
          uuid(920),
          "second same-line comment",
        ),
      );
      expect(second.ok).toBe(true);
      if (!second.ok) return;

      const raw = await persistedDocument(harness.root);
      expect(raw.threads).toHaveLength(2);
      expect(raw.threads).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            anchor: expect.objectContaining({
              snapshotId: captured.snapshotId,
              path: filePath,
              side: "new",
              startLine: 1,
              endLine: 1,
            }),
            comments: [
              expect.objectContaining({ body: "first same-line comment" }),
            ],
          }),
          expect.objectContaining({
            anchor: expect.objectContaining({
              snapshotId: captured.snapshotId,
              path: filePath,
              side: "new",
              startLine: 1,
              endLine: 1,
            }),
            comments: [
              expect.objectContaining({ body: "second same-line comment" }),
            ],
          }),
        ]),
      );

      const reloaded = requireValue(
        await new ReviewStoreImpl({
          repositoryRoot: harness.root,
          repositoryId: harness.repositoryId,
          clock: () => "2026-12-01T00:00:00.000Z",
          createId: () => uuid(921),
        }).load(harness.repositoryId),
      );
      expect(reloaded.session.threads).toHaveLength(2);
      expect(
        reloaded.session.threads.map((thread) => ({
          body: thread.comments[0]?.body,
          snapshotId:
            thread.anchor.kind === "range"
              ? thread.anchor.snapshotId
              : undefined,
          line:
            thread.anchor.kind === "range"
              ? thread.anchor.startLine
              : undefined,
        })),
      ).toEqual([
        {
          body: "first same-line comment",
          snapshotId: captured.snapshotId,
          line: 1,
        },
        {
          body: "second same-line comment",
          snapshotId: captured.snapshotId,
          line: 1,
        },
      ]);
    } finally {
      await harness.cleanup();
    }
  });

  it("rejects a thread.add without snapshotId before Store.apply or persistence", async () => {
    const harness = await createHarness();
    try {
      const initial = requireValue(
        await harness.controller.bootstrap(),
      ).activeSession!;
      requireValue(
        await harness.controller.getDiff(harness.repositoryId, scope),
      );
      const store = harness.store;
      expect(store).toBeInstanceOf(ReviewStoreImpl);
      if (!store) return;
      const apply = vi.spyOn(store, "apply");

      const result = await harness.controller.applyReview(
        addEnvelope(
          initial.session.id,
          initial.revision,
          undefined,
          uuid(930),
          "must have a capture snapshot",
        ),
      );

      expect(result).toMatchObject({
        ok: false,
        error: {
          code: "notAllowed",
          messageKey: "review.contextChanged",
        },
      });
      expect(apply).not.toHaveBeenCalled();
      expect((await persistedDocument(harness.root)).threads).toEqual([]);
    } finally {
      await harness.cleanup();
    }
  });

  it("rejects the old capture but reads a fresh staged capture after a subscribed scope change", async () => {
    const harness = await createHarness(true);
    try {
      const initial = requireValue(
        await harness.controller.bootstrap(),
      ).activeSession!;
      const captured = requireValue(
        await harness.controller.getDiff(harness.repositoryId, scope),
      );
      const store = harness.emittingStore;
      expect(store).toBeDefined();
      if (!store) return;
      const current = requireValue(await store.getSnapshot(initial.session.id));
      const nextRevision = current.revision + 1;
      store.emit({
        revision: nextRevision,
        session: {
          ...current.session,
          revision: nextRevision,
          scope: { kind: "staged" },
          updatedAt: "2026-12-01T00:00:01.000Z",
        },
      });

      expect(
        await harness.controller.getPatch(
          captured.snapshotId,
          captured.files[0]!.fileId,
        ),
      ).toMatchObject({
        ok: false,
        error: { messageKey: "review.contextChanged" },
      });

      const staged = requireValue(
        await harness.controller.getDiff(harness.repositoryId, {
          kind: "staged",
        }),
      );
      expect(staged).toMatchObject({
        snapshotId: "snapshot-staged",
        scope: { kind: "staged" },
      });
      const stagedPatch = requireValue(
        await harness.controller.getPatch(
          staged.snapshotId,
          staged.files[0]!.fileId,
        ),
      );
      expect(stagedPatch.patchText).toContain("+staged-change");
    } finally {
      await harness.cleanup();
    }
  });
});
