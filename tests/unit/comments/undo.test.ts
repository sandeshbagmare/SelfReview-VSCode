import { afterEach, describe, expect, it } from "vitest";
import type { ReviewOperation, ReviewThread } from "../../../src/shared/review";
import { parseReviewSession } from "../../../src/store/schema";
import {
  addOperation,
  author,
  context,
  document,
  fixture,
  initialTime,
  laterTime,
  operationId,
  sessionId,
  value,
  type Fixture,
} from "../../fixtures/comments-store";

const fixtures: Fixture[] = [];
const setup = async () => {
  const f = await fixture();
  fixtures.push(f);
  value(await f.store.load("repo"));
  const first = value(await f.apply(addOperation, 0, 1));
  return { f, thread: first.session.threads[0]! };
};
const seededThread = (body: string, index: number): ReviewThread => ({
  id: `40000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  anchor: { kind: "review" },
  severity: "minor",
  tags: [],
  status: "open",
  comments: [
    {
      id: `50000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      author,
      body,
      createdAt: initialTime,
    },
  ],
  createdAt: initialTime,
  updatedAt: initialTime,
});
afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((f) => f.cleanup()));
});

describe("host-memory undo and typed lifecycle history", () => {
  it("restores a root thread before the nearest surviving original successor when both immediate neighbours were deleted", async () => {
    const f = await fixture(
      document({
        threads: ["A", "B", "C", "D", "E"].map(seededThread),
      }),
    );
    fixtures.push(f);
    value(await f.store.load("repo"));
    let snapshot = value(await f.store.getSnapshot(sessionId));
    const original = snapshot.session.threads;
    const ids = new Map(
      original.map((thread) => [thread.comments[0]!.body, thread]),
    );
    for (const [i, body] of ["B", "A", "C"].entries()) {
      const thread = ids.get(body)!;
      snapshot = value(
        await f.apply(
          {
            type: "comment.delete",
            threadId: thread.id,
            commentId: thread.comments[0]!.id,
          },
          snapshot.revision,
          i + 6,
        ),
      );
    }
    snapshot = value(
      await f.apply(
        { ...addOperation, body: "New" } as ReviewOperation,
        snapshot.revision,
        9,
      ),
    );
    const restored = value(
      await f.apply(
        { type: "review.undo", targetOperationId: operationId(6) },
        snapshot.revision,
        10,
      ),
    );
    expect(
      restored.session.threads.map((thread) => thread.comments[0]?.body),
    ).toEqual(["B", "D", "E", "New"]);
    expect(restored.session.threads[0]).toEqual(ids.get("B"));
  });

  it("restores a reply before the nearest surviving original successor when both immediate neighbours were deleted", async () => {
    const { f, thread } = await setup();
    let snapshot = value(await f.store.getSnapshot(sessionId));
    for (const [i, body] of ["A", "B", "C", "D", "E"].entries())
      snapshot = value(
        await f.apply(
          { type: "comment.reply", threadId: thread.id, body },
          snapshot.revision,
          i + 2,
        ),
      );
    const original = snapshot.session.threads[0]!.comments;
    const ids = new Map(original.map((comment) => [comment.body, comment.id]));
    for (const [i, body] of ["B", "A", "C"].entries())
      snapshot = value(
        await f.apply(
          {
            type: "comment.delete",
            threadId: thread.id,
            commentId: ids.get(body)!,
          },
          snapshot.revision,
          i + 7,
        ),
      );
    snapshot = value(
      await f.apply(
        { type: "comment.reply", threadId: thread.id, body: "New" },
        snapshot.revision,
        10,
      ),
    );
    const restored = value(
      await f.apply(
        { type: "review.undo", targetOperationId: operationId(7) },
        snapshot.revision,
        11,
      ),
    );
    expect(
      restored.session.threads[0]?.comments.map((comment) => comment.body),
    ).toEqual(["Root", "B", "D", "E", "New"]);
    expect(restored.session.threads[0]?.comments[1]).toEqual(
      original.find((comment) => comment.body === "B"),
    );
  });

  it("restores a deleted thread before its surviving original neighbour after an unrelated earlier deletion", async () => {
    const { f, thread: first } = await setup();
    const second = value(
      await f.apply(
        { ...addOperation, body: "Second" } as ReviewOperation,
        1,
        2,
      ),
    ).session.threads[1]!;
    value(
      await f.apply(
        { ...addOperation, body: "Third" } as ReviewOperation,
        2,
        3,
      ),
    );
    value(
      await f.apply(
        {
          type: "comment.delete",
          threadId: second.id,
          commentId: second.comments[0]!.id,
        },
        3,
        4,
      ),
    );
    value(
      await f.apply(
        {
          type: "comment.delete",
          threadId: first.id,
          commentId: first.comments[0]!.id,
        },
        4,
        5,
      ),
    );
    const restored = value(
      await f.apply(
        { type: "review.undo", targetOperationId: operationId(4) },
        5,
        6,
      ),
    );
    expect(restored.session.threads.map((t) => t.comments[0]?.body)).toEqual([
      "Second",
      "Third",
    ]);
  });

  it("can undo an earlier new operation in one atomic batch without exposing an intermediate thread", async () => {
    const f = await fixture();
    fixtures.push(f);
    value(await f.store.load("repo"));
    const events: unknown[] = [];
    f.store.subscribe((s) => events.push(s));
    const result = value(
      await f.store.applyBatch(
        {
          sessionId,
          expectedRevision: 0,
          operations: [
            { operationId: operationId(1), operation: addOperation },
            {
              operationId: operationId(2),
              operation: {
                type: "review.undo",
                targetOperationId: operationId(1),
              },
            },
          ],
        },
        context([operationId(1), operationId(2)]),
      ),
    );
    expect(result.revision).toBe(1);
    expect(result.session.threads).toEqual([]);
    expect(
      result.session.activity.map((a) => [a.kind, a.appliedAtRevision]),
    ).toEqual([
      ["thread.added", 1],
      ["review.undone", 1],
    ]);
    expect(result.receipts[1]?.entityIds).toEqual(
      result.receipts[0]?.entityIds,
    );
    expect(events).toEqual([{ session: result.session, revision: 1 }]);
    expect(parseReviewSession(result.session).ok).toBe(true);
  });

  it("edits without changing identity/creation time and restores the previous edited state after an unrelated change", async () => {
    const { f, thread } = await setup();
    const root = thread.comments[0]!;
    f.setTime(laterTime);
    const edited = value(
      await f.apply(
        {
          type: "comment.edit",
          threadId: thread.id,
          commentId: root.id,
          body: "Edited",
        },
        1,
        2,
      ),
    );
    expect(edited.session.threads[0]?.comments[0]).toEqual({
      ...root,
      body: "Edited",
      updatedAt: laterTime,
    });
    value(
      await f.apply(
        { ...addOperation, body: "Unrelated" } as ReviewOperation,
        2,
        3,
      ),
    );
    const undone = value(
      await f.apply(
        { type: "review.undo", targetOperationId: operationId(2) },
        3,
        4,
      ),
    );
    expect(undone.session.threads[0]?.comments[0]).toEqual(root);
    expect(undone.session.threads[1]?.comments[0]?.body).toBe("Unrelated");
    expect(undone.session.activity.at(-1)).toMatchObject({
      kind: "review.undone",
      effect: "update",
      targetOperationId: operationId(2),
      entityRefs: [{ kind: "comment", id: root.id, threadId: thread.id }],
    });
  });

  it("appends replies, deletes only one reply and restores it in original order", async () => {
    const { f, thread } = await setup();
    const firstReply = value(
      await f.apply(
        { type: "comment.reply", threadId: thread.id, body: "First reply" },
        1,
        2,
      ),
    ).session.threads[0]!.comments[1]!;
    const secondReply = value(
      await f.apply(
        { type: "comment.reply", threadId: thread.id, body: "Second reply" },
        2,
        3,
      ),
    ).session.threads[0]!.comments[2]!;
    const deleted = value(
      await f.apply(
        {
          type: "comment.delete",
          threadId: thread.id,
          commentId: firstReply.id,
        },
        3,
        4,
      ),
    );
    expect(deleted.session.threads[0]?.comments.map((c) => c.id)).toEqual([
      thread.comments[0]?.id,
      secondReply.id,
    ]);
    expect(deleted.receipts[0]?.entityIds).toEqual([thread.id, firstReply.id]);
    const restored = value(
      await f.apply(
        { type: "review.undo", targetOperationId: operationId(4) },
        4,
        5,
      ),
    );
    expect(restored.session.threads[0]?.comments).toEqual([
      thread.comments[0],
      firstReply,
      secondReply,
    ]);
    expect(restored.session.activity.at(-1)).toMatchObject({
      kind: "review.undone",
      effect: "restore",
      entityRefs: [{ kind: "comment", id: firstReply.id, threadId: thread.id }],
    });
    expect(parseReviewSession(restored.session).ok).toBe(true);
  });

  it("restores complete root deletion with metadata, replies and original thread position", async () => {
    const { f, thread } = await setup();
    value(
      await f.apply(
        { ...addOperation, body: "Second thread" } as ReviewOperation,
        1,
        2,
      ),
    );
    value(
      await f.apply(
        { type: "comment.reply", threadId: thread.id, body: "Retained reply" },
        2,
        3,
      ),
    );
    const beforeDelete = value(
      await f.apply(
        {
          type: "thread.update",
          threadId: thread.id,
          severity: "blocker",
          tags: ["security", "test"],
          promptOverride: "Private prompt",
        },
        3,
        4,
      ),
    ).session.threads[0]!;
    const deletionOperation: ReviewOperation = {
      type: "comment.delete",
      threadId: thread.id,
      commentId: thread.comments[0]!.id,
    };
    const deleted = value(await f.apply(deletionOperation, 4, 5));
    expect(deleted.session.threads.map((t) => t.comments[0]?.body)).toEqual([
      "Second thread",
    ]);
    expect(deleted.receipts[0]?.entityIds).toEqual([
      thread.id,
      ...beforeDelete.comments.map((c) => c.id),
    ]);
    expect(deleted.session.activity.at(-1)).toMatchObject({
      kind: "thread.deleted",
      entityRefs: [
        { kind: "thread", id: thread.id },
        ...beforeDelete.comments.map((c) => ({
          kind: "comment",
          id: c.id,
          threadId: thread.id,
        })),
      ],
    });
    const restarted = f.createStore();
    value(await restarted.load("repo"));
    const replay = value(
      await restarted.apply(
        {
          sessionId,
          expectedRevision: 0,
          operationId: operationId(5),
          operation: deletionOperation,
        },
        context([operationId(5)]),
      ),
    );
    expect(replay.receipts).toEqual(deleted.receipts);
    value(
      await f.apply(
        { ...addOperation, body: "Third thread" } as ReviewOperation,
        5,
        6,
      ),
    );
    const restored = value(
      await f.apply(
        { type: "review.undo", targetOperationId: operationId(5) },
        6,
        7,
      ),
    );
    expect(restored.session.threads[0]).toEqual(beforeDelete);
    expect(restored.session.threads.map((t) => t.comments[0]?.body)).toEqual([
      "Root",
      "Second thread",
      "Third thread",
    ]);
    expect(parseReviewSession(restored.session).ok).toBe(true);
    expect(value(await f.createStore().load("repo")).session).toEqual(
      restored.session,
    );
  });

  it("resolves, reopens and undoes status with one event per durable operation", async () => {
    const { f, thread } = await setup();
    const resolved = value(
      await f.apply(
        { type: "thread.setStatus", threadId: thread.id, status: "resolved" },
        1,
        2,
      ),
    );
    expect(resolved.session.threads[0]?.status).toBe("resolved");
    const reopened = value(
      await f.apply(
        { type: "thread.setStatus", threadId: thread.id, status: "open" },
        2,
        3,
      ),
    );
    expect(reopened.session.threads[0]?.status).toBe("open");
    const undone = value(
      await f.apply(
        { type: "review.undo", targetOperationId: operationId(3) },
        3,
        4,
      ),
    );
    expect(undone.session.threads[0]?.status).toBe("resolved");
    expect(undone.session.activity.map((e) => e.kind)).toEqual([
      "thread.added",
      "thread.resolved",
      "thread.reopened",
      "review.undone",
    ]);
  });

  it("undoes metadata including absent prompt and removes only the newly added reply", async () => {
    const { f, thread } = await setup();
    value(
      await f.apply(
        {
          type: "thread.update",
          threadId: thread.id,
          severity: "major",
          tags: ["bug"],
          promptOverride: "Prompt",
        },
        1,
        2,
      ),
    );
    const undoMetadata = value(
      await f.apply(
        { type: "review.undo", targetOperationId: operationId(2) },
        2,
        3,
      ),
    );
    expect(undoMetadata.session.threads[0]).toMatchObject({
      severity: "minor",
      tags: [],
    });
    expect(undoMetadata.session.threads[0]).not.toHaveProperty(
      "promptOverride",
    );
    const replied = value(
      await f.apply(
        { type: "comment.reply", threadId: thread.id, body: "Temporary" },
        3,
        4,
      ),
    );
    const reply = replied.session.threads[0]!.comments[1]!;
    const undone = value(
      await f.apply(
        { type: "review.undo", targetOperationId: operationId(4) },
        4,
        5,
      ),
    );
    expect(undone.session.threads[0]?.comments).toEqual(thread.comments);
    expect(undone.receipts[0]?.entityIds).toEqual([thread.id, reply.id]);
    expect(undone.session.activity.at(-1)).toMatchObject({
      kind: "review.undone",
      effect: "remove",
      entityRefs: [{ kind: "comment", id: reply.id, threadId: thread.id }],
    });
    expect(parseReviewSession(undone.session).ok).toBe(true);
  });

  it.each(["changedEdit", "newReply", "deletedParent"] as const)(
    "refuses undo that would overwrite %s without changing bytes, revision or events",
    async (kind) => {
      const { f, thread } = await setup();
      const rootId = thread.comments[0]!.id;
      let target = operationId(1);
      let revision = 1;
      if (kind === "changedEdit") {
        value(
          await f.apply(
            {
              type: "comment.edit",
              threadId: thread.id,
              commentId: rootId,
              body: "First edit",
            },
            revision++,
            2,
          ),
        );
        target = operationId(2);
        value(
          await f.apply(
            {
              type: "comment.edit",
              threadId: thread.id,
              commentId: rootId,
              body: "Intervening edit",
            },
            revision++,
            3,
          ),
        );
      } else if (kind === "newReply") {
        value(
          await f.apply(
            {
              type: "comment.reply",
              threadId: thread.id,
              body: "Must not delete this",
            },
            revision++,
            2,
          ),
        );
      } else {
        const reply = value(
          await f.apply(
            { type: "comment.reply", threadId: thread.id, body: "Reply" },
            revision++,
            2,
          ),
        ).session.threads[0]!.comments[1]!;
        value(
          await f.apply(
            {
              type: "comment.delete",
              threadId: thread.id,
              commentId: reply.id,
            },
            revision++,
            3,
          ),
        );
        target = operationId(3);
        value(
          await f.apply(
            { type: "comment.delete", threadId: thread.id, commentId: rootId },
            revision++,
            4,
          ),
        );
      }
      const before = await f.bytes();
      const accepted = value(await f.store.getSnapshot(sessionId));
      const events: unknown[] = [];
      f.store.subscribe((s) => events.push(s));
      expect(
        await f.apply(
          { type: "review.undo", targetOperationId: target },
          revision,
          10,
        ),
      ).toMatchObject({
        ok: false,
        error: {
          code: "undoConflict",
          details: { sessionId, currentRevision: revision },
        },
      });
      expect(await f.bytes()).toEqual(before);
      expect(value(await f.store.getSnapshot(sessionId))).toEqual(accepted);
      expect(events).toEqual([]);
    },
  );

  it("does not manufacture an inverse after restart or consume an inverse twice", async () => {
    const { f, thread } = await setup();
    const edit: ReviewOperation = {
      type: "comment.edit",
      threadId: thread.id,
      commentId: thread.comments[0]!.id,
      body: "Edited",
    };
    value(await f.apply(edit, 1, 2));
    const restarted = f.createStore();
    value(await restarted.load("repo"));
    expect(
      await restarted.apply(
        {
          sessionId,
          expectedRevision: 2,
          operationId: operationId(3),
          operation: { type: "review.undo", targetOperationId: operationId(2) },
        },
        context([operationId(3)]),
      ),
    ).toMatchObject({
      ok: false,
      error: { code: "undoUnavailable", details: { currentRevision: 2 } },
    });
    value(
      await f.apply(
        { type: "review.undo", targetOperationId: operationId(2) },
        2,
        4,
      ),
    );
    const before = await f.bytes();
    expect(
      await f.apply(
        { type: "review.undo", targetOperationId: operationId(2) },
        3,
        5,
      ),
    ).toMatchObject({ ok: false, error: { code: "undoUnavailable" } });
    expect(await f.bytes()).toEqual(before);
  });
});
