import { describe, expect, it } from "vitest";
import {
  parseReviewDocument,
  parseReviewSession,
} from "../../src/store/schema";
import { parseReviewOperation } from "../../src/shared/reviewValidation";

const time = "2026-11-30T00:00:00.000Z";
const author = { id: "reviewer", displayName: "Reviewer", kind: "agent" };
const threadRef = { kind: "thread", id: "thread:one" };
const rootRef = { kind: "comment", id: "root", threadId: "thread:one" };
const replyRef = { kind: "comment", id: "reply", threadId: "thread:one" };
const comment = (id: string, body = "Preserve this text") => ({
  id,
  author: { ...author },
  body,
  createdAt: time,
});
const thread = () => ({
  id: "thread:one",
  anchor: { kind: "review" },
  severity: "minor",
  tags: [],
  status: "open",
  comments: [comment("root"), comment("reply")],
  createdAt: time,
  updatedAt: time,
});
const event = (
  number: number,
  kind: string,
  entityRefs: readonly unknown[],
  extra: Record<string, unknown> = {},
) => ({
  id: `activity-${number}`,
  operationId: `operation-${number}`,
  operationHash: "e".repeat(64),
  appliedAtRevision: 1,
  actor: { ...author },
  createdAt: time,
  kind,
  entityRefs,
  ...extra,
});
const session = (
  activity: readonly unknown[] = [],
  threads: readonly unknown[] = [thread()],
) => ({
  schemaVersion: 2,
  id: "session:one",
  revision: 1,
  repositoryId: "repository:one",
  title: "Independent contract cases",
  scope: { kind: "working" },
  description: {
    repositoryId: "repository:one",
    localMarkdown: "",
    syncState: "unpaired",
  },
  threads,
  activity,
  createdAt: time,
  updatedAt: time,
});
const proposal = (number = 1, extra: Record<string, unknown> = {}) => ({
  operationId: `00000000-0000-4000-8000-${number.toString(16).padStart(12, "0")}`,
  sessionId: "session:one",
  baseRevision: 1,
  clientId: "client-1.v2_3",
  operation: {
    type: "comment.reply",
    threadId: "thread:one",
    body: "Proposed reply",
  },
  ...extra,
});
const document = (submissions: readonly unknown[] = []) => ({
  ...session(),
  submissions,
});
const parseEvents = (activity: readonly unknown[]) =>
  parseReviewSession(session(activity));

describe("independent document boundary cases", () => {
  it("keeps the required disk extension separate from strict sessions", () => {
    expect(parseReviewSession(session()).ok).toBe(true);
    expect(parseReviewDocument(document()).ok).toBe(true);
    expect(parseReviewDocument(session()).ok).toBe(false);
    expect(parseReviewSession(document()).ok).toBe(false);
    for (const extra of [{ privateState: [] }, { inverse: {} }]) {
      expect(parseReviewDocument({ ...document(), ...extra }).ok).toBe(false);
    }
    expect(
      parseReviewDocument({
        ...document(),
        scope: { kind: "working", executable: "forbidden" },
      }).ok,
    ).toBe(false);
  });

  it.each([0, Number.MAX_SAFE_INTEGER])(
    "accepts a uniform safe proposal base revision %s independently of snapshot revision",
    (baseRevision) => {
      expect(
        parseReviewDocument(
          document([
            proposal(1, { baseRevision, clientId: "x".repeat(64) }),
            proposal(2, {
              baseRevision,
              displayName: "\u{1f642}".repeat(80),
              operation: {
                type: "thread.setStatus",
                threadId: "thread:one",
                status: "open",
              },
            }),
          ]),
        ).ok,
      ).toBe(true);
    },
  );

  it.each([
    { baseRevision: "1" },
    { baseRevision: null },
    { baseRevision: true },
    { baseRevision: [1] },
    { sessionId: ["session:one"] },
    { operationId: "00000000-0000-4000-7000-000000000001" },
    { clientId: "client name" },
    { clientId: "\u00e9" },
    { displayName: "\u{1f642}".repeat(81) },
  ])("rejects nonliteral proposal metadata %j", (extra) => {
    expect(parseReviewDocument(document([proposal(1, extra)])).ok).toBe(false);
  });

  it("rejects a unique 101st proposal rather than relying on duplicate detection", () => {
    const proposals = Array.from({ length: 101 }, (_, i) => proposal(i + 1));
    expect(parseReviewDocument(document(proposals.slice(0, 100))).ok).toBe(
      true,
    );
    const result = parseReviewDocument(document(proposals));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("sizeLimit");
  });

  it.each(["id", "actor", "createdAt", "expectedRevision", "context"])(
    "rejects nested caller authority %s in an otherwise permitted reply",
    (key) => {
      expect(
        parseReviewDocument(
          document([
            proposal(1, {
              operation: { ...proposal().operation, [key]: "forbidden" },
            }),
          ]),
        ).ok,
      ).toBe(false);
    },
  );

  it.each([
    { type: ["comment.reply"], threadId: "thread:one", body: "Reply" },
    { type: "comment.reply", threadId: "thread:one", body: null },
    {
      type: "thread.setStatus",
      threadId: "thread:one",
      status: { open: true },
    },
    { type: "thread.setStatus", threadId: "thread:one", status: "wontfix" },
    { type: "review.undo", targetOperationId: "operation-1" },
  ])("rejects malformed or unapproved bridge operation %j", (operation) => {
    expect(parseReviewDocument(document([proposal(1, { operation })])).ok).toBe(
      false,
    );
  });

  it("counts history and proposals at the exact serialized 16 MiB document boundary", () => {
    const limit = 16 * 1024 * 1024;
    const proposedReply = proposal();
    const filler = comment("filler", "");
    const comments = [
      ...Array.from({ length: 42 }, (_, i) =>
        comment(i === 0 ? "root" : `large-${i}`, "\u0000".repeat(64 * 1024)),
      ),
      filler,
    ];
    const value = {
      ...session(
        [event(1, "comment.edited", [rootRef])],
        [{ ...thread(), comments }],
      ),
      submissions: [proposedReply],
    };
    const remaining = limit - Buffer.byteLength(JSON.stringify(value), "utf8");
    expect(remaining).toBeGreaterThan(0);
    filler.body =
      "\u0000".repeat(Math.floor(remaining / 6)) + "x".repeat(remaining % 6);
    expect(Buffer.byteLength(filler.body, "utf8")).toBeLessThanOrEqual(
      64 * 1024,
    );
    expect(Buffer.byteLength(JSON.stringify(value), "utf8")).toBe(limit);
    expect(parseReviewDocument(value).ok).toBe(true);
    proposedReply.operation.body += "x";
    expect(Buffer.byteLength(JSON.stringify(value), "utf8")).toBe(limit + 1);
    const result = parseReviewDocument(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("sizeLimit");
  });
});

describe("independent typed activity cases", () => {
  it("rejects activity receipts that move backward in array order", () => {
    const laterReceipt = event(1, "thread.updated", [threadRef], {
      appliedAtRevision: 2,
    });
    const earlierReceipt = event(2, "thread.resolved", [threadRef], {
      appliedAtRevision: 1,
    });
    // One atomic batch can contain multiple operations at the same next revision.
    expect(
      parseEvents([
        event(1, "thread.updated", [threadRef]),
        event(2, "thread.resolved", [threadRef]),
      ]).ok,
    ).toBe(true);
    expect(
      parseReviewSession({
        ...session([laterReceipt, earlierReceipt]),
        revision: 2,
      }),
    ).toMatchObject({ ok: false });
  });

  it("rejects a normal operation event at the uncommitted revision zero", () => {
    expect(
      parseEvents([
        event(1, "thread.updated", [threadRef], { appliedAtRevision: 0 }),
      ]).ok,
    ).toBe(false);
  });

  it("accepts agent events and preserves deleted then restored cross-kind equal identities", () => {
    const shared = "legacy:shared";
    const refs = [
      { kind: "thread", id: shared },
      { kind: "comment", id: shared, threadId: shared },
      { kind: "comment", id: "legacy:reply", threadId: shared },
    ];
    const activity = [
      event(1, "thread.added", refs.slice(0, 2)),
      event(2, "thread.deleted", refs),
      event(3, "review.undone", refs, {
        targetOperationId: "operation-2",
        effect: "restore",
      }),
      event(4, "comment.edited", [refs[1]]),
    ];
    expect(
      parseReviewSession(
        session(activity, [
          {
            ...thread(),
            id: shared,
            comments: [comment(shared), comment("legacy:reply")],
          },
        ]),
      ).ok,
    ).toBe(true);
    expect(parseReviewSession(session(activity.slice(0, 2), [])).ok).toBe(true);
  });

  it.each([
    ["comment.edited", [threadRef]],
    ["comment.edited", [rootRef, replyRef]],
    ["comment.deleted", [rootRef]],
    ["thread.deleted", [rootRef, threadRef]],
    ["thread.deleted", [threadRef, rootRef, replyRef, replyRef]],
    ["thread.updated", [{ ...threadRef, kind: ["thread"] }]],
    ["comment.edited", [{ ...rootRef, threadId: ["thread:one"] }]],
    ["comment.edited", [{ ...rootRef, id: "unknown" }]],
    ["comment.edited", [{ ...rootRef, threadId: "unknown" }]],
  ] as const)("rejects invalid %s references", (kind, refs) => {
    expect(parseEvents([event(1, kind, refs)]).ok).toBe(false);
  });

  it("rejects reordering a known deletion inventory and its undo inventory", () => {
    const last = { ...replyRef, id: "last" };
    const refs = [threadRef, rootRef, replyRef, last];
    const deleted = event(1, "thread.deleted", refs);
    const undo = event(2, "review.undone", refs, {
      targetOperationId: "operation-1",
      effect: "restore",
    });
    const threads = [
      {
        ...thread(),
        comments: [comment("root"), comment("reply"), comment("last")],
      },
    ];
    expect(parseReviewSession(session([deleted, undo], threads)).ok).toBe(true);
    expect(
      parseReviewSession(
        session(
          [{ ...deleted, entityRefs: [threadRef, rootRef, last, replyRef] }],
          threads,
        ),
      ).ok,
    ).toBe(false);
    for (const entityRefs of [
      [threadRef, rootRef, last, replyRef],
      [threadRef, rootRef, replyRef],
      [rootRef, replyRef, last],
    ]) {
      expect(
        parseReviewSession(session([deleted, { ...undo, entityRefs }], threads))
          .ok,
      ).toBe(false);
    }
  });

  it.each([
    ["thread.added", [threadRef, rootRef], "restore"],
    ["comment.replied", [replyRef], "update"],
    ["comment.deleted", [replyRef], "remove"],
    ["thread.deleted", [threadRef, rootRef, replyRef], "update"],
    ["thread.updated", [threadRef], "remove"],
    ["thread.resolved", [threadRef], "restore"],
    ["thread.reopened", [threadRef], "remove"],
    ["comment.edited", [rootRef], "restore"],
  ] as const)(
    "rejects a valid but wrong undo effect for %s",
    (kind, refs, effect) => {
      expect(
        parseEvents([
          event(1, kind, refs),
          event(2, "review.undone", refs, {
            targetOperationId: "operation-1",
            effect,
          }),
        ]).ok,
      ).toBe(false);
    },
  );

  it("uses earlier operation identity and array order even in a shared revision", () => {
    const edited = event(1, "comment.edited", [rootRef]);
    const undo = event(2, "review.undone", [rootRef], {
      targetOperationId: "operation-1",
      effect: "update",
    });
    expect(parseEvents([edited, undo]).ok).toBe(true);
    expect(parseEvents([undo, edited]).ok).toBe(false);
    for (const targetOperationId of ["activity-1", "operation-2", "absent"]) {
      expect(parseEvents([edited, { ...undo, targetOperationId }]).ok).toBe(
        false,
      );
    }
    expect(
      parseEvents([
        edited,
        undo,
        event(3, "review.undone", [rootRef], {
          targetOperationId: "operation-2",
          effect: "update",
        }),
      ]).ok,
    ).toBe(false);
  });
});

describe("independent legacy anchor byte boundaries", () => {
  const anchor = {
    kind: "range",
    path: "src/example.ts",
    side: "old",
    startLine: 2,
    endLine: 3,
    contextHash: "",
    mapping: "unmapped",
  };
  const operation = (value: unknown) => ({
    type: "thread.add",
    anchor: value,
    severity: "minor",
    tags: [],
    body: "Preserve the historical anchor",
  });

  it.each([
    {},
    { legacyCommitHash: "" },
    { legacyCommitHash: "\u{1f642}".repeat(64) },
  ])(
    "preserves accepted opaque provenance without deriving a current Git identity",
    (extra) => {
      const value = { ...anchor, ...extra };
      expect(parseReviewOperation(operation(value)).ok).toBe(true);
      const result = parseReviewSession(
        session([], [{ ...thread(), anchor: value }]),
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.value.threads[0]?.anchor).toEqual(value);
    },
  );

  it.each(["\u{1f642}".repeat(64) + "a", {}, [], false, null, 256])(
    "rejects invalid provenance consistently through operation and storage boundaries",
    (legacyCommitHash) => {
      const value = { ...anchor, legacyCommitHash };
      expect(parseReviewOperation(operation(value)).ok).toBe(false);
      expect(
        parseReviewSession(session([], [{ ...thread(), anchor: value }])).ok,
      ).toBe(false);
    },
  );
});
