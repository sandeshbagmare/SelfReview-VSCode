import { existsSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import {
  StorePersistenceError,
  type StoreDirectoryHandle,
  type StoreIdentity,
} from "./persistence";

interface NativeDirectoryHandle {
  unlink(name: string, dev: bigint, ino: bigint): boolean;
  close(): void;
}

interface NativeCleanupModule {
  openDirectory(
    path: string,
    dev: bigint,
    ino: bigint,
  ): NativeDirectoryHandle | null;
}

let loaded: NativeCleanupModule | undefined;

function binaryPath(): string {
  const relative = join(
    "native",
    "prebuilds",
    `${process.platform}-${process.arch}`,
    "store_cleanup.node",
  );
  const candidates = [
    typeof __dirname === "string" ? resolve(__dirname, "..", relative) : "",
    typeof __dirname === "string" && basename(dirname(__dirname)) === "src"
      ? resolve(__dirname, "..", "..", relative)
      : "",
  ].filter((candidate) => candidate.length > 0);
  const candidate = candidates.find((path) => existsSync(path));
  if (!candidate)
    throw new StorePersistenceError({
      code: "ioFailure",
      messageKey: "store.nativeCleanupUnavailable",
      retryable: true,
    });
  return candidate;
}

function nativeModule(): NativeCleanupModule {
  if (!loaded) {
    try {
      loaded = require(binaryPath()) as NativeCleanupModule;
    } catch {
      throw new StorePersistenceError({
        code: "ioFailure",
        messageKey: "store.nativeCleanupUnavailable",
        retryable: true,
      });
    }
  }
  return loaded;
}

/** Opens the native retained directory capability used for safe cleanup. */
export async function openDirectoryHandle(
  path: string,
  identity: StoreIdentity,
): Promise<StoreDirectoryHandle | null> {
  const handle = nativeModule().openDirectory(path, identity.dev, identity.ino);
  if (!handle) return null;
  return {
    unlink: async (name, fileIdentity) =>
      handle.unlink(name, fileIdentity.dev, fileIdentity.ino),
    close: async () => {
      handle.close();
    },
  };
}
