import * as assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Result } from "../../src/shared/result";
import type { ReviewOperation } from "../../src/shared/review";
import { ReviewStoreImpl } from "../../src/store/ReviewStoreImpl";

function accepted<T>(result: Result<T>): T {
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) throw new Error("Native Store assertion failed");
  return result.value;
}

/** Runs in the existing official extensionTestsPath host, including its actual Node floor. */
export async function runCommentStoreLifecycle(
  checks: string[],
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "selfreview-native-store-"));
  let unsubscribe: (() => void) | undefined;
  try {
    const options = {
      repositoryRoot: root,
      repositoryId: "native-store-fixture",
      clock: () => "2026-11-30T00:00:00.000Z",
      createId: randomUUID,
    };
    const actor = {
      id: "native-test:reviewer",
      displayName: "Native fixture reviewer",
      kind: "user" as const,
    };
    const context = (id: string) => ({ authors: new Map([[id, actor]]) });
    const store = new ReviewStoreImpl(options);
    const loaded = accepted(await store.load(options.repositoryId));
    assert.equal(loaded.revision, 0);
    const sessionId = loaded.session.id;
    const activePath = join(root, ".selfreview", "review.json");
    const recoveryPath = join(
      root,
      ".selfreview",
      "recovery",
      `${sessionId}.json`,
    );
    assert.deepEqual(await readFile(activePath), await readFile(recoveryPath));
    checks.push(
      "Actual Store initializes a durable pair inside extension-host Node",
    );

    const apply = async (
      target: ReviewStoreImpl,
      operation: ReviewOperation,
      revision: number,
      id: string,
    ) =>
      accepted(
        await target.apply(
          { sessionId, operationId: id, expectedRevision: revision, operation },
          context(id),
        ),
      );
    const notifications: unknown[] = [];
    unsubscribe = store.subscribe((snapshot) => notifications.push(snapshot));
    const addId = randomUUID();
    const add: ReviewOperation = {
      type: "thread.add",
      anchor: { kind: "review" },
      severity: "minor",
      tags: ["bug"],
      body: "Native root",
    };
    const created = await apply(store, add, 0, addId);
    assert.equal(created.revision, 1);
    const thread = created.session.threads[0];
    assert.ok(thread);
    const replyId = randomUUID();
    const replied = await apply(
      store,
      { type: "comment.reply", threadId: thread.id, body: "Native reply" },
      1,
      replyId,
    );
    const reply = replied.session.threads[0]?.comments[1];
    assert.ok(reply);
    const editId = randomUUID();
    const edited = await apply(
      store,
      {
        type: "comment.edit",
        threadId: thread.id,
        commentId: reply.id,
        body: "Edited native reply",
      },
      2,
      editId,
    );
    assert.equal(edited.revision, 3);
    const undone = await apply(
      store,
      { type: "review.undo", targetOperationId: editId },
      3,
      randomUUID(),
    );
    assert.equal(undone.revision, 4);
    assert.deepEqual(undone.session.threads[0]?.comments[1], reply);
    assert.equal(undone.session.activity.at(-1)?.kind, "review.undone");
    const bytes = await readFile(activePath);
    const replayed = await apply(store, add, 0, addId);
    assert.equal(replayed.replayed, true);
    assert.equal(replayed.revision, 4);
    assert.equal(notifications.length, 4);
    assert.deepEqual(await readFile(activePath), bytes);
    checks.push(
      "Actual Store commits comment history, host-memory undo and idempotent replay",
    );

    const restarted = new ReviewStoreImpl(options);
    assert.deepEqual(accepted(await restarted.load(options.repositoryId)), {
      session: undone.session,
      revision: 4,
    });
    assert.equal((await apply(restarted, add, 0, addId)).replayed, true);
    const unavailableId = randomUUID();
    const unavailable = await restarted.apply(
      {
        sessionId,
        operationId: unavailableId,
        expectedRevision: 4,
        operation: { type: "review.undo", targetOperationId: replyId },
      },
      context(unavailableId),
    );
    assert.equal(unavailable.ok, false);
    if (!unavailable.ok)
      assert.equal(unavailable.error.code, "undoUnavailable");
    assert.deepEqual(await readFile(activePath), bytes);
    checks.push(
      "Actual Store restart retains replay history and keeps inverse memory private",
    );

    const deleteId = randomUUID();
    const removed = await apply(
      restarted,
      { type: "comment.delete", threadId: thread.id, commentId: reply.id },
      4,
      deleteId,
    );
    assert.equal(removed.session.threads[0]?.comments.length, 1);
    const restored = await apply(
      restarted,
      { type: "review.undo", targetOperationId: deleteId },
      5,
      randomUUID(),
    );
    assert.equal(restored.revision, 6);
    assert.deepEqual(restored.session.threads[0]?.comments[1], reply);
    assert.equal("submissions" in restored.session, false);
    assert.deepEqual(await readFile(activePath), await readFile(recoveryPath));
    assert.equal(accepted(await restarted.getSnapshot(sessionId)).revision, 6);
    checks.push(
      "Actual Store restores reply identity and exact durable recovery inside the native host",
    );
  } finally {
    unsubscribe?.();
    await rm(root, { recursive: true, force: true });
  }
}
