import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import type { NativeStoreDirectory } from "../../../src/store/nativeSafeWrites";

type NativeModule = typeof import("../../../src/store/nativeSafeWrites");
const hostRequire = createRequire(import.meta.url);
const identity = { dev: 9007199254740993n, ino: 18446744073709551614n };
const roots: string[] = [];
let compiled = "";
beforeAll(async () => {
  const entry = fileURLToPath(
    new URL("../../../src/store/nativeSafeWrites.ts", import.meta.url),
  );
  const result = await build({
    stdin: {
      contents: await fs.readFile(entry, "utf8"),
      resolveDir: dirname(entry),
      loader: "ts",
    },
    tsconfigRaw: {},
    write: false,
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    logLevel: "silent",
  });
  compiled = result.outputFiles[0]!.text;
});
afterEach(async () => {
  await Promise.all(
    roots
      .splice(0)
      .map((root) => fs.rm(root, { recursive: true, force: true })),
  );
});
afterAll(() => {
  compiled = "";
});

async function fixture(
  options: { missing?: boolean; incompatible?: boolean } = {},
) {
  const root = await fs.mkdtemp(join(tmpdir(), "selfreview-native-wrapper-"));
  roots.push(root);
  const binary = join(
    root,
    "native",
    "prebuilds",
    `${process.platform}-${process.arch}`,
    "store_cleanup.node",
  );
  if (!options.missing) {
    await fs.mkdir(dirname(binary), { recursive: true });
    await fs.writeFile(binary, "test marker only; never loaded as native code");
  }
  const bytes = Buffer.from("retained bytes\n");
  const file = {
    identity,
    read: vi.fn(() => ({ identity, bytes })),
    sync: vi.fn(),
    close: vi.fn(),
    writeAll: vi.fn(),
    append: vi.fn(),
  };
  const child = {
    identity: { dev: identity.dev, ino: identity.ino - 1n },
    entries: vi.fn(() => ["child-entry"]),
    close: vi.fn(),
  };
  const raw = {
    identity,
    openChild: vi.fn(() => child),
    createChild: vi.fn(() => child),
    createExclusive: vi.fn(() => file),
    readNoFollow: vi.fn(() => ({ identity, bytes, file })),
    moveNoReplace: vi.fn(() => identity),
    entries: vi.fn(() => ["review.json", "unknown-entry"]),
    syncNamespace: vi.fn(),
    close: vi.fn(),
  };
  const binding = {
    openDirectory: vi.fn(() => null),
    ...(options.incompatible ? {} : { openSafeDirectory: vi.fn(() => raw) }),
  };
  const loads = vi.fn((name: string) => {
    if (name === "node:fs" || name === "node:path") return hostRequire(name);
    if (name === binary) return binding;
    throw new Error("Unexpected dependency in wrapper-only test");
  });
  const module = { exports: {} };
  runInNewContext(
    compiled,
    {
      module,
      exports: module.exports,
      __dirname: join(root, "src", "store"),
      require: loads,
      process: Object.freeze({
        platform: process.platform,
        arch: process.arch,
      }),
      Buffer,
    },
    { timeout: 1000 },
  );
  return {
    api: module.exports as NativeModule,
    binding,
    raw,
    child,
    file,
    bytes,
    loads,
    binary,
  };
}

describe("safe-write TypeScript wrappers only, not native safety evidence", () => {
  it.each([{ missing: true }, { incompatible: true }])(
    "fails closed for unavailable capability %j without another loader or filesystem fallback",
    async (options) => {
      const f = await fixture(options);
      await expect(
        f.api.openNativeSafeDirectory("/synthetic-root", identity),
      ).rejects.toMatchObject({
        name: "NativeSafeWriteError",
        code: "ENOTSUP",
        applied: false,
        mayHaveApplied: false,
      });
      expect(
        f.loads.mock.calls.every(
          ([name]) =>
            name === "node:fs" || name === "node:path" || name === f.binary,
        ),
      ).toBe(true);
    },
  );

  it("preserves exact bigint identities and keeps read-only wrappers without mutation methods", async () => {
    const f = await fixture();
    const directory = await f.api.openNativeSafeDirectory(
      "/synthetic-root",
      identity,
    );
    expect(f.binding.openSafeDirectory).toHaveBeenCalledWith(
      "/synthetic-root",
      identity.dev,
      identity.ino,
    );
    expect(directory.identity).toEqual(identity);
    expect(Object.isFrozen(directory.identity)).toBe(true);
    const child = await directory.openChild("recovery", f.child.identity);
    expect(f.raw.openChild).toHaveBeenCalledWith(
      "recovery",
      f.child.identity.dev,
      f.child.identity.ino,
    );
    expect(child.identity).toEqual(f.child.identity);
    expect(await child.entries(10)).toEqual(["child-entry"]);
    await child.close();
    expect((await directory.createChild("new-child")).identity).toEqual(
      f.child.identity,
    );
    const read = await directory.readNoFollow("review.json", 100);
    expect(read.bytes).toBe(f.bytes);
    expect(read.file.identity).toEqual(identity);
    expect("writeAll" in read.file).toBe(false);
    expect("append" in read.file).toBe(false);
    expect((await read.file.read(123)).bytes).toBe(f.bytes);
    await read.file.sync();
    await read.file.close();
    const owned = await directory.createExclusive("candidate");
    await owned.writeAll(f.bytes);
    await owned.append(f.bytes);
    expect(f.file.writeAll).toHaveBeenCalledWith(f.bytes);
    expect(f.file.append).toHaveBeenCalledWith(f.bytes);
    expect(
      await directory.moveNoReplace("candidate", child, "published"),
    ).toEqual(identity);
    expect(f.raw.moveNoReplace).toHaveBeenCalledWith(
      "candidate",
      f.child,
      "published",
    );
    expect(await directory.entries(4096)).toEqual([
      "review.json",
      "unknown-entry",
    ]);
    await directory.syncNamespace();
    await directory.close();
    expect(f.raw.syncNamespace).toHaveBeenCalledOnce();
    expect(f.raw.close).toHaveBeenCalledOnce();
    expect(f.api.getNativeStoreBinding()).toBe(f.binding);
    expect(
      f.loads.mock.calls.filter(([name]) => name === f.binary),
    ).toHaveLength(1);
  });

  it("rejects a forged move target before invoking the raw binding", async () => {
    const f = await fixture();
    const directory = await f.api.openNativeSafeDirectory(
      "/synthetic-root",
      identity,
    );
    await expect(
      directory.moveNoReplace("source", {} as NativeStoreDirectory, "target"),
    ).rejects.toMatchObject({
      code: "EINVAL",
      applied: false,
      mayHaveApplied: false,
    });
    expect(f.raw.moveNoReplace).not.toHaveBeenCalled();
  });

  it.each([
    "createChild",
    "createExclusive",
    "syncNamespace",
    "close",
  ] as const)(
    "conservatively retains uncertainty for an unstructured %s error",
    async (operation) => {
      const f = await fixture();
      const directory = await f.api.openNativeSafeDirectory(
        "/synthetic-root",
        identity,
      );
      f.raw[operation].mockImplementation(() => {
        throw new Error("synthetic private detail");
      });
      const call =
        operation === "createChild" || operation === "createExclusive"
          ? directory[operation]("entry")
          : directory[operation]();
      await expect(call).rejects.toMatchObject({
        code: "EIO",
        operation,
        applied: false,
        mayHaveApplied: true,
      });
      await expect(call).rejects.not.toHaveProperty(
        "message",
        "synthetic private detail",
      );
    },
  );

  it("preserves structured effective-then-error details and never reports an applied move as rolled back", async () => {
    const f = await fixture();
    const directory = await f.api.openNativeSafeDirectory(
      "/synthetic-root",
      identity,
    );
    f.raw.moveNoReplace.mockImplementation(() => {
      throw Object.assign(new Error("synthetic private detail"), {
        code: "EIO",
        operation: "moveNoReplace",
        applied: true,
        mayHaveApplied: false,
        nativeCode: 5,
        bytesWritten: 7,
        sourceIdentity: identity,
      });
    });
    await expect(
      directory.moveNoReplace("a", directory, "b"),
    ).rejects.toMatchObject({
      name: "NativeSafeWriteError",
      code: "EIO",
      operation: "moveNoReplace",
      applied: true,
      mayHaveApplied: true,
      nativeCode: 5,
      bytesWritten: 7,
      sourceIdentity: identity,
    });
    const exact = new f.api.NativeSafeWriteError({
      code: "ENOTSUP",
      operation: "close",
      applied: false,
      mayHaveApplied: false,
    });
    f.raw.close.mockImplementation(() => {
      throw exact;
    });
    await expect(directory.close()).rejects.toBe(exact);
  });
});
