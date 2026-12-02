import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { openDirectoryHandle } from "../../../src/store/nativeCleanup";

const temporaryRoots: string[] = [];

async function temporaryRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "selfreview-native-cleanup-"));
  temporaryRoots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(
    temporaryRoots
      .splice(0)
      .map((root) => rm(root, { recursive: true, force: true })),
  );
});

it("removes only the expected leaf relative to a retained directory handle", async () => {
  const root = await temporaryRoot();
  const file = join(root, "owned");
  await writeFile(file, "owned bytes");
  const info = await stat(root, { bigint: true });
  const identity = await stat(file, { bigint: true });
  const handle = await openDirectoryHandle(root, {
    dev: info.dev,
    ino: info.ino,
  });

  expect(handle).not.toBeNull();
  if (!handle) return;
  try {
    expect(
      await handle.unlink("owned", { dev: identity.dev, ino: identity.ino }),
    ).toBe(true);
    await expect(readFile(file)).rejects.toMatchObject({ code: "ENOENT" });
    expect(
      await handle.unlink("owned", { dev: identity.dev, ino: identity.ino }),
    ).toBe(false);
  } finally {
    await handle.close();
    await handle.close();
  }
});

it("refuses an identity-mismatched leaf and preserves its bytes", async () => {
  const root = await temporaryRoot();
  const file = join(root, "replacement");
  await writeFile(file, "preserve me");
  const info = await stat(root, { bigint: true });
  const handle = await openDirectoryHandle(root, {
    dev: info.dev,
    ino: info.ino,
  });

  expect(handle).not.toBeNull();
  if (!handle) return;
  try {
    expect(
      await handle.unlink("replacement", { dev: info.dev, ino: info.ino }),
    ).toBe(false);
    expect(await readFile(file, "utf8")).toBe("preserve me");
  } finally {
    await handle.close();
  }
});

it("returns no capability for a missing or reparse-point parent", async () => {
  const root = await temporaryRoot();
  const target = join(root, "target");
  const missing = join(root, "missing");
  const link = join(root, "link");
  await mkdir(target);
  const identity = await stat(target, { bigint: true });

  await expect(
    openDirectoryHandle(missing, { dev: identity.dev, ino: identity.ino }),
  ).resolves.toBeNull();

  await symlink(
    target,
    link,
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(
    openDirectoryHandle(link, { dev: identity.dev, ino: identity.ino }),
  ).resolves.toBeNull();
});
