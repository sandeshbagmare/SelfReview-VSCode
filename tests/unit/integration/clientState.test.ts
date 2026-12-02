import { expect, it, vi } from "vitest";
import { createReviewState } from "../../../src/webview-svelte/reviewState";
import type { ReviewTransport } from "../../../src/webview-svelte/transport";
import type { Result } from "../../../src/shared/result";
import type { SliceBootstrap } from "../../../src/panel/sliceData";
import type { NormalizedFilePatch } from "../../../src/shared/diff";
import type { FileId, SnapshotId } from "../../../src/shared/git";
import {
  bootstrap,
  document,
  patch,
  repositoryId,
  scopes,
  snapshot,
  summary,
} from "../../fixtures/integration/bootstrap";
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function setup() {
  const transport = {
    connectWorkspace: vi
      .fn<ReviewTransport["connectWorkspace"]>()
      .mockResolvedValue({ ok: true, value: bootstrap() }),
    getReview: vi
      .fn<ReviewTransport["getReview"]>()
      .mockResolvedValue({ ok: true, value: snapshot() }),
    getDiff: vi
      .fn<ReviewTransport["getDiff"]>()
      .mockResolvedValue({ ok: true, value: document() }),
    getPatch: vi
      .fn<ReviewTransport["getPatch"]>()
      .mockResolvedValue({ ok: true, value: patch() }),
    applyReview: vi.fn<ReviewTransport["applyReview"]>().mockResolvedValue({
      ok: false,
      error: {
        code: "notAllowed",
        messageKey: "protocol.routeNotAvailable",
        retryable: false,
      },
    }),
    dispose: vi.fn(),
  };
  return { transport, state: createReviewState(transport) };
}
it.each(scopes)(
  "captures the actual saved scope %j without eager file fetch",
  async (scope) => {
    const { transport, state } = setup();
    transport.connectWorkspace.mockResolvedValue({
      ok: true,
      value: { ...bootstrap(), activeSession: snapshot(scope) },
    });
    transport.getDiff.mockResolvedValue({ ok: true, value: document(scope) });
    await state.load();
    expect(state.getSnapshot().bootstrap.status).toBe("ready");
    expect(state.getSnapshot().document).toEqual({
      status: "ready",
      value: document(scope),
    });
    expect(transport.getDiff).toHaveBeenCalledTimes(1);
    expect(transport.getDiff.mock.calls[0]?.slice(0, 2)).toEqual([
      repositoryId,
      scope,
    ]);
    expect(transport.getPatch).not.toHaveBeenCalled();
    expect(transport.getReview).not.toHaveBeenCalled();
  },
);
it("single-flights initialization while publishing loading", async () => {
  const { transport, state } = setup();
  const pending = deferred<Result<SliceBootstrap>>();
  transport.connectWorkspace.mockReturnValue(pending.promise);
  const first = state.load();
  const second = state.load();
  expect(state.getSnapshot().bootstrap.status).toBe("loading");
  expect(transport.connectWorkspace).toHaveBeenCalledTimes(1);
  pending.resolve({ ok: true, value: bootstrap() });
  await Promise.all([first, second]);
  expect(transport.getDiff).toHaveBeenCalledTimes(1);
});
it("fetches only one requested file, deduplicates pending calls and uses canonical parser", async () => {
  const { transport, state } = setup();
  const second = { ...summary(), fileId: "file-other" as FileId };
  transport.getDiff.mockResolvedValue({
    ok: true,
    value: { ...document(), files: [summary(), second] },
  });
  await state.load();
  const pending = deferred<Result<NormalizedFilePatch>>();
  transport.getPatch.mockReturnValue(pending.promise);
  const request = {
    snapshotId: summary().snapshotId,
    fileId: summary().fileId,
  };
  const first = state.requestFile(request);
  const duplicate = state.requestFile(request);
  expect(transport.getPatch).toHaveBeenCalledTimes(1);
  expect(transport.getPatch.mock.calls[0]?.[0]).toEqual(summary());
  expect(state.getSnapshot().files.get(request.fileId)?.status).toBe("loading");
  pending.resolve({ ok: true, value: patch() });
  await Promise.all([first, duplicate]);
  const loaded = state.getSnapshot().files.get(request.fileId);
  expect(loaded?.status).toBe("ready");
  if (loaded?.status !== "ready") throw new Error("Expected parsed file");
  expect(
    loaded.value.hunks[0]?.rows.map((row) => [
      row.kind,
      row.oldLine,
      row.newLine,
      row.text,
      row.noFinalNewline,
    ]),
  ).toEqual([
    ["delete", 1, null, "before", false],
    ["add", null, 1, "\ufeffafter\r", false],
    ["add", null, 2, "--- not a header", false],
    ["add", null, 3, "@@ literal source", true],
  ]);
  expect(
    state.getSnapshot().files.get(second.fileId)?.status ?? "notLoaded",
  ).toBe("notLoaded");
});
it("keeps an empty capture distinct from failure and never fetches absent identities", async () => {
  const { transport, state } = setup();
  transport.getDiff.mockResolvedValue({
    ok: true,
    value: { ...document(), files: [] },
  });
  await state.load();
  expect(state.getSnapshot().document).toEqual({
    status: "ready",
    value: { ...document(), files: [] },
  });
  await state.requestFile({
    snapshotId: "forged" as SnapshotId,
    fileId: summary().fileId,
  });
  expect(transport.getPatch).not.toHaveBeenCalled();
});
it("publishes corruption and uncertainty without substituting an empty saved session", async () => {
  const { transport, state } = setup();
  const failure = {
    ok: false as const,
    error: {
      code: "ioFailure" as const,
      messageKey: "store.commitUncertain",
      retryable: true,
      details: { outcome: "unknown", lastAcceptedRevision: 4 },
    },
  };
  transport.connectWorkspace.mockResolvedValue(failure);
  await state.load();
  expect(state.getSnapshot().bootstrap).toEqual({
    status: "error",
    error: failure.error,
  });
  expect(transport.getDiff).not.toHaveBeenCalled();
  transport.connectWorkspace.mockResolvedValue({
    ok: false,
    error: {
      code: "corruptStore",
      messageKey: "store.corrupt",
      retryable: false,
    },
  });
  await state.refresh();
  expect(state.getSnapshot().bootstrap).toMatchObject({
    status: "error",
    error: { code: "corruptStore", retryable: false },
  });
});
it("retains saved bootstrap after capture failure and permits explicit refresh", async () => {
  const { transport, state } = setup();
  transport.getDiff.mockResolvedValueOnce({
    ok: false,
    error: { code: "gitFailure", messageKey: "git.failed", retryable: true },
  });
  await state.load();
  expect(state.getSnapshot().bootstrap.status).toBe("ready");
  expect(state.getSnapshot().document).toMatchObject({
    status: "error",
    error: { code: "gitFailure" },
  });
  await state.refresh();
  expect(state.getSnapshot().document.status).toBe("ready");
});
it("makes malformed patch a visible parser error instead of a partial ready model", async () => {
  const { transport, state } = setup();
  await state.load();
  transport.getPatch.mockResolvedValue({
    ok: true,
    value: { ...patch(), patchText: "@@ -1 +1,3 @@\n-truncated\n" },
  });
  await state.requestFile({
    snapshotId: summary().snapshotId,
    fileId: summary().fileId,
  });
  expect(state.getSnapshot().files.get(summary().fileId)).toMatchObject({
    status: "error",
    error: { code: "invalidInput" },
  });
});
it("drops late old bootstrap after refresh even if it carries a larger revision", async () => {
  const { transport, state } = setup();
  const old = deferred<Result<SliceBootstrap>>();
  transport.connectWorkspace.mockReturnValueOnce(old.promise);
  const stale = state.load();
  await state.refresh();
  const current = state.getSnapshot();
  const older = bootstrap();
  old.resolve({
    ok: true,
    value: {
      ...older,
      activeSession: {
        ...snapshot(),
        revision: 99,
        session: { ...snapshot().session, revision: 99 },
      },
    },
  });
  await stale;
  expect(state.getSnapshot()).toEqual(current);
  expect(transport.getDiff).toHaveBeenCalledTimes(1);
});
it("refresh clears selection and files and rejects late patches", async () => {
  const { transport, state } = setup();
  await state.load();
  const pending = deferred<Result<NormalizedFilePatch>>();
  transport.getPatch.mockReturnValue(pending.promise);
  const stale = state.requestFile({
    snapshotId: summary().snapshotId,
    fileId: summary().fileId,
  });
  transport.getDiff.mockResolvedValue({
    ok: true,
    value: {
      ...document(),
      snapshotId: "new-snapshot" as SnapshotId,
      files: [],
    },
  });
  await state.refresh();
  pending.resolve({ ok: true, value: patch() });
  await stale;
  expect(state.getSnapshot().files.size).toBe(0);
  expect(state.getSnapshot().selection).toBeUndefined();
});
it("preserves exact physical old/new selection through mode changes and rejects invented anchors", async () => {
  const { state } = setup();
  await state.load();
  await state.requestFile({
    snapshotId: summary().snapshotId,
    fileId: summary().fileId,
  });
  const loaded = state.getSnapshot().files.get(summary().fileId);
  if (loaded?.status !== "ready") throw new Error("Expected parsed file");
  const hunk = loaded.value.hunks[0]!;
  const selection = {
    snapshotId: summary().snapshotId,
    fileId: summary().fileId,
    hunkId: hunk.id,
    rowId: hunk.rows[0]!.id,
    side: "old" as const,
    line: 1,
  };
  state.select(selection);
  state.setMode("unified");
  expect(state.getSnapshot().selection).toEqual(selection);
  expect(state.getSnapshot().mode).toBe("unified");
  state.select({ ...selection, side: "new" });
  expect(state.getSnapshot().selection).toEqual(selection);
  state.setMode("split");
  expect(state.getSnapshot().selection).toEqual(selection);
});
it("stops publication and transport work after dispose", async () => {
  const { transport, state } = setup();
  const pending = deferred<Result<SliceBootstrap>>();
  transport.connectWorkspace.mockReturnValue(pending.promise);
  const notices = vi.fn();
  const unsubscribe = state.subscribe(notices);
  const loading = state.load();
  state.dispose();
  const count = notices.mock.calls.length;
  pending.resolve({ ok: true, value: bootstrap() });
  await loading;
  await state.load();
  await state.refresh();
  expect(notices).toHaveBeenCalledTimes(count);
  expect(transport.getDiff).not.toHaveBeenCalled();
  expect(transport.dispose).toHaveBeenCalledTimes(1);
  unsubscribe();
});
