import { afterEach, describe, expect, it } from "vitest";
import * as fs from "node:fs/promises";
import { join } from "node:path";
import type { RepositoryId } from "../../../src/shared/git";
import { ReviewStoreImpl } from "../../../src/store/ReviewStoreImpl";
import { parseReviewSession } from "../../../src/store/schema";
import {
  addOperation,
  context,
  document,
  faultFilesystem,
  fixture,
  initialTime,
  operationId,
  secondSessionId,
  sessionId,
  value,
  type Fixture,
} from "../../fixtures/comments-store";

const fixtures: Fixture[] = [];
const setup = async (seed: Parameters<typeof fixture>[0] = document()) => {
  const f = await fixture(seed);
  fixtures.push(f);
  return f;
};
afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((f) => f.cleanup()));
});

describe("repository and session lifecycle isolation", () => {
  it("reconciles a trusted switched candidate whose destination had no previous recovery file", async () => {
    const f = await setup();
    await fs.mkdir(join(f.directory, "sessions"), { recursive: true });
    await fs.writeFile(
      join(f.directory, "sessions", `${secondSessionId}.json`),
      JSON.stringify(document({ id: secondSessionId, title: "Second" })),
    );
    let armed = false;
    let injected = false;
    const filesystem = faultFilesystem((method, _path, target) => {
      if (
        armed &&
        !injected &&
        method === "rename" &&
        target?.endsWith(`${secondSessionId}.json`)
      ) {
        injected = true;
        return true;
      }
      return false;
    });
    let sequence = 900;
    const store = new ReviewStoreImpl({
      repositoryRoot: f.root,
      repositoryId: "repo",
      clock: () => initialTime,
      createId: () =>
        `40000000-0000-4000-8000-${(sequence++).toString(16).padStart(12, "0")}`,
      filesystem,
      knownSessionIds: [secondSessionId],
    });
    value(await store.load("repo"));
    armed = true;
    expect(await store.switchSession(secondSessionId)).toMatchObject({
      ok: false,
      error: { messageKey: "store.commitUncertain" },
    });
    expect(injected).toBe(true);
    expect((await f.disk()).id).toBe(secondSessionId);
    const reconciled = value(await store.load("repo"));
    expect(reconciled.session.id).toBe(secondSessionId);
    expect(await fs.readFile(f.recovery(secondSessionId))).toEqual(
      await f.bytes(),
    );
  });

  it.each([false, true])(
    "updates only a known unchanged same-session archive after switching back and editing (external change: %s)",
    async (externalChange) => {
      const f = await setup();
      await fs.mkdir(join(f.directory, "sessions"), { recursive: true });
      await fs.writeFile(
        join(f.directory, "sessions", `${secondSessionId}.json`),
        JSON.stringify(document({ id: secondSessionId, title: "Second" })),
      );
      let sequence = 700;
      const store = new ReviewStoreImpl({
        repositoryRoot: f.root,
        repositoryId: "repo",
        clock: () => initialTime,
        createId: () =>
          `40000000-0000-4000-8000-${(sequence++).toString(16).padStart(12, "0")}`,
        knownSessionIds: [secondSessionId],
      });
      value(await store.load("repo"));
      value(await store.switchSession(secondSessionId));
      value(await store.switchSession(sessionId));
      const edited = value(
        await store.apply(
          {
            sessionId,
            operationId: operationId(1),
            expectedRevision: 0,
            operation: addOperation,
          },
          context([operationId(1)]),
        ),
      );
      const archive = join(f.directory, "sessions", `${sessionId}.json`);
      if (externalChange)
        await fs.writeFile(
          archive,
          JSON.stringify(document({ title: "External archive edit" })) + "\n ",
        );
      const archiveBefore = await fs.readFile(archive);
      const activeBefore = await f.bytes();
      const events: unknown[] = [];
      store.subscribe((s) => events.push(s));
      const switched = await store.switchSession(secondSessionId);
      if (externalChange) {
        expect(switched).toMatchObject({ ok: false });
        expect(await fs.readFile(archive)).toEqual(archiveBefore);
        expect(await f.bytes()).toEqual(activeBefore);
        expect(value(await store.getSnapshot(sessionId)).session).toEqual(
          edited.session,
        );
        expect(events).toEqual([]);
      } else {
        expect(value(switched).session.id).toBe(secondSessionId);
        expect(JSON.parse(await fs.readFile(archive, "utf8")).revision).toBe(1);
        const restored = value(await store.switchSession(sessionId));
        expect(restored.session.threads[0]?.comments[0]?.body).toBe("Root");
        expect(restored.revision).toBe(1);
      }
    },
  );

  it("does not publish or report a normal stale-state failure when switch cleanup fails after replacement", async () => {
    const f = await setup();
    await fs.mkdir(join(f.directory, "sessions"), { recursive: true });
    await fs.writeFile(
      join(f.directory, "sessions", `${secondSessionId}.json`),
      JSON.stringify(document({ id: secondSessionId, title: "Second" })),
    );
    let armed = false;
    let replaced = false;
    let injected = false;
    const filesystem = faultFilesystem((method, path, target) => {
      if (armed && method === "rename" && target?.endsWith("review.json"))
        replaced = true;
      if (
        armed &&
        replaced &&
        !injected &&
        method === "read" &&
        path.endsWith("review.lock")
      ) {
        injected = true;
        return true;
      }
      return false;
    });
    let sequence = 500;
    const store = new ReviewStoreImpl({
      repositoryRoot: f.root,
      repositoryId: "repo",
      clock: () => initialTime,
      createId: () =>
        `40000000-0000-4000-8000-${(sequence++).toString(16).padStart(12, "0")}`,
      filesystem,
      knownSessionIds: [secondSessionId],
    });
    value(await store.load("repo"));
    const events: unknown[] = [];
    store.subscribe((s) => events.push(s));
    armed = true;
    const result = await store.switchSession(secondSessionId);
    expect(injected).toBe(true);
    expect((await f.disk()).id).toBe(secondSessionId);
    if (result.ok) {
      expect(result.value.session.id).toBe(secondSessionId);
      expect(value(await store.getSnapshot(secondSessionId)).session.id).toBe(
        secondSessionId,
      );
      expect(events).toHaveLength(1);
    } else {
      expect(result.error).toMatchObject({
        code: "ioFailure",
        messageKey: "store.commitUncertain",
      });
      expect(result.error.details).not.toHaveProperty("currentRevision");
      expect(await store.getSnapshot(secondSessionId)).toMatchObject({
        ok: false,
        error: { messageKey: "store.commitUncertain" },
      });
      expect(events).toEqual([]);
    }
  });

  it("initializes a genuine missing store with a durable valid empty UUID session", async () => {
    const f = await setup(null);
    const loaded = value(await f.store.load("repo"));
    expect(loaded.revision).toBe(0);
    expect(loaded.session.threads).toEqual([]);
    expect(parseReviewSession(loaded.session).ok).toBe(true);
    expect((await f.disk()).submissions).toEqual([]);
    expect(await fs.readFile(f.recovery(loaded.session.id))).toEqual(
      await f.bytes(),
    );
  });

  it("does not load a document for a different selected repository", async () => {
    const f = await setup(
      document({
        repositoryId: "other",
        description: {
          repositoryId: "other" as RepositoryId,
          localMarkdown: "",
          syncState: "unpaired",
        },
      }),
    );
    const before = await f.bytes();
    expect(await f.store.load("repo")).toMatchObject({ ok: false });
    expect(await f.bytes()).toEqual(before);
  });

  it("does not derive an inactive-session path for unknown UUIDs or path-shaped IDs", async () => {
    const f = await setup();
    const paths: string[] = [];
    const filesystem = faultFilesystem((method, path) => {
      if (method === "open") paths.push(path);
      return false;
    });
    const store = f.createStore(filesystem);
    value(await store.load("repo"));
    paths.length = 0;
    const before = await f.bytes();
    for (const id of [secondSessionId, "../../outside", "bounded-but-not-uuid"])
      expect(await store.switchSession(id)).toMatchObject({ ok: false });
    expect(paths.filter((p) => p.includes(`${join("sessions", "")}`))).toEqual(
      [],
    );
    expect(await f.bytes()).toEqual(before);
  });

  it("archives the current session and activates only a host-known validated inactive UUID", async () => {
    const f = await setup();
    await fs.mkdir(join(f.directory, "sessions"), { recursive: true });
    const inactive = document({ id: secondSessionId, title: "Second review" });
    const path = join(f.directory, "sessions", `${secondSessionId}.json`);
    await fs.writeFile(path, JSON.stringify(inactive));
    const store = new ReviewStoreImpl({
      repositoryRoot: f.root,
      repositoryId: "repo",
      clock: () => initialTime,
      createId: () => "40000000-0000-4000-8000-000000000001",
      knownSessionIds: [secondSessionId],
    });
    value(await store.load("repo"));
    const result = value(await store.switchSession(secondSessionId));
    expect(result.session.id).toBe(secondSessionId);
    expect(result.session.title).toBe("Second review");
    expect((await f.disk()).id).toBe(secondSessionId);
    expect(
      JSON.parse(
        await fs.readFile(
          join(f.directory, "sessions", `${sessionId}.json`),
          "utf8",
        ),
      ),
    ).toEqual(document());
    expect(value(await store.switchSession(sessionId)).session.id).toBe(
      sessionId,
    );
    expect((await f.disk()).id).toBe(sessionId);
    expect(JSON.parse(await fs.readFile(path, "utf8"))).toEqual(inactive);
  });

  it("bounds raw active bytes before parsing and preserves oversized input exactly", async () => {
    const f = await setup();
    const oversized = Buffer.alloc(16 * 1024 * 1024 + 1, 0x20);
    await fs.writeFile(f.active, oversized);
    expect(await f.store.load("repo")).toMatchObject({
      ok: false,
      error: { code: "sizeLimit" },
    });
    const afterLoad = await f.bytes();
    expect(afterLoad.length).toBe(oversized.length);
    expect(afterLoad.equals(oversized)).toBe(true);
    expect(await f.apply(addOperation, 0, 1)).toMatchObject({ ok: false });
    const afterRejectedWrite = await f.bytes();
    expect(afterRejectedWrite.length).toBe(oversized.length);
    expect(afterRejectedWrite.equals(oversized)).toBe(true);
  });
});
