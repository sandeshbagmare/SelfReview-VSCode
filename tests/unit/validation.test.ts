import { describe, expect, it } from "vitest";
import { parseRequestEnvelope } from "../../src/shared/protocol";
import { parseReviewSession } from "../../src/store/schema";

const timestamp = "2026-11-29T00:00:00.000Z";
const comment = {
  id: "c1",
  body: "Check this case",
  author: { id: "u1", displayName: "Reviewer", kind: "user" },
  createdAt: timestamp,
};
const thread = {
  id: "t1",
  anchor: { kind: "file", path: "src/example.ts" },
  severity: "minor",
  tags: [],
  status: "open",
  comments: [comment],
  createdAt: timestamp,
  updatedAt: timestamp,
};
const session = {
  schemaVersion: 2,
  id: "s1",
  repositoryId: "repo1",
  revision: 0,
  title: "Review",
  description: {
    repositoryId: "repo1",
    localMarkdown: "",
    syncState: "unpaired",
  },
  scope: { kind: "working" },
  threads: [thread],
  activity: [],
  createdAt: timestamp,
  updatedAt: timestamp,
};
const request = (type: string, payload: unknown) => ({
  protocolVersion: 1,
  requestId: "r1",
  type,
  payload,
});

describe("review validation trust boundary", () => {
  it("accepts the canonical remote description contract", () => {
    expect(parseReviewSession(session)).toMatchObject({ ok: true });
  });
  it.each([
    "C:secret",
    "src\\example.ts",
    "src/../secret",
    "/secret",
    "//server/file",
  ])("rejects nonportable path %s", (path) => {
    expect(
      parseReviewSession({
        ...session,
        threads: [{ ...thread, anchor: { kind: "file", path } }],
      }).ok,
    ).toBe(false);
  });
  it("rejects nonexistent calendar dates", () => {
    expect(
      parseReviewSession({ ...session, createdAt: "2026-02-30T00:00:00.000Z" })
        .ok,
    ).toBe(false);
  });
  it("returns an actionable size error without truncating multibyte content", () => {
    expect(
      parseReviewSession({
        ...session,
        threads: [
          { ...thread, comments: [{ ...comment, body: "😀".repeat(16385) }] },
        ],
      }),
    ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
  });
  it("rejects duplicate comment IDs across different threads", () => {
    expect(
      parseReviewSession({
        ...session,
        threads: [thread, { ...thread, id: "t2" }],
      }).ok,
    ).toBe(false);
  });
  it("rejects activity receipts from an uncommitted revision", () => {
    const activity = {
      id: "a1",
      operationId: "o1",
      operationHash: "hash1",
      appliedAtRevision: 1,
      kind: "comment.reply",
      actor: comment.author,
      createdAt: timestamp,
    };
    expect(parseReviewSession({ ...session, activity: [activity] }).ok).toBe(
      false,
    );
  });
});

describe("request validation trust boundary", () => {
  it("rejects malformed operations before reaching a handler", () => {
    const envelope = request("review.apply", {
      operationId: "o1",
      sessionId: "s1",
      expectedRevision: 0,
      operation: {
        type: "comment.reply",
        threadId: "t1",
        body: 123,
        executable: "bad",
      },
    });
    expect(parseRequestEnvelope(envelope).ok).toBe(false);
  });
  it("accepts a fully validated comment creation operation", () => {
    expect(
      parseRequestEnvelope(
        request("review.apply", {
          operationId: "o1",
          sessionId: "s1",
          expectedRevision: 0,
          operation: {
            type: "thread.add",
            anchor: { kind: "review" },
            severity: "major",
            tags: ["bug"],
            body: "Check null input",
          },
        }),
      ).ok,
    ).toBe(true);
  });
  it.each(["", "  \n  "])("rejects empty submitted comment bodies", (body) => {
    expect(
      parseRequestEnvelope(
        request("review.apply", {
          operationId: "o1",
          sessionId: "s1",
          expectedRevision: 0,
          operation: { type: "comment.reply", threadId: "t1", body },
        }),
      ).ok,
    ).toBe(false);
  });
  it("rejects nested unknown patch selection fields", () => {
    expect(
      parseRequestEnvelope(
        request("git.planPatch", {
          snapshotId: "s1",
          operation: "stage",
          selection: {
            fileId: "f1",
            hunkId: "h1",
            firstChange: 0,
            lastChange: 1,
            path: "../secret",
          },
        }),
      ).ok,
    ).toBe(false);
  });
  it.each([
    "https://user:secret@example.test",
    "https://example.test/path",
    "http://example.test",
  ])(
    "rejects credential-bearing or non-origin provider locations %s",
    (origin) => {
      expect(
        parseRequestEnvelope(
          request("description.pull", {
            locator: {
              repository: {
                provider: "github",
                origin,
                namespace: ["owner"],
                name: "repo",
              },
              number: 1,
            },
          }),
        ).ok,
      ).toBe(false);
    },
  );
  it("rejects NUL in a request identity", () => {
    expect(
      parseRequestEnvelope({
        ...request("bootstrap", {}),
        requestId: "bad\0id",
      }).ok,
    ).toBe(false);
  });
});
