import { afterEach, describe, expect, it } from "vitest";
import * as fs from "node:fs/promises";
import { constants } from "node:fs";
import { join } from "node:path";
import { createStoreAccess } from "../../../src/panel/storeAccess";
import { StorePersistenceError } from "../../../src/store/persistence";
import type { ReviewDocument } from "../../../src/shared/review";
import { document, fixture, value } from "../../fixtures/comments-store";
import {
  gate,
  nativeBoundary,
  nativeIoError,
  type NativeEffect,
} from "../../fixtures/integration/storeAccess";

const temporaryId = "40000000-0000-4000-8000-000000000001";
const cleanups: (() => Promise<void>)[] = [];
const gates: ReturnType<typeof gate>[] = [];

async function setup(
  seed: ReviewDocument | null = document(),
  nativeHandles = false,
) {
  const base = await fixture(seed);
  let permitted = true;
  const io = nativeBoundary(base.root, () => permitted, nativeHandles);
  const access = createStoreAccess(base.root, io.filesystem, () => permitted);
  const result = {
    root: base.root,
    directory: base.directory,
    active: base.active,
    legacy: base.legacy,
    recovery: base.recovery,
    io,
    access,
    store: base.createStore(access),
    revoke: () => {
      permitted = false;
    },
    allow: () => {
      permitted = true;
    },
    cleanup: async () => {
      await io.closeAll();
      await base.cleanup();
    },
  };
  cleanups.push(result.cleanup);
  return result;
}

afterEach(async () => {
  for (const item of gates.splice(0)) item.release();
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

const candidate = (f: Awaited<ReturnType<typeof setup>>) =>
  `${f.active}.${temporaryId}.tmp`;
const lock = (f: Awaited<ReturnType<typeof setup>>) =>
  join(f.directory, "review.lock");
async function denied(action: () => unknown) {
  const pending = Promise.resolve().then(action);
  await expect(pending).rejects.toBeInstanceOf(StorePersistenceError);
  await expect(pending).rejects.toMatchObject({
    reviewError: {
      code: "notAllowed",
      messageKey: "review.contextChanged",
      retryable: false,
    },
  });
}
async function opened(
  f: Awaited<ReturnType<typeof setup>>,
  path: string,
  flags: string | number = "wx",
) {
  const pending = f.access.open(path, flags, 0o600);
  await expect(pending).resolves.toBeDefined();
  return pending;
}
async function reached(
  item: ReturnType<typeof gate>,
  pending: Promise<unknown>,
) {
  const outcome = await Promise.race([
    item.entered.then(() => "entered"),
    pending.then(
      () => "settled",
      () => "settled",
    ),
  ]);
  expect(outcome).toBe("entered");
}
const unauthorizedMutations = (effects: readonly NativeEffect[]) =>
  effects.filter(
    (effect) =>
      !effect.authorized &&
      (["mkdir", "write", "sync", "rename"].includes(effect.method) ||
        (effect.method === "open" && effect.flags === "wx")),
  );

describe("Store access guard at the native filesystem and bound handle boundary", () => {
  it("forwards allowed native operations with working FileHandle receivers and bytes", async () => {
    const f = await setup(document(), true);
    await expect(
      f.access.mkdir(join(f.directory, "archive")),
    ).resolves.toBeUndefined();
    const handle = await opened(f, candidate(f));
    expect(
      await handle.write(Buffer.from("allowed\n"), 0, 8, null),
    ).toMatchObject({ bytesWritten: 8 });
    await expect(handle.sync()).resolves.toBeUndefined();
    expect((await handle.stat()).size).toBe(8);
    await handle.close();
    await f.access.rename(candidate(f), f.active);
    const read = await opened(
      f,
      f.active,
      constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
    );
    const bytes = Buffer.alloc(8);
    expect(await read.read(bytes, 0, 8, 0)).toMatchObject({ bytesRead: 8 });
    expect(bytes.toString()).toBe("allowed\n");
    await read.close();
    expect((await f.access.lstat(f.active)).size).toBe(8);
    const owned = await opened(f, lock(f));
    await owned.close();
    await f.access.unlink(lock(f));
    await expect(fs.lstat(lock(f))).rejects.toMatchObject({ code: "ENOENT" });
    expect(f.io.rawHandles.every((raw) => raw.fd === -1)).toBe(true);
  });

  it.each([
    "mkdir",
    "lstat",
    "rename",
    "unlink",
    "wx",
    "r",
    "zeroRead",
    "numericWrite",
    "numericTruncate",
    "numericAppend",
  ] as const)(
    "denies %s before issuing native I/O when authority is absent",
    async (kind) => {
      const f = await setup();
      f.revoke();
      const action =
        kind === "mkdir"
          ? () => f.access.mkdir(join(f.directory, "new"))
          : kind === "lstat"
            ? () => f.access.lstat(f.active)
            : kind === "rename"
              ? () => f.access.rename(candidate(f), f.active)
              : kind === "unlink"
                ? () => f.access.unlink(f.active)
                : () =>
                    f.access.open(
                      f.active,
                      kind === "wx" || kind === "r"
                        ? kind
                        : kind === "zeroRead"
                          ? 0
                          : kind === "numericWrite"
                            ? constants.O_WRONLY | constants.O_CREAT
                            : kind === "numericTruncate"
                              ? constants.O_RDONLY | constants.O_TRUNC
                              : constants.O_RDWR | constants.O_APPEND,
                    );
      await denied(action);
      expect(f.io.effects).toEqual([]);
      expect(JSON.parse(await fs.readFile(f.active, "utf8")).revision).toBe(0);
    },
  );

  it("blocks the next partial token write and sync while retaining exact owned-inode cleanup", async () => {
    const f = await setup();
    const handle = await opened(f, lock(f));
    f.io.script.maxWrite = 2;
    f.io.script.after = (effect) => {
      if (effect.method === "write") f.revoke();
    };
    expect(await handle.write(Buffer.from("token"), 0, 5, null)).toMatchObject({
      bytesWritten: 2,
    });
    await denied(() => handle.write(Buffer.from("token"), 2, 3, null));
    await denied(() => handle.sync());
    expect((await handle.stat()).size).toBe(2);
    await expect(handle.close()).resolves.toBeUndefined();
    expect(await fs.readFile(lock(f), "utf8")).toBe("to");
    await expect(f.access.unlink(lock(f))).resolves.toBeUndefined();
    expect(
      f.io.effects.filter((effect) => effect.method === "write"),
    ).toHaveLength(1);
    expect(
      f.io.effects.filter((effect) => effect.method === "sync"),
    ).toHaveLength(0);
    await expect(fs.lstat(lock(f))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("settles an already admitted wx open after revocation without leaking its native handle", async () => {
    const f = await setup();
    const pause = gate();
    gates.push(pause);
    f.io.script.after = (effect) =>
      effect.method === "open" && effect.flags === "wx"
        ? pause.hold()
        : undefined;
    const pending = f.access.open(lock(f), "wx", 0o600);
    try {
      await reached(pause, pending);
      f.revoke();
      pause.release();
      const outcome = await pending.then(
        (handle) => ({ handle }),
        (error: unknown) => ({ error }),
      );
      if ("handle" in outcome) {
        await denied(() =>
          outcome.handle.write(Buffer.from("late"), 0, 4, null),
        );
        await denied(() => outcome.handle.sync());
        await outcome.handle.close();
      } else
        expect(outcome.error).toMatchObject({
          reviewError: { code: "notAllowed" },
        });
      expect(f.io.rawHandles).toHaveLength(1);
      expect(f.io.rawHandles[0]?.fd).toBe(-1);
      expect(
        f.io.effects.some(
          (effect) => effect.method === "write" || effect.method === "sync",
        ),
      ).toBe(false);
      if (
        await fs.lstat(lock(f)).then(
          () => true,
          () => false,
        )
      )
        await f.access.unlink(lock(f));
      await expect(fs.lstat(lock(f))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      pause.release();
      await pending.catch(() => undefined);
    }
  });

  it.each([
    "writeFile",
    "appendFile",
    "truncate",
    "writev",
    "datasync",
  ] as const)(
    "does not expose an unguarded %s fallback on an admitted native handle",
    async (method) => {
      const f = await setup();
      const handle = await opened(f, candidate(f));
      await handle.write(Buffer.from("owned"), 0, 5, null);
      const count = f.io.effects.length;
      f.revoke();
      await denied(() =>
        method === "writeFile"
          ? handle.writeFile("escape")
          : method === "appendFile"
            ? handle.appendFile("escape")
            : method === "truncate"
              ? handle.truncate(0)
              : method === "writev"
                ? handle.writev([Buffer.from("escape")], 0)
                : handle.datasync(),
      );
      expect(f.io.effects.slice(count)).toEqual([]);
      expect(await fs.readFile(candidate(f), "utf8")).toBe("owned");
      await handle.close();
    },
  );

  it.each(["active", "legacy", "recovery"] as const)(
    "revokes existing ordinary %s reads without borrowing owned-lock authority",
    async (kind) => {
      const f = await setup();
      await fs.writeFile(f.legacy, "legacy");
      const own = await opened(f, lock(f));
      await own.close();
      const path =
        kind === "active"
          ? f.active
          : kind === "legacy"
            ? f.legacy
            : f.recovery();
      const handle = await opened(
        f,
        path,
        kind === "legacy"
          ? "r"
          : kind === "active"
            ? 0
            : constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
      );
      const buffer = Buffer.alloc(1);
      expect((await handle.read(buffer, 0, 1, 0)).bytesRead).toBe(1);
      f.revoke();
      const count = f.io.effects.length;
      await denied(() => handle.read(buffer, 0, 1, 1));
      await denied(() => handle.readFile());
      await denied(() => handle.stat());
      await denied(() => f.access.open(path, "r"));
      expect(f.io.effects.slice(count)).toEqual([]);
      await expect(handle.close()).resolves.toBeUndefined();
      expect(f.io.rawHandles.every((raw) => raw.fd === -1)).toBe(true);
    },
  );

  it("permits only proved owned cleanup reads with zero numeric read flags after revocation", async () => {
    const f = await setup();
    const handle = await opened(f, lock(f));
    await handle.write(Buffer.from("lock-token"), 0, 10, null);
    await handle.close();
    f.revoke();
    const read = await opened(f, lock(f), 0);
    const buffer = Buffer.alloc(10);
    expect((await read.read(buffer, 0, 10, 0)).bytesRead).toBe(10);
    expect(buffer.toString()).toBe("lock-token");
    await read.close();
    await denied(() =>
      f.access.open(lock(f), constants.O_RDONLY | constants.O_TRUNC),
    );
    await f.access.unlink(lock(f));
    await expect(fs.lstat(lock(f))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it.each([
    { kind: "lock", authorized: false, replacement: "owned-token" },
    { kind: "temp", authorized: false, replacement: "owned-token" },
    { kind: "temp", authorized: true, replacement: "owned-token" },
    { kind: "lock", authorized: false, replacement: "own" },
  ] as const)(
    "preserves a different-inode $kind replacement visible at the last identity check ($authorized/$replacement)",
    async ({ kind, authorized, replacement }) => {
      const f = await setup();
      const path = kind === "lock" ? lock(f) : candidate(f);
      const handle = await opened(f, path);
      await handle.write(Buffer.from("owned-token"), 0, 11, null);
      await handle.close();
      const original = await fs.lstat(path);
      let replaced = false;
      f.io.script.before = async (effect) => {
        if (!replaced && effect.method === "lstat" && effect.path === path) {
          replaced = true;
          await fs.writeFile(`${path}.replacement`, replacement);
          await fs.rename(`${path}.replacement`, path);
        }
      };
      if (!authorized) f.revoke();
      await denied(() => f.access.unlink(path));
      expect(replaced).toBe(true);
      expect((await fs.lstat(path)).ino).not.toBe(original.ino);
      expect(await fs.readFile(path, "utf8")).toBe(replacement);
      expect(
        f.io.effects.filter((effect) => effect.method === "unlink"),
      ).toEqual([]);
    },
  );

  it("rechecks authority after lstat while allowing only the proved owned cleanup exception", async () => {
    const f = await setup();
    const handle = await opened(f, candidate(f));
    await handle.close();
    f.io.script.after = (effect) => {
      if (effect.method === "lstat" && effect.path === candidate(f)) f.revoke();
    };
    await expect(f.access.unlink(candidate(f))).resolves.toBeUndefined();
    expect(
      f.io.effects.filter((effect) => effect.method === "unlink"),
    ).toMatchObject([{ authorized: false }]);
    await expect(fs.lstat(candidate(f))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("retires source ownership after rename even if an outsider moves the same inode back", async () => {
    const f = await setup();
    const handle = await opened(f, candidate(f));
    await handle.write(Buffer.from("moved"), 0, 5, null);
    await handle.close();
    await f.access.rename(candidate(f), f.active);
    await fs.rename(f.active, candidate(f));
    f.revoke();
    await denied(() => f.access.unlink(candidate(f)));
    expect(await fs.readFile(candidate(f), "utf8")).toBe("moved");
  });

  it.each(["active", "legacy", "recovery", "outside"] as const)(
    "never expands cleanup authority to the %s target",
    async (kind) => {
      const f = await setup();
      const handle = await opened(f, lock(f));
      await handle.close();
      const path =
        kind === "active"
          ? f.active
          : kind === "legacy"
            ? f.legacy
            : kind === "recovery"
              ? f.recovery()
              : join(f.root, "outside.json");
      if (kind === "legacy" || kind === "outside")
        await fs.writeFile(path, "external");
      const before = await fs.readFile(path);
      f.revoke();
      const count = f.io.effects.length;
      await denied(() => f.access.unlink(path));
      await denied(() => f.access.open(path, "r"));
      expect(await fs.readFile(path)).toEqual(before);
      expect(f.io.effects.slice(count)).toEqual([]);
    },
  );

  it("denies the first rename after revocation without consuming the owned source", async () => {
    const f = await setup();
    const handle = await opened(f, candidate(f));
    await handle.write(Buffer.from("pending"), 0, 7, null);
    await handle.close();
    const active = await fs.readFile(f.active);
    f.revoke();
    await denied(() => f.access.rename(candidate(f), f.active));
    expect(await fs.readFile(candidate(f), "utf8")).toBe("pending");
    expect(await fs.readFile(f.active)).toEqual(active);
    expect(f.io.effects.some((effect) => effect.method === "rename")).toBe(
      false,
    );
    await f.access.unlink(candidate(f));
  });

  it("uses a typed denial for directory-handle sync rather than Windows EPERM", async () => {
    const f = await setup();
    f.io.script.directoryReadFile = join(f.root, "directory-sync.fixture");
    await fs.writeFile(f.io.script.directoryReadFile, "native handle");
    const handle = await opened(f, f.directory, "r");
    f.revoke();
    await denied(() => handle.sync());
    expect(f.io.effects.some((effect) => effect.method === "sync")).toBe(false);
    await handle.close();
    expect(f.io.rawHandles[0]?.fd).toBe(-1);
  });
});

describe("real Store load through its access-guarded filesystem", () => {
  it("initializes a new durable active/recovery pair while authority remains allowed", async () => {
    const f = await setup(null);
    const loaded = await f.store.load("repo");
    expect(loaded).toMatchObject({
      ok: true,
      value: { revision: 0, session: { repositoryId: "repo", threads: [] } },
    });
    const snapshot = value(loaded);
    expect(await fs.readFile(f.active)).toEqual(
      await fs.readFile(f.recovery(snapshot.session.id)),
    );
    expect(f.io.rawHandles.every((raw) => raw.fd === -1)).toBe(true);
  });

  it.each(["empty", "legacy"] as const)(
    "denies a %s load before any creating or migrating native effect",
    async (kind) => {
      const f = await setup(null);
      const legacy = '{"version":1,"threads":[]}\n';
      if (kind === "legacy") {
        await fs.mkdir(f.directory);
        await fs.writeFile(f.legacy, legacy);
      }
      f.revoke();
      expect(await f.store.load("repo")).toMatchObject({
        ok: false,
        error: { code: "notAllowed", messageKey: "review.contextChanged" },
      });
      expect(f.io.effects).toEqual([]);
      await expect(fs.lstat(f.active)).rejects.toMatchObject({
        code: "ENOENT",
      });
      if (kind === "legacy")
        expect(await fs.readFile(f.legacy, "utf8")).toBe(legacy);
    },
  );

  it("closes a created lock with failed native identity and preserves the explicit blocked retry", async () => {
    const f = await setup(null);
    let failed = false;
    f.io.script.before = (effect) => {
      if (!failed && effect.method === "stat" && effect.path === lock(f)) {
        failed = true;
        throw nativeIoError();
      }
    };
    expect(await f.store.load("repo")).toMatchObject({
      ok: false,
      error: { code: "ioFailure", messageKey: "store.ioFailure" },
    });
    expect(failed).toBe(true);
    expect(f.io.rawHandles).toHaveLength(1);
    expect(f.io.rawHandles[0]?.fd).toBe(-1);
    expect(await fs.readFile(lock(f))).toEqual(Buffer.alloc(0));
    expect(f.io.effects.some((effect) => effect.method === "unlink")).toBe(
      false,
    );
    await denied(() => f.access.unlink(lock(f)));
    expect(await f.store.load("repo")).toMatchObject({
      ok: false,
      error: { code: "revisionConflict", messageKey: "store.locked" },
    });
    await expect(fs.lstat(f.active)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("cleans an interrupted partial lock by its actual owned identity after access loss", async () => {
    const f = await setup(null);
    f.io.script.maxWrite = 2;
    f.io.script.after = (effect) => {
      if (effect.method === "write" && effect.path === lock(f)) f.revoke();
    };
    expect(await f.store.load("repo")).toMatchObject({
      ok: false,
      error: { code: "notAllowed", messageKey: "review.contextChanged" },
    });
    expect(
      f.io.effects.filter((effect) => effect.method === "write"),
    ).toHaveLength(1);
    expect(unauthorizedMutations(f.io.effects)).toEqual([]);
    expect(f.io.rawHandles.every((raw) => raw.fd === -1)).toBe(true);
    await expect(fs.lstat(lock(f))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(fs.lstat(f.active)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it.each(["activeOpen", "activeWrite", "activeSync", "recoveryOpen"] as const)(
    "stops later native mutations after the %s revocation cut and cleans only owned candidates",
    async (cut) => {
      const f = await setup(null);
      let cutReached = false;
      f.io.script.after = (effect) => {
        const active =
          effect.path.startsWith(`${f.active}.`) &&
          effect.path.endsWith(".tmp");
        const recovery =
          effect.path.includes(`${join(f.directory, "recovery")}`) &&
          effect.path.endsWith(".tmp");
        if (
          !cutReached &&
          ((cut === "activeOpen" && active && effect.method === "open") ||
            (cut === "activeWrite" && active && effect.method === "write") ||
            (cut === "activeSync" && active && effect.method === "sync") ||
            (cut === "recoveryOpen" && recovery && effect.method === "open"))
        ) {
          cutReached = true;
          f.revoke();
        }
      };
      expect(await f.store.load("repo")).toMatchObject({
        ok: false,
        error: { code: "notAllowed", messageKey: "review.contextChanged" },
      });
      expect(cutReached).toBe(true);
      expect(unauthorizedMutations(f.io.effects)).toEqual([]);
      expect(f.io.rawHandles.every((raw) => raw.fd === -1)).toBe(true);
      await expect(fs.lstat(f.active)).rejects.toMatchObject({
        code: "ENOENT",
      });
      expect(
        (await fs.readdir(f.directory)).filter(
          (name) => name.endsWith(".tmp") || name === "review.lock",
        ),
      ).toEqual([]);
      const recovery = join(f.directory, "recovery");
      expect(await fs.readdir(recovery).catch(() => [])).toEqual([]);
    },
  );

  it.each(["resolve", "rejectAfterEffect"] as const)(
    "retains uncertainty when an admitted first rename completes after revocation (%s), then reconciles the same Store",
    async (completion) => {
      const f = await setup(null);
      const pause = gate();
      gates.push(pause);
      f.io.script.before = (effect) =>
        effect.method === "rename" && effect.target === f.active
          ? pause.hold()
          : undefined;
      f.io.script.after = (effect) => {
        if (
          completion === "rejectAfterEffect" &&
          effect.method === "rename" &&
          effect.target === f.active
        )
          throw nativeIoError();
      };
      const notifications: unknown[] = [];
      const unsubscribe = f.store.subscribe((snapshot) =>
        notifications.push(snapshot),
      );
      const pending = f.store.load("repo");
      try {
        await reached(pause, pending);
        f.revoke();
        pause.release();
        const uncertain = await pending;
        expect(uncertain).toMatchObject({
          ok: false,
          error: {
            code: "ioFailure",
            messageKey: "store.commitUncertain",
            details: {
              outcome: "unknown",
              candidateRevision: 0,
              lastAcceptedRevision: 0,
            },
          },
        });
        const active = JSON.parse(
          await fs.readFile(f.active, "utf8"),
        ) as ReviewDocument;
        expect(active.revision).toBe(0);
        await expect(fs.lstat(f.recovery(active.id))).rejects.toMatchObject({
          code: "ENOENT",
        });
        expect(
          f.io.effects.filter((effect) => effect.method === "rename"),
        ).toHaveLength(1);
        expect(
          f.io.effects.some(
            (effect) => effect.method === "sync" && effect.path === f.directory,
          ),
        ).toBe(false);
        expect(await f.store.getSnapshot(active.id)).toEqual(uncertain);
        expect(await f.store.load("repo")).toEqual(uncertain);
        expect(notifications).toEqual([]);
        f.allow();
        f.io.script.before = undefined;
        f.io.script.after = undefined;
        expect(await f.store.load("repo")).toMatchObject({
          ok: true,
          value: { revision: 0, session: { id: active.id } },
        });
        expect(await fs.readFile(f.active)).toEqual(
          await fs.readFile(f.recovery(active.id)),
        );
        expect(f.io.rawHandles.every((raw) => raw.fd === -1)).toBe(true);
      } finally {
        pause.release();
        await pending.catch(() => undefined);
        unsubscribe();
      }
    },
  );

  it("does not publish a candidate when authority is revoked before directory-handle sync", async () => {
    const f = await setup(null);
    f.io.script.directoryReadFile = join(f.root, "directory-sync.fixture");
    await fs.writeFile(f.io.script.directoryReadFile, "native handle");
    f.io.script.after = (effect) => {
      if (
        effect.method === "open" &&
        effect.path === f.directory &&
        effect.flags === "r"
      )
        f.revoke();
    };
    const uncertain = await f.store.load("repo");
    expect(uncertain).toMatchObject({
      ok: false,
      error: { messageKey: "store.commitUncertain" },
    });
    expect(
      f.io.effects.filter((effect) => effect.method === "rename"),
    ).toHaveLength(2);
    expect(
      f.io.effects.some(
        (effect) => effect.method === "sync" && effect.path === f.directory,
      ),
    ).toBe(false);
    expect(f.io.rawHandles.every((raw) => raw.fd === -1)).toBe(true);
    f.allow();
    f.io.script.after = undefined;
    expect(await f.store.load("repo")).toMatchObject({
      ok: true,
      value: { revision: 0 },
    });
  });
});
