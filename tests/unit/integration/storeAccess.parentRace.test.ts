import * as fs from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createStoreAccess } from "../../../src/panel/storeAccess";
import { StorePersistenceError } from "../../../src/store/persistence";
import { document, fixture } from "../../fixtures/comments-store";
import { nativeBoundary } from "../../fixtures/integration/storeAccess";

it("denies owned-file cleanup if .selfreview is replaced at native unlink", async () => {
  const base = await fixture(document());
  let allowed = true;
  const io = nativeBoundary(base.root, () => allowed);
  const access = createStoreAccess(base.root, io.filesystem, () => allowed);
  const lock = join(base.directory, "review.lock");
  const outside = join(base.root, "outside");
  const outsideLock = join(outside, "review.lock");
  const displaced = join(base.root, ".selfreview-original");
  let movedStore = false;
  let linkedStore = false;
  let swapped = false;

  try {
    await fs.mkdir(outside);
    await fs.writeFile(outsideLock, "outside sentinel");
    const owned = await access.open(lock, "wx", 0o600);
    await owned.close();

    io.script.before = async (effect) => {
      if (swapped || effect.method !== "unlink" || effect.path !== lock) return;
      await fs.rename(base.directory, displaced);
      movedStore = true;
      await fs.symlink(
        outside,
        base.directory,
        process.platform === "win32" ? "junction" : "dir",
      );
      linkedStore = true;
      swapped = true;
    };

    const outcome = await access.unlink(lock).then(
      () => ({ kind: "resolved" as const }),
      (error: unknown) => ({ kind: "rejected" as const, error }),
    );
    const outsideAfter = await fs.readFile(outsideLock, "utf8").then(
      (content) => ({ kind: "file" as const, content }),
      (error: NodeJS.ErrnoException) => ({
        kind: "error" as const,
        code: error.code,
      }),
    );

    expect(swapped).toBe(true);
    expect.soft(outcome).toMatchObject({
      kind: "rejected",
      error: {
        reviewError: {
          code: "notAllowed",
          messageKey: "review.contextChanged",
          retryable: false,
        },
      },
    });
    if (outcome.kind === "rejected") {
      expect.soft(outcome.error).toBeInstanceOf(StorePersistenceError);
      if (outcome.error instanceof StorePersistenceError)
        expect.soft(outcome.error.reviewError).toEqual({
          code: "notAllowed",
          messageKey: "review.contextChanged",
          retryable: false,
        });
    }
    expect.soft(outsideAfter).toEqual({
      kind: "file",
      content: "outside sentinel",
    });
  } finally {
    io.script.before = undefined;
    await io.closeAll();
    try {
      if (linkedStore) {
        if (process.platform === "win32") await fs.rmdir(base.directory);
        else await fs.unlink(base.directory);
      }
    } finally {
      try {
        if (movedStore) await fs.rename(displaced, base.directory);
      } finally {
        allowed = false;
        await base.cleanup();
      }
    }
  }
});
