import { afterEach, describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { ReviewStoreImpl } from "../../../src/store/ReviewStoreImpl";
import { parseReviewSession } from "../../../src/store/schema";
import type {
  ReviewAuthor,
  ReviewOperation,
  ReviewSession,
  ReviewTag,
} from "../../../src/shared/review";
import {
  addOperation,
  agent,
  author,
  context,
  fixture,
  faultFilesystem,
  document,
  initialTime,
  laterTime,
  operationId,
  sessionId,
  value,
  type Fixture,
} from "../../fixtures/comments-store";

const cleanups: Fixture[] = [];
const setup = async () => {
  const f = await fixture();
  cleanups.push(f);
  value(await f.store.load("repo"));
  return f;
};
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((f) => f.cleanup()));
});

describe("serialized durable comment transactions", () => {
  it("does not classify an invented errno-like programmer error as a known native I/O error", async () => {
    const f = await fixture();
    cleanups.push(f);
    let failNext = false;
    let sequence = 1400;
    const unexpected = Object.assign(
      new Error("Trusted logic fault diagnostic"),
      { code: "ELOGIC" },
    );
    const store = new ReviewStoreImpl({
      repositoryRoot: f.root,
      repositoryId: "repo",
      clock: () => {
        if (failNext) {
          failNext = false;
          throw unexpected;
        }
        return initialTime;
      },
      createId: () =>
        `60000000-0000-4000-8000-${(sequence++).toString(16).padStart(12, "0")}`,
    });
    value(await store.load("repo"));
    const before = await f.bytes();
    failNext = true;
    const envelope = {
      sessionId,
      operationId: operationId(1),
      expectedRevision: 0,
      operation: addOperation,
    };
    await expect(store.apply(envelope, context([operationId(1)]))).rejects.toBe(
      unexpected,
    );
    expect(await f.bytes()).toEqual(before);
    expect(
      value(await store.apply(envelope, context([operationId(1)]))).revision,
    ).toBe(1);
  });

  it("captures operation and resolved author at invocation before the first queued microtask", async () => {
    const f = await setup();
    const operation = {
      ...addOperation,
      body: "Invocation body",
    } as ReviewOperation & { body: string };
    const actor = { ...author, displayName: "Invocation reviewer" };
    const originalOperation = { ...operation };
    const originalAuthor = { ...actor };
    const actors = new Map([[operationId(1), actor]]);
    const pending = f.store.apply(
      {
        sessionId,
        operationId: operationId(1),
        expectedRevision: 0,
        operation,
      },
      { authors: actors },
    );
    operation.body = "Mutated after invocation";
    actor.id = "mutated:user";
    actor.displayName = "Mutated reviewer";
    actors.set(operationId(1), { ...agent });
    const committed = value(await pending);
    expect(committed.session.threads[0]?.comments[0]?.body).toBe(
      "Invocation body",
    );
    expect(committed.session.threads[0]?.comments[0]?.author).toEqual(
      originalAuthor,
    );
    expect(
      value(
        await f.store.apply(
          {
            sessionId,
            operationId: operationId(1),
            expectedRevision: 0,
            operation: originalOperation,
          },
          context([operationId(1)], originalAuthor),
        ),
      ).replayed,
    ).toBe(true);
    expect((await f.disk()).revision).toBe(1);
  });

  it.each(["clock", "createId"] as const)(
    "lets an unexpected trusted %s fault reach the dispatcher boundary and keeps the queue usable",
    async (target) => {
      const f = await fixture();
      cleanups.push(f);
      let failNext: typeof target | undefined;
      let sequence = 1200;
      const unexpected = new Error("Trusted callback fault diagnostic");
      const store = new ReviewStoreImpl({
        repositoryRoot: f.root,
        repositoryId: "repo",
        clock: () => {
          if (failNext === "clock") {
            failNext = undefined;
            throw unexpected;
          }
          return initialTime;
        },
        createId: () => {
          if (failNext === "createId") {
            failNext = undefined;
            throw unexpected;
          }
          return `60000000-0000-4000-8000-${(sequence++).toString(16).padStart(12, "0")}`;
        },
      });
      value(await store.load("repo"));
      const before = await f.bytes();
      const events: unknown[] = [];
      store.subscribe((s) => events.push(s));
      failNext = target;
      const envelope = {
        sessionId,
        operationId: operationId(1),
        expectedRevision: 0,
        operation: addOperation,
      };
      await expect(
        store.apply(envelope, context([operationId(1)])),
      ).rejects.toBe(unexpected);
      expect(await f.bytes()).toEqual(before);
      expect(value(await store.getSnapshot(sessionId)).revision).toBe(0);
      expect(events).toEqual([]);
      expect(
        value(await store.apply(envelope, context([operationId(1)]))).revision,
      ).toBe(1);
      expect(events).toHaveLength(1);
    },
  );

  it("returns receipts in captured batch order when the caller mutates IDs and order during I/O", async () => {
    let armed = false;
    let mutated = false;
    const first = { operationId: operationId(1), operation: addOperation };
    const second = {
      operationId: operationId(2),
      operation: { ...addOperation, body: "Second" } as ReviewOperation,
    };
    const operations = [first, second];
    const filesystem = faultFilesystem((method, path) => {
      if (
        armed &&
        !mutated &&
        method === "open" &&
        path.endsWith("review.lock")
      ) {
        mutated = true;
        first.operationId = operationId(99);
        operations.reverse();
      }
      return false;
    });
    const f = await fixture(document(), filesystem);
    cleanups.push(f);
    value(await f.store.load("repo"));
    armed = true;
    const result = value(
      await f.store.applyBatch(
        { sessionId, expectedRevision: 0, operations },
        context([operationId(1), operationId(2)]),
      ),
    );
    expect(mutated).toBe(true);
    expect(result.receipts.map((r) => r?.operationId)).toEqual([
      operationId(1),
      operationId(2),
    ]);
    expect(result.session.threads.map((t) => t.comments[0]?.body)).toEqual([
      "Root",
      "Second",
    ]);
  });

  it("uses the declared ReadonlyMap contract without requiring a concrete Map implementation", async () => {
    const f = await setup();
    const original = new Map([[operationId(1), author]]);
    const authors: ReadonlyMap<string, ReviewAuthor> = {
      size: original.size,
      get: (key) => original.get(key),
      has: (key) => original.has(key),
      entries: () => original.entries(),
      keys: () => original.keys(),
      values: () => original.values(),
      forEach: (callback, thisArg) =>
        original.forEach((item, key) =>
          callback.call(thisArg, item, key, authors),
        ),
      [Symbol.iterator]: () => original[Symbol.iterator](),
    };
    const result = value(
      await f.store.apply(
        {
          sessionId,
          operationId: operationId(1),
          expectedRevision: 0,
          operation: addOperation,
        },
        { authors },
      ),
    );
    expect(result.session.threads[0]?.comments[0]?.author).toEqual(author);
  });

  it("persists the captured input corresponding to its hash when caller-owned nested values mutate during I/O", async () => {
    let armed = false;
    let mutated = false;
    const anchor = { kind: "file" as const, path: "src/original.ts" };
    const tags: ReviewTag[] = [];
    const operation: ReviewOperation = {
      type: "thread.add",
      anchor,
      tags,
      severity: "minor",
      body: "Root",
    };
    const filesystem = faultFilesystem((method, path) => {
      if (
        armed &&
        !mutated &&
        method === "open" &&
        path.endsWith("review.lock")
      ) {
        mutated = true;
        anchor.path = "src/changed.ts";
        tags.push("security");
      }
      return false;
    });
    const f = await fixture(document(), filesystem);
    cleanups.push(f);
    value(await f.store.load("repo"));
    armed = true;
    const result = value(await f.apply(operation, 0, 1));
    expect(mutated).toBe(true);
    expect(result.session.threads[0]?.anchor).toEqual({
      kind: "file",
      path: "src/original.ts",
    });
    expect(result.session.threads[0]?.tags).toEqual([]);
    expect((await f.disk()).threads[0]?.anchor).toEqual({
      kind: "file",
      path: "src/original.ts",
    });
    expect(
      value(
        await f.apply(
          {
            type: "thread.add",
            anchor: { kind: "file", path: "src/original.ts" },
            tags: [],
            severity: "minor",
            body: "Root",
          },
          0,
          1,
        ),
      ).replayed,
    ).toBe(true);
  });

  it("creates a thread only after writing a valid active and recovery document", async () => {
    const f = await setup();
    const events: ReviewSession[] = [];
    f.store.subscribe((snapshot) => events.push(snapshot.session));
    const result = value(await f.apply(addOperation, 0, 1));
    expect(result.revision).toBe(1);
    expect(result.replayed).toBe(false);
    expect(result.session.threads[0]).toMatchObject({
      severity: "minor",
      tags: [],
      status: "open",
      comments: [{ body: "Root", author, createdAt: initialTime }],
    });
    expect(result.receipts[0]?.entityIds).toEqual([
      result.session.threads[0]?.id,
      result.session.threads[0]?.comments[0]?.id,
    ]);
    expect(events).toEqual([result.session]);
    expect(parseReviewSession(result.session).ok).toBe(true);
    expect(Object.keys(result.session).sort()).toEqual(
      [
        "schemaVersion",
        "id",
        "revision",
        "repositoryId",
        "title",
        "scope",
        "description",
        "threads",
        "activity",
        "createdAt",
        "updatedAt",
      ].sort(),
    );
    expect((await f.disk()).submissions).toEqual([]);
    expect(await readFile(f.recovery())).toEqual(await f.bytes());
    const restarted = f.createStore();
    expect(value(await restarted.load("repo"))).toEqual({
      revision: 1,
      session: result.session,
    });
  });

  it("does not expose mutable accepted state through results or subscribers", async () => {
    const f = await setup();
    let published: ReviewSession | undefined;
    f.store.subscribe((s) => {
      published = s.session;
    });
    const accepted = value(await f.apply(addOperation, 0, 1));
    for (const exposed of [accepted.session, published]) {
      try {
        (
          exposed?.threads as unknown as { comments: { body: string }[] }[]
        )[0]!.comments[0]!.body = "tampered";
      } catch {
        /* Frozen snapshots may reject mutation. */
      }
    }
    expect(
      value(await f.store.getSnapshot(sessionId)).session.threads[0]
        ?.comments[0]?.body,
    ).toBe("Root");
    expect((await f.disk()).threads[0]?.comments[0]?.body).toBe("Root");
  });

  it("replays after restart without another write, revision or event", async () => {
    const f = await setup();
    const first = value(await f.apply(addOperation, 0, 1));
    const before = await f.bytes();
    const restarted = f.createStore();
    value(await restarted.load("repo"));
    const events: unknown[] = [];
    restarted.subscribe((s) => events.push(s));
    const replay = value(
      await restarted.apply(
        {
          sessionId,
          expectedRevision: 0,
          operationId: operationId(1),
          operation: addOperation,
        },
        context([operationId(1)], { ...author, displayName: "Renamed" }),
      ),
    );
    expect(replay).toEqual({ ...first, replayed: true });
    expect(await f.bytes()).toEqual(before);
    expect(events).toEqual([]);
    expect(replay.session.threads[0]?.comments[0]?.author.displayName).toBe(
      "Reviewer",
    );
  });

  it("hashes sorted canonical JSON with resolved actor identity and exact strings", async () => {
    const f = await setup();
    const result = value(await f.apply(addOperation, 0, 1));
    // SHA-256 of the hand-written canonical JSON specified by docs/architecture/contracts.md.
    expect(result.receipts[0]?.operationHash).toBe(
      "0dc879c16fc28aa8ce049a6165430d72ecf1a83b6690bad50ccdc75a595dedc1",
    );
    const shuffled = {
      body: "Root",
      tags: [],
      severity: "minor",
      anchor: { kind: "review" },
      type: "thread.add",
    } as ReviewOperation;
    expect(value(await f.apply(shuffled, 0, 1)).replayed).toBe(true);
    const before = await f.bytes();
    expect(
      await f.apply(addOperation, 1, 1, { ...author, id: "local:other" }),
    ).toMatchObject({
      ok: false,
      error: {
        code: "idempotencyConflict",
        details: { currentRevision: 1, sessionId },
      },
    });
    expect(
      await f.apply(addOperation, 1, 1, { ...author, kind: "agent" }),
    ).toMatchObject({ ok: false, error: { code: "idempotencyConflict" } });
    expect(
      await f.apply(
        { ...addOperation, body: "Root " } as ReviewOperation,
        1,
        1,
      ),
    ).toMatchObject({ ok: false, error: { code: "idempotencyConflict" } });
    expect(await f.bytes()).toEqual(before);
  });

  it("applies only new operations in a mixed replay batch and publishes one revision", async () => {
    const f = await setup();
    const original = value(await f.apply(addOperation, 0, 1));
    const threadId = original.session.threads[0]!.id;
    const events: unknown[] = [];
    f.store.subscribe((s) => events.push(s));
    const result = value(
      await f.store.applyBatch(
        {
          sessionId,
          expectedRevision: 1,
          operations: [
            { operationId: operationId(1), operation: addOperation },
            {
              operationId: operationId(2),
              operation: {
                type: "comment.reply",
                threadId,
                body: "Agent response",
              },
            },
            {
              operationId: operationId(3),
              operation: {
                type: "thread.setStatus",
                threadId,
                status: "resolved",
              },
            },
          ],
        },
        {
          authors: new Map([
            [operationId(1), author],
            [operationId(2), agent],
            [operationId(3), author],
          ]),
        },
      ),
    );
    expect(result.revision).toBe(2);
    expect(result.receipts.map((r) => r.appliedAtRevision)).toEqual([1, 2, 2]);
    expect(result.receipts[0]).toEqual(original.receipts[0]);
    expect(
      result.session.activity.map((a) => [a.kind, a.appliedAtRevision]),
    ).toEqual([
      ["thread.added", 1],
      ["comment.replied", 2],
      ["thread.resolved", 2],
    ]);
    expect(
      result.session.threads[0]?.comments.map((c) => [c.body, c.author.kind]),
    ).toEqual([
      ["Root", "user"],
      ["Agent response", "agent"],
    ]);
    expect(events).toHaveLength(1);
    const before = await f.bytes();
    const replay = value(
      await f.store.applyBatch(
        {
          sessionId,
          expectedRevision: 0,
          operations: [
            {
              operationId: operationId(3),
              operation: {
                type: "thread.setStatus",
                threadId,
                status: "resolved",
              },
            },
            {
              operationId: operationId(2),
              operation: {
                type: "comment.reply",
                threadId,
                body: "Agent response",
              },
            },
          ],
        },
        {
          authors: new Map([
            [operationId(2), agent],
            [operationId(3), author],
          ]),
        },
      ),
    );
    expect(replay.receipts.map((r) => r.operationId)).toEqual([
      operationId(3),
      operationId(2),
    ]);
    expect(replay.replayed).toBe(true);
    expect(await f.bytes()).toEqual(before);
    expect(events).toHaveLength(1);
  });

  it("rejects an entire staged batch when a later operation targets a missing entity", async () => {
    const f = await setup();
    const before = await f.bytes();
    const events: unknown[] = [];
    f.store.subscribe((s) => events.push(s));
    expect(
      await f.store.applyBatch(
        {
          sessionId,
          expectedRevision: 0,
          operations: [
            { operationId: operationId(1), operation: addOperation },
            {
              operationId: operationId(2),
              operation: {
                type: "comment.reply",
                threadId: "missing",
                body: "Cannot apply",
              },
            },
          ],
        },
        context([operationId(1), operationId(2)]),
      ),
    ).toMatchObject({
      ok: false,
      error: { code: "notFound", details: { sessionId, currentRevision: 0 } },
    });
    expect(await f.bytes()).toEqual(before);
    expect(value(await f.store.getSnapshot(sessionId)).revision).toBe(0);
    expect(events).toEqual([]);
  });

  it.each([
    "empty",
    "duplicate",
    "missingActor",
    "malformedReplay",
    "staleMixed",
  ] as const)(
    "rejects %s before acknowledging a replay or mutating",
    async (kind) => {
      const f = await setup();
      value(await f.apply(addOperation, 0, 1));
      const before = await f.bytes();
      const events: unknown[] = [];
      f.store.subscribe((s) => events.push(s));
      const entry = { operationId: operationId(1), operation: addOperation };
      const operations =
        kind === "empty"
          ? []
          : kind === "duplicate"
            ? [entry, entry]
            : kind === "malformedReplay"
              ? [
                  {
                    ...entry,
                    operation: {
                      ...addOperation,
                      forged: true,
                    } as unknown as ReviewOperation,
                  },
                ]
              : kind === "staleMixed"
                ? [
                    entry,
                    { operationId: operationId(2), operation: addOperation },
                  ]
                : [entry];
      const result = await f.store.applyBatch(
        { sessionId, expectedRevision: 0, operations },
        kind === "missingActor"
          ? context([])
          : context([operationId(1), operationId(2)]),
      );
      expect(result).toMatchObject({
        ok: false,
        error: {
          code: kind === "staleMixed" ? "revisionConflict" : "invalidInput",
        },
      });
      expect(await f.bytes()).toEqual(before);
      expect(value(await f.store.getSnapshot(sessionId)).revision).toBe(1);
      expect(events).toEqual([]);
    },
  );

  it("serializes concurrent calls so only one writer accepts the same revision", async () => {
    const f = await setup();
    f.setTime(laterTime);
    const results = await Promise.all([
      f.apply(addOperation, 0, 1),
      f.apply({ ...addOperation, body: "Second" } as ReviewOperation, 0, 2),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({
      ok: false,
      error: { code: "revisionConflict", details: { currentRevision: 1 } },
    });
    const retry = value(
      await f.apply(
        { ...addOperation, body: "Second" } as ReviewOperation,
        1,
        2,
      ),
    );
    expect(retry.session.threads.map((t) => t.comments[0]?.body)).toEqual([
      "Root",
      "Second",
    ]);
    expect(retry.session.updatedAt).toBe(laterTime);
  });
});
