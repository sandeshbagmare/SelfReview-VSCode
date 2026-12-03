import { existsSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

/** Native device/inode pair; never coerce either component to a JS number. */
export interface NativeStoreIdentity {
  readonly dev: bigint;
  readonly ino: bigint;
}

/** A bounded read of a retained regular file, not an immutable inode snapshot. */
export interface NativeStoreRead {
  readonly identity: NativeStoreIdentity;
  readonly bytes: Buffer;
}

/** Read and flush access only. Closing does not imply a durability barrier. */
export interface NativeStoreReadFile {
  readonly identity: NativeStoreIdentity;
  read(limit: number): Promise<NativeStoreRead>;
  sync(): Promise<void>;
  close(): Promise<void>;
}

/** Only an exclusively created file receives these append-only write methods. */
export interface NativeStoreOwnedFile extends NativeStoreReadFile {
  /** First write to an empty owned file only; never truncates or replaces. */
  writeAll(bytes: Buffer): Promise<void>;
  /** Appends all bytes, or poisons further writes on an uncertain outcome. */
  append(bytes: Buffer): Promise<void>;
}

/** Retained capability. No delete, replace, path fallback or implicit fsync. */
export interface NativeStoreDirectory {
  readonly identity: NativeStoreIdentity;
  openChild(
    name: string,
    expected: NativeStoreIdentity,
  ): Promise<NativeStoreDirectory>;
  /** POSIX mkdir/open are separate; the identity describes the opened child. */
  createChild(name: string): Promise<NativeStoreDirectory>;
  createExclusive(name: string): Promise<NativeStoreOwnedFile>;
  readNoFollow(
    name: string,
    limit: number,
  ): Promise<NativeStoreRead & { readonly file: NativeStoreReadFile }>;
  /** Returns the post-move identity. Reopen and verify bytes before trusting it. */
  moveNoReplace(
    sourceName: string,
    target: NativeStoreDirectory,
    targetName: string,
  ): Promise<NativeStoreIdentity>;
  /** Full bounded scan (1–4096 entries); overflow fails, never returns a prefix. */
  entries(limit: number): Promise<readonly string[]>;
  syncNamespace(): Promise<void>;
  /** Explicit close revokes this directory and operations on its descendants. */
  close(): Promise<void>;
}

interface NativeErrorDetails {
  readonly code: string;
  readonly operation: string;
  /** The requested syscall/write completed; this does not mean it is durable. */
  readonly applied: boolean;
  /** True also for effective-then-error outcomes; never assume false rollback. */
  readonly mayHaveApplied: boolean;
  readonly nativeCode?: number;
  readonly bytesWritten?: number;
  readonly sourceIdentity?: NativeStoreIdentity;
}

/** Private persistence-boundary error, not a user-visible ReviewError. */
export class NativeSafeWriteError extends Error implements NativeErrorDetails {
  readonly code: string;
  readonly operation: string;
  readonly applied: boolean;
  readonly mayHaveApplied: boolean;
  readonly nativeCode?: number;
  readonly bytesWritten?: number;
  readonly sourceIdentity?: NativeStoreIdentity;

  constructor(details: NativeErrorDetails) {
    super(`store native operation failed: ${details.operation}`);
    this.name = "NativeSafeWriteError";
    this.code = details.code;
    this.operation = details.operation;
    this.applied = details.applied;
    this.mayHaveApplied = details.mayHaveApplied || details.applied;
    this.nativeCode = details.nativeCode;
    this.bytesWritten = details.bytesWritten;
    this.sourceIdentity = details.sourceIdentity;
  }
}

interface RawReadFile {
  readonly identity: NativeStoreIdentity;
  read(limit: number): NativeStoreRead;
  sync(): void;
  close(): void;
}

interface RawOwnedFile extends RawReadFile {
  writeAll(bytes: Buffer): void;
  append(bytes: Buffer): void;
}

interface RawDirectory {
  readonly identity: NativeStoreIdentity;
  openChild(name: string, dev: bigint, ino: bigint): RawDirectory;
  createChild(name: string): RawDirectory;
  createExclusive(name: string): RawOwnedFile;
  readNoFollow(
    name: string,
    limit: number,
  ): NativeStoreRead & { readonly file: RawReadFile };
  moveNoReplace(
    sourceName: string,
    target: RawDirectory,
    targetName: string,
  ): NativeStoreIdentity;
  entries(limit: number): string[];
  syncNamespace(): void;
  close(): void;
}

interface NativeStoreBinding {
  openDirectory(
    path: string,
    dev: bigint,
    ino: bigint,
  ): {
    unlink(name: string, dev: bigint, ino: bigint): boolean;
    close(): void;
  } | null;
  openSafeDirectory?: (path: string, dev: bigint, ino: bigint) => RawDirectory;
}

let loaded: NativeStoreBinding | undefined;

/** @internal Shared loader for the legacy cleanup and safe-write exports. */
export function getNativeStoreBinding(): NativeStoreBinding {
  if (loaded) return loaded;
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
  try {
    const path = candidates.find((candidate) => existsSync(candidate));
    if (!path) throw new Error("native binary unavailable");
    loaded = require(path) as NativeStoreBinding;
    return loaded;
  } catch {
    throw new NativeSafeWriteError({
      code: "ENOTSUP",
      operation: "loadNativeStore",
      applied: false,
      mayHaveApplied: false,
    });
  }
}

function invoke<T>(operation: string, mutation: boolean, action: () => T): T {
  try {
    return action();
  } catch (error: unknown) {
    if (error instanceof NativeSafeWriteError) throw error;
    const details =
      error !== null && typeof error === "object"
        ? (error as Partial<NativeErrorDetails>)
        : undefined;
    throw new NativeSafeWriteError({
      code: typeof details?.code === "string" ? details.code : "EIO",
      operation:
        typeof details?.operation === "string" ? details.operation : operation,
      applied: details?.applied === true,
      mayHaveApplied:
        typeof details?.mayHaveApplied === "boolean"
          ? details.mayHaveApplied
          : mutation,
      nativeCode: details?.nativeCode,
      bytesWritten: details?.bytesWritten,
      sourceIdentity: details?.sourceIdentity,
    });
  }
}

const identity = (value: NativeStoreIdentity): NativeStoreIdentity =>
  Object.freeze({ dev: value.dev, ino: value.ino });

class ReadFile implements NativeStoreReadFile {
  readonly identity: NativeStoreIdentity;

  constructor(protected readonly raw: RawReadFile) {
    this.identity = identity(raw.identity);
  }

  async read(limit: number): Promise<NativeStoreRead> {
    return invoke("read", false, () => this.raw.read(limit));
  }

  async sync(): Promise<void> {
    invoke("sync", true, () => this.raw.sync());
  }

  async close(): Promise<void> {
    invoke("close", true, () => this.raw.close());
  }
}

class OwnedFile extends ReadFile implements NativeStoreOwnedFile {
  constructor(private readonly owned: RawOwnedFile) {
    super(owned);
  }

  async writeAll(bytes: Buffer): Promise<void> {
    invoke("writeAll", true, () => this.owned.writeAll(bytes));
  }

  async append(bytes: Buffer): Promise<void> {
    invoke("append", true, () => this.owned.append(bytes));
  }
}

class Directory implements NativeStoreDirectory {
  readonly identity: NativeStoreIdentity;

  constructor(private readonly raw: RawDirectory) {
    this.identity = identity(raw.identity);
  }

  async openChild(
    name: string,
    expected: NativeStoreIdentity,
  ): Promise<NativeStoreDirectory> {
    return invoke(
      "openChild",
      false,
      () => new Directory(this.raw.openChild(name, expected.dev, expected.ino)),
    );
  }

  async createChild(name: string): Promise<NativeStoreDirectory> {
    return invoke(
      "createChild",
      true,
      () => new Directory(this.raw.createChild(name)),
    );
  }

  async createExclusive(name: string): Promise<NativeStoreOwnedFile> {
    return invoke(
      "createExclusive",
      true,
      () => new OwnedFile(this.raw.createExclusive(name)),
    );
  }

  async readNoFollow(
    name: string,
    limit: number,
  ): Promise<NativeStoreRead & { readonly file: NativeStoreReadFile }> {
    return invoke("readNoFollow", false, () => {
      const result = this.raw.readNoFollow(name, limit);
      return { ...result, file: new ReadFile(result.file) };
    });
  }

  async moveNoReplace(
    sourceName: string,
    target: NativeStoreDirectory,
    targetName: string,
  ): Promise<NativeStoreIdentity> {
    if (!(target instanceof Directory))
      throw new NativeSafeWriteError({
        code: "EINVAL",
        operation: "moveNoReplace",
        applied: false,
        mayHaveApplied: false,
      });
    return invoke("moveNoReplace", true, () =>
      identity(this.raw.moveNoReplace(sourceName, target.raw, targetName)),
    );
  }

  async entries(limit: number): Promise<readonly string[]> {
    return invoke("entries", false, () => this.raw.entries(limit));
  }

  async syncNamespace(): Promise<void> {
    invoke("syncNamespace", true, () => this.raw.syncNamespace());
  }

  async close(): Promise<void> {
    invoke("close", true, () => this.raw.close());
  }
}

/**
 * Pins the expected repository identity. Only this bootstrap accepts a path.
 * Promise methods execute synchronous native I/O on the calling thread; there
 * is no worker dispatch, raw-fs fallback, implicit retry or automatic cleanup.
 */
export async function openNativeSafeDirectory(
  path: string,
  expected: NativeStoreIdentity,
): Promise<NativeStoreDirectory> {
  return invoke("openSafeDirectory", false, () => {
    const binding = getNativeStoreBinding();
    if (!binding.openSafeDirectory)
      throw new NativeSafeWriteError({
        code: "ENOTSUP",
        operation: "openSafeDirectory",
        applied: false,
        mayHaveApplied: false,
      });
    return new Directory(
      binding.openSafeDirectory(path, expected.dev, expected.ino),
    );
  });
}
