import { describe, expect, expectTypeOf, it } from "vitest";
import {
  parseReviewDocument,
  parseReviewSession,
} from "../../src/store/schema";
import {
  parseReviewOperation,
  validAnchor,
} from "../../src/shared/reviewValidation";
import type {
  ReviewMutationContext,
  ReviewStore,
} from "../../src/store/ReviewStore";
import type {
  ActivityEntry,
  BridgeSubmission,
  ReviewAuthor,
  ReviewSession,
} from "../../src/shared/review";
import type {
  GitReadOptions,
  GitService,
  SourceLine,
  SnapshotId,
  FileId,
  LineRange,
} from "../../src/shared/git";
import type { DiffSide } from "../../src/shared/diff";
import type { Result, ReviewErrorCode } from "../../src/shared/result";

const time = "2026-11-29T00:00:00.000Z";
const author = { id: "user", displayName: "Reviewer", kind: "user" } as const;
const threadRef = { kind: "thread", id: "t1" } as const;
const rootRef = { kind: "comment", id: "c1", threadId: "t1" } as const;
const replyRef = { kind: "comment", id: "c2", threadId: "t1" } as const;
const thread = {
  id: "t1",
  anchor: { kind: "review" },
  severity: "minor",
  tags: [],
  status: "open",
  comments: [
    { id: "c1", author, body: "Root", createdAt: time },
    { id: "c2", author, body: "Reply", createdAt: time },
  ],
  createdAt: time,
  updatedAt: time,
} as const;
const session = {
  schemaVersion: 2,
  id: "s1",
  revision: 1,
  repositoryId: "repo",
  title: "Review",
  scope: { kind: "working" },
  description: {
    repositoryId: "repo",
    localMarkdown: "",
    syncState: "unpaired",
  },
  threads: [thread],
  activity: [],
  createdAt: time,
  updatedAt: time,
} as const;
const event = (kind: string, entityRefs: readonly unknown[], extras = {}) => ({
  id: "a1",
  operationId: "o1",
  operationHash: "a".repeat(64),
  appliedAtRevision: 1,
  actor: author,
  createdAt: time,
  kind,
  entityRefs,
  ...extras,
});
const parseEvents = (
  activity: readonly unknown[],
  threads: readonly unknown[] = [thread],
) => parseReviewSession({ ...session, threads, activity });
const proposal = (extras = {}) => ({
  operationId: "00000000-0000-4000-8000-000000000001",
  sessionId: "s1",
  baseRevision: 1,
  clientId: "tool.v1_2-3",
  operation: { type: "comment.reply", threadId: "t1", body: "Proposal" },
  ...extras,
});
const document = (submissions: readonly unknown[] = []) => ({
  ...session,
  submissions,
});

describe("strict active review documents", () => {
  it("requires submissions while session snapshots reject the extension", () => {
    expect(parseReviewSession(document()).ok).toBe(false);
    expect(parseReviewDocument(session).ok).toBe(false);
    expect(parseReviewDocument(document())).toEqual({
      ok: true,
      value: document(),
    });
    expect(parseReviewDocument(null).ok).toBe(false);
  });
  it("retains upgrade guidance for a future document with future fields", () => {
    expect(
      parseReviewDocument({
        ...document(),
        schemaVersion: 3,
        futureField: true,
      }),
    ).toMatchObject({ ok: false, error: { code: "unsupportedSchema" } });
  });
  it("accepts both exact proposal operations and Unicode display labels", () => {
    expect(
      parseReviewDocument(
        document([
          proposal({ displayName: "😀".repeat(80) }),
          proposal({
            operationId: "00000000-0000-4000-8000-000000000002",
            operation: {
              type: "thread.setStatus",
              threadId: "t1",
              status: "resolved",
            },
          }),
        ]),
      ).ok,
    ).toBe(true);
  });
  it("projects only session own fields through the strict session parser", () => {
    const result = parseReviewDocument(document([proposal()]));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { submissions, ...snapshot } = result.value;
    expect(submissions).toHaveLength(1);
    expect(Object.keys(snapshot).sort()).toEqual(Object.keys(session).sort());
    expect(parseReviewSession(snapshot).ok).toBe(true);
    expect(parseReviewDocument({ ...document(), inverse: [] }).ok).toBe(false);
    expect(parseReviewDocument(Object.create(document())).ok).toBe(false);
  });
  it("accepts 100 unique proposals and rejects the 101st", () => {
    const submissions = Array.from({ length: 100 }, (_, i) =>
      proposal({
        operationId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      }),
    );
    expect(parseReviewDocument(document(submissions)).ok).toBe(true);
    expect(parseReviewDocument(document([...submissions, proposal()])).ok).toBe(
      false,
    );
  });
  it.each([
    { operationId: "opaque" },
    { sessionId: "other" },
    { baseRevision: -1 },
    { baseRevision: 0.5 },
    { baseRevision: Number.MAX_SAFE_INTEGER + 1 },
    { clientId: "" },
    { clientId: "a".repeat(65) },
    { clientId: "../tool" },
    { clientId: ["tool"] },
    { displayName: "" },
    { displayName: "😀".repeat(81) },
    { displayName: 3 },
    { author },
    { operation: { type: "comment.reply", threadId: "t1", body: "x", author } },
    {
      operation: {
        type: "thread.setStatus",
        threadId: "t1",
        status: ["resolved"],
      },
    },
    {
      operation: {
        type: "comment.edit",
        threadId: "t1",
        commentId: "c1",
        body: "x",
      },
    },
    { operation: { type: "comment.reply", threadId: "t1", body: " " } },
  ])("rejects malformed or authority-bearing proposal %j", (extras) => {
    expect(parseReviewDocument(document([proposal(extras)])).ok).toBe(false);
  });
  it("rejects duplicate IDs and mixed proposal base revisions", () => {
    expect(parseReviewDocument(document([proposal(), proposal()])).ok).toBe(
      false,
    );
    expect(
      parseReviewDocument(
        document([
          proposal(),
          proposal({
            operationId: "00000000-0000-4000-8000-000000000002",
            baseRevision: 2,
          }),
        ]),
      ).ok,
    ).toBe(false);
    expect(parseReviewDocument({ ...document(), submissions: {} }).ok).toBe(
      false,
    );
  });
  it("enforces the serialized whole-document cap including proposals and escaping", () => {
    const large = {
      ...thread,
      comments: [{ ...thread.comments[0], body: "\u0000".repeat(64 * 1024) }],
    };
    const value = {
      ...document([proposal()]),
      threads: Array.from({ length: 43 }, (_, i) => ({
        ...large,
        id: `t${i}`,
        comments: [{ ...large.comments[0], id: `c${i}` }],
      })),
    };
    expect(parseReviewDocument(value)).toMatchObject({
      ok: false,
      error: { code: "sizeLimit" },
    });
  });
  it("does not invoke non-JSON accessors or accept non-JSON proposals", () => {
    let invoked = false;
    const value = Object.defineProperty(document(), "submissions", {
      enumerable: true,
      get: () => {
        invoked = true;
        throw new Error("untrusted");
      },
    });
    expect(parseReviewDocument(value).ok).toBe(false);
    expect(invoked).toBe(false);
    expect(parseReviewDocument(document([undefined])).ok).toBe(false);
  });
});

describe("typed semantic activity and historical identities", () => {
  it.each([
    ["thread.added", [threadRef, rootRef]],
    ["thread.updated", [threadRef]],
    ["thread.resolved", [threadRef]],
    ["thread.reopened", [threadRef]],
    ["comment.replied", [replyRef]],
    ["comment.edited", [rootRef]],
    ["comment.deleted", [replyRef]],
    ["thread.deleted", [threadRef, rootRef, replyRef]],
  ])("accepts the exact %s variant", (kind, refs) => {
    expect(
      parseEvents([event(kind as string, refs as readonly unknown[])]).ok,
    ).toBe(true);
  });
  it.each(["", "comment.reply", "unknown", ["thread.updated"], 4])(
    "rejects invalid kind %j",
    (kind) => {
      expect(
        parseEvents([{ ...event("thread.updated", [threadRef]), kind }]).ok,
      ).toBe(false);
    },
  );
  it.each([
    { entityRefs: [] },
    { entityRefs: [threadRef, threadRef] },
    { entityRefs: [rootRef] },
    { entityRefs: [{ kind: "thread", id: "ghost" }] },
    { entityRefs: [{ ...threadRef, extra: true }] },
    { entityIds: ["t1"] },
    { operationHash: "hash" },
    { operationHash: "A".repeat(64) },
    { appliedAtRevision: -1 },
    { appliedAtRevision: 2 },
    { actor: { kind: "system", id: "selfreview:migration" } },
    { targetOperationId: "o2" },
    { legacyStatus: "wontfix" },
  ])("rejects malformed event or ghost reference %j", (extras) => {
    expect(parseEvents([event("thread.updated", [threadRef], extras)]).ok).toBe(
      false,
    );
  });
  it("requires a root target for adds, an ordered thread inventory for deletion, and comment parents", () => {
    expect(parseEvents([event("thread.added", [threadRef, replyRef])]).ok).toBe(
      false,
    );
    expect(parseEvents([event("thread.deleted", [threadRef])]).ok).toBe(false);
    expect(
      parseEvents([event("thread.deleted", [threadRef, rootRef, rootRef])]).ok,
    ).toBe(false);
    expect(
      parseEvents([
        event("thread.deleted", [threadRef, { ...rootRef, threadId: "other" }]),
      ]).ok,
    ).toBe(false);
    expect(
      parseEvents([
        event("comment.edited", [{ ...rootRef, threadId: "other" }]),
      ]).ok,
    ).toBe(false);
    expect(
      parseEvents([
        event("comment.edited", [
          { kind: "comment", id: "ghost", threadId: "t1" },
        ]),
      ]).ok,
    ).toBe(false);
    expect(parseEvents([event("comment.replied", [rootRef])]).ok).toBe(false);
  });
  it("resolves prior events after deletion and restoration without conflating cross-kind IDs", () => {
    const added = event("thread.added", [threadRef, rootRef]);
    const deleted = event("thread.deleted", [threadRef, rootRef, replyRef], {
      id: "a2",
      operationId: "o2",
    });
    expect(parseEvents([added, deleted], []).ok).toBe(true);
    expect(
      parseEvents([
        added,
        deleted,
        event("review.undone", [threadRef, rootRef, replyRef], {
          id: "a3",
          operationId: "o3",
          targetOperationId: "o2",
          effect: "restore",
        }),
      ]).ok,
    ).toBe(true);
    expect(
      parseEvents(
        [event("thread.added", [threadRef, { ...rootRef, id: "t1" }])],
        [{ ...thread, comments: [{ ...thread.comments[0], id: "t1" }] }],
      ).ok,
    ).toBe(true);
  });
  it("uses removal inventories for undo add/reply but does not invent the parent of a removed reply", () => {
    const replied = event("comment.replied", [replyRef]);
    const undo = event("review.undone", [replyRef], {
      id: "a2",
      operationId: "o2",
      targetOperationId: "o1",
      effect: "remove",
    });
    expect(
      parseEvents(
        [replied, undo],
        [{ ...thread, comments: [thread.comments[0]] }],
      ).ok,
    ).toBe(true);
    expect(parseEvents([replied, undo], []).ok).toBe(false);
    expect(
      parseEvents(
        [
          event("thread.added", [threadRef, rootRef]),
          event("review.undone", [threadRef, rootRef], {
            id: "a2",
            operationId: "o2",
            targetOperationId: "o1",
            effect: "remove",
          }),
        ],
        [],
      ).ok,
    ).toBe(true);
  });
  it.each([
    ["thread.added", [threadRef, rootRef], "remove"],
    ["comment.replied", [replyRef], "remove"],
    ["comment.deleted", [replyRef], "restore"],
    ["thread.deleted", [threadRef, rootRef, replyRef], "restore"],
    ["thread.updated", [threadRef], "update"],
    ["thread.resolved", [threadRef], "update"],
    ["thread.reopened", [threadRef], "update"],
    ["comment.edited", [rootRef], "update"],
  ])("pins undo effect and refs for %s", (kind, refs, effect) => {
    const original = event(kind as string, refs as readonly unknown[]);
    const undo = event("review.undone", refs as readonly unknown[], {
      id: "a2",
      operationId: "o2",
      targetOperationId: "o1",
      effect,
    });
    expect(parseEvents([original, undo]).ok).toBe(true);
    expect(parseEvents([original, { ...undo, effect: "wrong" }]).ok).toBe(
      false,
    );
    expect(
      parseEvents([original, { ...undo, entityRefs: [threadRef, replyRef] }])
        .ok,
    ).toBe(false);
  });
  it("rejects self/future/undo-of-undo and migration undo targets", () => {
    const added = event("thread.added", [threadRef, rootRef]);
    const undo = event("review.undone", [threadRef, rootRef], {
      id: "a2",
      operationId: "o2",
      targetOperationId: "o1",
      effect: "remove",
    });
    expect(parseEvents([undo, added]).ok).toBe(false);
    expect(parseEvents([{ ...undo, targetOperationId: "o2" }]).ok).toBe(false);
    expect(
      parseEvents([
        added,
        undo,
        { ...undo, id: "a3", operationId: "o3", targetOperationId: "o2" },
      ]).ok,
    ).toBe(false);
    expect(
      parseEvents([
        event("legacy.statusPreserved", [threadRef], {
          actor: { kind: "system", id: "selfreview:migration" },
          legacyStatus: "wontfix",
        }),
        { ...undo, entityRefs: [threadRef], effect: "update" },
      ]).ok,
    ).toBe(false);
  });
  it("limits the system actor to exact revision-one migration markers", () => {
    const marker = event("legacy.statusPreserved", [threadRef], {
      actor: { kind: "system", id: "selfreview:migration" },
      legacyStatus: "wontfix",
    });
    expect(parseEvents([marker]).ok).toBe(true);
    for (const extras of [
      { actor: author },
      { actor: { kind: "system", id: "other" } },
      { actor: { ...marker.actor, displayName: "Migration" } },
      { legacyStatus: "open" },
      { appliedAtRevision: 0 },
    ]) {
      expect(parseEvents([{ ...marker, ...extras }]).ok).toBe(false);
    }
  });
  it("rejects inconsistent historical comment parentage and duplicate event identities", () => {
    const removed = event("comment.deleted", [replyRef]);
    const other = {
      ...thread,
      id: "t2",
      comments: [{ ...thread.comments[0], id: "c3" }],
    };
    expect(
      parseEvents(
        [
          removed,
          event("comment.deleted", [{ ...replyRef, threadId: "t2" }], {
            id: "a2",
            operationId: "o2",
          }),
        ],
        [thread, other],
      ).ok,
    ).toBe(false);
    expect(parseEvents([removed, removed]).ok).toBe(false);
  });
  it("rejects contradictory recorded order even when the thread is currently deleted", () => {
    const lastRef = { kind: "comment", id: "c3", threadId: "t1" } as const;
    const removed = event("thread.deleted", [
      threadRef,
      rootRef,
      replyRef,
      lastRef,
    ]);
    const restored = event(
      "review.undone",
      [threadRef, rootRef, replyRef, lastRef],
      {
        id: "a2",
        operationId: "o2",
        targetOperationId: "o1",
        effect: "restore",
      },
    );
    const deletedAgain = event(
      "thread.deleted",
      [threadRef, rootRef, lastRef, replyRef],
      { id: "a3", operationId: "o3" },
    );
    expect(parseEvents([removed, restored, deletedAgain], []).ok).toBe(false);
    expect(
      parseEvents(
        [
          removed,
          restored,
          { ...deletedAgain, entityRefs: removed.entityRefs },
        ],
        [],
      ).ok,
    ).toBe(true);
  });
  it("rejects new creations that reuse earlier same-kind historical identities", () => {
    expect(
      parseEvents([
        event("comment.deleted", [replyRef]),
        event("comment.replied", [replyRef], { id: "a2", operationId: "o2" }),
      ]).ok,
    ).toBe(false);
    expect(
      parseEvents(
        [
          event("thread.deleted", [threadRef, rootRef]),
          event("thread.added", [threadRef, rootRef], {
            id: "a2",
            operationId: "o2",
          }),
        ],
        [],
      ).ok,
    ).toBe(false);
  });
});

describe("migration-only range provenance", () => {
  const anchor = {
    kind: "range",
    path: "src/a.ts",
    side: "new",
    startLine: 1,
    endLine: 1,
    contextHash: "",
    mapping: "unmapped",
  };
  it.each([undefined, "", "é".repeat(128)])(
    "accepts preserved provenance %j consistently",
    (legacyCommitHash) => {
      const value =
        legacyCommitHash === undefined
          ? anchor
          : { ...anchor, legacyCommitHash };
      expect(validAnchor(value)).toBe(true);
      expect(
        parseReviewSession({
          ...session,
          threads: [{ ...thread, anchor: value }],
        }).ok,
      ).toBe(true);
    },
  );
  it.each(["é".repeat(128) + "a", null, 42, ["hash"]])(
    "rejects invalid provenance consistently",
    (legacyCommitHash) => {
      const value = { ...anchor, legacyCommitHash };
      expect(validAnchor(value)).toBe(false);
      expect(
        parseReviewSession({
          ...session,
          threads: [{ ...thread, anchor: value }],
        }).ok,
      ).toBe(false);
    },
  );
  it.each(["author", "id", "createdAt", "activity", "context"])(
    "rejects caller-owned %s on operations",
    (key) => {
      expect(
        parseReviewOperation({
          type: "comment.reply",
          threadId: "t1",
          body: "Reply",
          [key]: author,
        }).ok,
      ).toBe(false);
    },
  );
});

it("preserves public Result and requires the new host-only signatures at compile time", () => {
  expectTypeOf<ReviewMutationContext["authors"]>().toEqualTypeOf<
    ReadonlyMap<string, ReviewAuthor>
  >();
  expectTypeOf<
    Parameters<ReviewStore["apply"]>[1]
  >().toEqualTypeOf<ReviewMutationContext>();
  expectTypeOf<
    Parameters<ReviewStore["applyBatch"]>[1]
  >().toEqualTypeOf<ReviewMutationContext>();
  expectTypeOf<Parameters<GitService["getContext"]>>().toEqualTypeOf<
    [SnapshotId, FileId, DiffSide, LineRange, GitReadOptions?]
  >();
  expectTypeOf<ReturnType<GitService["getContext"]>>().toEqualTypeOf<
    Promise<Result<readonly SourceLine[]>>
  >();
  expectTypeOf<
    Parameters<GitService["discoverRepositories"]>[1]
  >().toEqualTypeOf<GitReadOptions | undefined>();
  expectTypeOf<Parameters<GitService["resolveScope"]>[2]>().toEqualTypeOf<
    GitReadOptions | undefined
  >();
  expectTypeOf<Parameters<GitService["getFileContent"]>[3]>().toEqualTypeOf<
    GitReadOptions | undefined
  >();
  expectTypeOf<Parameters<GitService["getFilePatch"]>[2]>().toEqualTypeOf<
    GitReadOptions | undefined
  >();
  expectTypeOf<
    Extract<ReviewErrorCode, "undoConflict" | "undoUnavailable">
  >().toEqualTypeOf<"undoConflict" | "undoUnavailable">();
  expectTypeOf<BridgeSubmission["operation"]["type"]>().toEqualTypeOf<
    "comment.reply" | "thread.setStatus"
  >();
  expectTypeOf<ReviewSession["schemaVersion"]>().toEqualTypeOf<2>();
  expectTypeOf<
    Extract<ActivityEntry, { kind: "thread.added" }>["actor"]
  >().toEqualTypeOf<ReviewAuthor>();
});
