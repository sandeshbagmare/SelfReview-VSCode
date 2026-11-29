import { describe, expect, it } from "vitest";
import { parseRequestEnvelope } from "../../src/shared/protocol";
import { parseReviewSession } from "../../src/store/schema";
import { parseReviewOperation } from "../../src/shared/reviewValidation";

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

const locator = (origin = "https://example.test") => ({
  repository: {
    provider: "github",
    origin,
    namespace: ["owner"],
    name: "repo",
  },
  number: 1,
});

describe("strict JSON enum types", () => {
  const cases = [
    ["diff.content", { snapshotId: "s1", fileId: "f1", side: ["old"] }],
    [
      "git.planPatch",
      {
        snapshotId: "s1",
        selection: {
          fileId: "f1",
          hunkId: "h1",
          firstChange: 0,
          lastChange: 0,
        },
        operation: ["stage"],
      },
    ],
    [
      "description.push",
      {
        locator: locator(),
        markdown: "",
        expected: { token: "r1", mode: ["conditional"] },
      },
    ],
    ["export.create", { sessionId: "s1", format: ["markdown"] }],
    ["viewer.open", { mode: ["owner"] }],
    [
      "description.pull",
      {
        locator: {
          ...locator(),
          repository: { ...locator().repository, provider: ["github"] },
        },
      },
    ],
  ] as const;
  it.each(cases)("rejects array-valued %s enums", (type, payload) => {
    expect(parseRequestEnvelope(request(type, payload))).toMatchObject({
      ok: false,
      error: { code: "invalidInput" },
    });
  });
  it.each([{ toString: null }, { toString: "owner" }])(
    "never coerces plain JSON objects to enum strings",
    (mode) => {
      expect(() =>
        parseRequestEnvelope(request("viewer.open", { mode })),
      ).not.toThrow();
      expect(parseRequestEnvelope(request("viewer.open", { mode })).ok).toBe(
        false,
      );
    },
  );
  it("rejects a non-string stored sync state", () => {
    expect(
      parseReviewSession({
        ...session,
        description: { ...session.description, syncState: ["unpaired"] },
      }).ok,
    ).toBe(false);
    expect(() =>
      parseReviewSession({
        ...session,
        description: { ...session.description, syncState: { toString: null } },
      }),
    ).not.toThrow();
  });
  it("rejects non-string operation anchor mappings without coercion", () => {
    const operation = {
      type: "thread.add",
      anchor: {
        kind: "range",
        path: "src/example.ts",
        side: "new",
        startLine: 1,
        endLine: 1,
        contextHash: "hash",
        mapping: ["current"],
      },
      severity: "minor",
      tags: [],
      body: "Review",
    };
    expect(parseReviewOperation(operation).ok).toBe(false);
    expect(() =>
      parseReviewOperation({
        ...operation,
        anchor: { ...operation.anchor, mapping: { toString: null } },
      }),
    ).not.toThrow();
  });
});

describe("bounded transport metadata", () => {
  it("rejects a 17 MiB remote origin with a sizeLimit before URL parsing", () => {
    expect(
      parseRequestEnvelope(
        request("description.pull", {
          locator: locator("https://" + "a".repeat(17 * 1024 * 1024) + ".test"),
        }),
      ),
    ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
  });
  it("accepts exactly 2048 UTF-8 bytes of origin and rejects the next byte", () => {
    const origin = "https://" + "a".repeat(2035) + ".test";
    expect(
      parseRequestEnvelope(
        request("description.pull", { locator: locator(origin) }),
      ).ok,
    ).toBe(true);
    expect(
      parseRequestEnvelope(
        request("description.pull", { locator: locator(origin + "a") }),
      ),
    ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
  });
  it("bounds namespace segment bytes as well as namespace path bytes", () => {
    const value = locator();
    expect(
      parseRequestEnvelope(
        request("description.pull", {
          locator: {
            ...value,
            repository: {
              ...value.repository,
              namespace: ["\u00e9".repeat(129)],
            },
          },
        }),
      ),
    ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
    expect(
      parseRequestEnvelope(
        request("description.pull", {
          locator: {
            ...value,
            repository: {
              ...value.repository,
              namespace: Array(17).fill("a".repeat(256)),
            },
          },
        }),
      ),
    ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
  });
  it("preserves the full 1 MiB description allowance inside bounded framing", () => {
    expect(
      parseRequestEnvelope(
        request("description.push", {
          locator: locator(),
          markdown: "x".repeat(1024 * 1024),
          expected: { token: "r1", mode: "conditional" },
        }),
      ).ok,
    ).toBe(true);
  });
  it("returns sizeLimit for oversized unknown payloads before route validation", () => {
    expect(
      parseRequestEnvelope(
        request("bootstrap", { extra: "x".repeat(1024 * 1024 + 16 * 1024) }),
      ),
    ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
  });
});

it.each(['"\\', "\u0000"])(
  "preserves a full 1 MiB description even when JSON escaping expands it",
  (character) => {
    const markdown = character.repeat((1024 * 1024) / character.length);
    expect(Buffer.byteLength(markdown, "utf8")).toBe(1024 * 1024);
    expect(
      parseRequestEnvelope(
        request("description.push", {
          locator: locator(),
          markdown,
          expected: { token: "r1", mode: "conditional" },
        }),
      ).ok,
    ).toBe(true);
  },
);
