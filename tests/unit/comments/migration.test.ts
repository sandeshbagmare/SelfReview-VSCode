import { afterEach, describe, expect, it } from "vitest";
import * as fs from "node:fs/promises";
import {
  fixture,
  initialTime,
  value,
  type Fixture,
} from "../../fixtures/comments-store";

const fixtures: Fixture[] = [];
const legacyThread = (
  id: string,
  severity: string | undefined,
  origin = "human",
  status = "open",
  commitHash = "",
) => ({
  id,
  anchor: {
    filePath: "src/日本語.ts",
    side: "old",
    lineNumber: 7,
    contextHash: "",
    commitHash,
  },
  status,
  origin,
  ...(severity ? { severity } : {}),
  createdAt: "2024-01-01T01:02:03.000Z",
  updatedAt: "2024-01-02T01:02:03.000Z",
  comments: [
    {
      id: `${id}-root`,
      author: "Same name",
      body: "  Root\r\nexact  ",
      createdAt: "2024-01-01T01:02:03.000Z",
    },
    {
      id: `${id}-reply`,
      author: "Same name",
      body: "Reply",
      createdAt: "2024-01-02T01:02:03.000Z",
    },
  ],
});
const setup = async (source: unknown) => {
  const f = await fixture(null);
  fixtures.push(f);
  await fs.mkdir(f.directory, { recursive: true });
  const bytes = Buffer.from(JSON.stringify(source, null, 3) + "\n");
  await fs.writeFile(f.legacy, bytes);
  return { f, bytes };
};
afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((f) => f.cleanup()));
});

describe("non-destructive migration from recovered version-one fields", () => {
  it("rejects an array severity without coercion, partial migration or legacy byte changes", async () => {
    const { f, bytes } = await setup({
      version: 1,
      threads: [
        legacyThread("valid-first", "bug"),
        { ...legacyThread("malformed-second", "bug"), severity: ["bug"] },
      ],
    });
    expect(await f.store.load("repo")).toMatchObject({
      ok: false,
      error: { code: "corruptStore" },
    });
    expect(await fs.readFile(f.legacy)).toEqual(bytes);
    await expect(fs.stat(f.active)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("treats an existing JSON null legacy file as corrupt data rather than an absent store", async () => {
    const { f, bytes } = await setup(null);
    expect(await f.store.load("repo")).toMatchObject({
      ok: false,
      error: { code: "corruptStore" },
    });
    expect(await fs.readFile(f.legacy)).toEqual(bytes);
    await expect(fs.stat(f.active)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("preserves every category, actor, anchor provenance and wontfix marker across a second load", async () => {
    const source = {
      version: 1,
      threads: [
        legacyThread(
          "legacy-bug",
          "bug",
          "ai",
          "wontfix",
          "opaque-not-a-git-object",
        ),
        legacyThread("legacy-security", "security"),
        legacyThread("legacy-perf", "perf"),
        legacyThread("legacy-style", "style"),
        legacyThread("legacy-info", "info", "human", "resolved"),
        legacyThread("legacy-absent", undefined),
      ],
    };
    const { f, bytes } = await setup(source);
    const loaded = value(await f.store.load("repo"));
    expect(loaded.revision).toBe(1);
    expect(loaded.session.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(
      loaded.session.threads.map((t) => [t.id, t.severity, t.tags, t.status]),
    ).toEqual([
      ["legacy-bug", "minor", ["bug"], "resolved"],
      ["legacy-security", "minor", ["security"], "open"],
      ["legacy-perf", "minor", ["performance"], "open"],
      ["legacy-style", "minor", ["style"], "open"],
      ["legacy-info", "minor", [], "resolved"],
      ["legacy-absent", "minor", [], "open"],
    ]);
    const first = loaded.session.threads[0]!;
    expect(first.anchor).toEqual({
      kind: "range",
      path: "src/日本語.ts",
      side: "old",
      startLine: 7,
      endLine: 7,
      contextHash: "",
      legacyCommitHash: "opaque-not-a-git-object",
      mapping: "unmapped",
    });
    expect(
      first.comments.map((c) => [
        c.id,
        c.author.displayName,
        c.author.kind,
        c.body,
        c.createdAt,
      ]),
    ).toEqual([
      [
        "legacy-bug-root",
        "Same name",
        "agent",
        "  Root\r\nexact  ",
        "2024-01-01T01:02:03.000Z",
      ],
      [
        "legacy-bug-reply",
        "Same name",
        "user",
        "Reply",
        "2024-01-02T01:02:03.000Z",
      ],
    ]);
    expect(first.comments[0]?.author.id).not.toBe(first.comments[1]?.author.id);
    expect(first.comments[1]?.author.id).toBe(
      loaded.session.threads[1]?.comments[0]?.author.id,
    );
    expect(loaded.session.threads[1]?.anchor).toHaveProperty(
      "legacyCommitHash",
      "",
    );
    expect(loaded.session.activity).toMatchObject([
      {
        kind: "legacy.statusPreserved",
        legacyStatus: "wontfix",
        appliedAtRevision: 1,
        createdAt: initialTime,
        actor: { kind: "system", id: "selfreview:migration" },
        entityRefs: [{ kind: "thread", id: "legacy-bug" }],
      },
    ]);
    expect(loaded.session.activity).toHaveLength(1);
    expect(await fs.readFile(f.legacy)).toEqual(bytes);
    const active = await f.bytes();
    expect(value(await f.createStore().load("repo"))).toEqual(loaded);
    expect(await f.bytes()).toEqual(active);
    expect(await fs.readFile(f.legacy)).toEqual(bytes);
  });

  it.each([
    "future",
    "unsafePath",
    "zeroLine",
    "unknownOrigin",
    "unknownCategory",
    "oversizedBody",
  ])(
    "rejects %s legacy data without partial conversion or source rewrite",
    async (kind) => {
      const preservedThread = legacyThread("keep-me", "bug");
      const thread = legacyThread("second", "bug");
      const broken =
        kind === "unsafePath"
          ? { ...thread, anchor: { ...thread.anchor, filePath: "../private" } }
          : kind === "zeroLine"
            ? { ...thread, anchor: { ...thread.anchor, lineNumber: 0 } }
            : kind === "unknownOrigin"
              ? { ...thread, origin: "automated" }
              : kind === "unknownCategory"
                ? { ...thread, severity: "blocker" }
                : kind === "oversizedBody"
                  ? {
                      ...thread,
                      comments: [
                        { ...thread.comments[0], body: "x".repeat(65537) },
                      ],
                    }
                  : thread;
      const { f, bytes } = await setup({
        version: kind === "future" ? 2 : 1,
        threads: [preservedThread, broken],
      });
      expect(await f.store.load("repo")).toMatchObject({ ok: false });
      expect(await fs.readFile(f.legacy)).toEqual(bytes);
      await expect(fs.stat(f.active)).rejects.toMatchObject({ code: "ENOENT" });
    },
  );

  it("uses a valid active document instead of migrating existing legacy bytes", async () => {
    const f = await fixture();
    fixtures.push(f);
    await fs.writeFile(f.legacy, "malformed legacy source\n");
    const before = await f.bytes();
    expect(value(await f.store.load("repo")).revision).toBe(0);
    expect(await f.bytes()).toEqual(before);
    expect(await fs.readFile(f.legacy, "utf8")).toBe(
      "malformed legacy source\n",
    );
  });
});
