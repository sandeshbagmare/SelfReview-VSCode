import * as fs from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { getSystemErrorMap } from "node:util";
import type { ReviewDocument } from "../shared/review";
import type { ReviewError } from "../shared/result";
import { parseReviewDocument } from "./schema";
import { canonicalJson, fingerprint, isUuid } from "./operations/canonical";

/** Filesystem effects used by the repository-scoped persistence boundary. */
export interface StoreIdentity {
  readonly dev: bigint;
  readonly ino: bigint;
}

export interface StoreDirectoryHandle {
  unlink(name: string, identity: StoreIdentity): Promise<boolean>;
  close(): Promise<void>;
}

export type StoreFileSystem = Pick<
  typeof fs,
  "open" | "mkdir" | "rename" | "unlink" | "lstat"
> & {
  readonly openDirectoryHandle?: (
    path: string,
    identity: StoreIdentity,
  ) => Promise<StoreDirectoryHandle | null>;
};

const MAX_BYTES = 16 * 1024 * 1024;
const nativeErrorCodes = new Set(
  [...getSystemErrorMap().values()].map(([name]) => name),
);
const ioError = (): ReviewError => ({
  code: "ioFailure",
  messageKey: "store.ioFailure",
  retryable: true,
});
const code = (value: unknown): string | undefined =>
  value !== null &&
  typeof value === "object" &&
  "code" in value &&
  typeof value.code === "string"
    ? value.code
    : undefined;

export class StorePersistenceError extends Error {
  constructor(readonly reviewError: ReviewError) {
    super(reviewError.messageKey);
  }
}

export const persistenceError = (value: unknown): ReviewError | undefined =>
  value instanceof StorePersistenceError
    ? value.reviewError
    : nativeErrorCodes.has(code(value) ?? "")
      ? ioError()
      : undefined;
const fail = (error: ReviewError): never => {
  throw new StorePersistenceError(error);
};

export interface StoredDocument {
  readonly document: ReviewDocument;
  readonly bytes: Buffer;
  readonly fingerprint: string;
}

export interface PersistenceOptions {
  readonly repositoryRoot: string;
  readonly createId: () => string;
  readonly filesystem?: StoreFileSystem;
}

/** Owns bounded file effects; no request-controlled string becomes a filesystem path. */
export class FilePersistence {
  private readonly filesystem: StoreFileSystem;
  private readonly directory: string;
  private readonly archiveFingerprints = new Map<string, string>();
  private pending?: {
    candidate: StoredDocument;
    previous: string | null;
    previousRecovery: string | null;
    lastAcceptedRevision: number;
  };
  private ownedLock?: { path: string; token: Buffer };

  constructor(private readonly options: PersistenceOptions) {
    this.filesystem = options.filesystem ?? fs;
    this.directory = join(options.repositoryRoot, ".selfreview");
  }

  private token(): string {
    const id = this.options.createId();
    if (!isUuid(id))
      return fail({
        code: "invalidInput",
        messageKey: "store.invalidGeneratedId",
        retryable: false,
      });
    return id;
  }

  private async directories(path: string, create = false): Promise<void> {
    const subpath = relative(this.directory, dirname(path));
    if (subpath.startsWith("..") || subpath.split(sep).includes(".."))
      return fail({
        code: "notAllowed",
        messageKey: "store.unsafePath",
        retryable: false,
      });
    const paths = [this.directory];
    if (subpath)
      for (const part of subpath.split(sep))
        paths.push(join(paths[paths.length - 1]!, part));
    for (const directory of paths) {
      try {
        const info = await this.filesystem.lstat(directory);
        if (!info.isDirectory() || info.isSymbolicLink())
          return fail({
            code: "notAllowed",
            messageKey: "store.unsafePath",
            retryable: false,
          });
      } catch (error) {
        if (code(error) !== "ENOENT" || !create) throw error;
        try {
          await this.filesystem.mkdir(directory);
        } catch (mkdirError) {
          if (code(mkdirError) !== "EEXIST") throw mkdirError;
        }
        const info = await this.filesystem.lstat(directory);
        if (!info.isDirectory() || info.isSymbolicLink())
          return fail({
            code: "notAllowed",
            messageKey: "store.unsafePath",
            retryable: false,
          });
      }
    }
  }

  private async read(path: string): Promise<Buffer | null> {
    try {
      await this.directories(path);
      const info = await this.filesystem.lstat(path);
      if (!info.isFile() || info.isSymbolicLink())
        return fail({
          code: "notAllowed",
          messageKey: "store.unsafePath",
          retryable: false,
        });
      const handle = await this.filesystem.open(
        path,
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
      );
      try {
        const opened = await handle.stat();
        if (!opened.isFile())
          return fail({
            code: "notAllowed",
            messageKey: "store.unsafePath",
            retryable: false,
          });
        if (opened.size > MAX_BYTES)
          return fail({
            code: "sizeLimit",
            messageKey: "store.sizeLimit",
            retryable: false,
          });
        const chunks: Buffer[] = [];
        let total = 0;
        while (total <= MAX_BYTES) {
          const chunk = Buffer.alloc(
            Math.min(64 * 1024, MAX_BYTES + 1 - total),
          );
          const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
          if (!bytesRead) return Buffer.concat(chunks, total);
          total += bytesRead;
          if (total > MAX_BYTES)
            return fail({
              code: "sizeLimit",
              messageKey: "store.sizeLimit",
              retryable: false,
            });
          chunks.push(chunk.subarray(0, bytesRead));
        }
        return fail({
          code: "sizeLimit",
          messageKey: "store.sizeLimit",
          retryable: false,
        });
      } finally {
        await handle.close();
      }
    } catch (error) {
      if (code(error) === "ENOENT") return null;
      throw error;
    }
  }

  private parse(bytes: Buffer): StoredDocument {
    let value: unknown;
    try {
      value = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      );
    } catch {
      return fail({
        code: "corruptStore",
        messageKey: "store.invalidJson",
        retryable: false,
      });
    }
    const result = parseReviewDocument(value);
    if (!result.ok)
      return fail({
        ...result.error,
        ...(result.error.code === "invalidInput"
          ? { code: "corruptStore" as const }
          : {}),
      });
    return { document: result.value, bytes, fingerprint: fingerprint(bytes) };
  }

  async readActive(): Promise<StoredDocument | null> {
    const bytes = await this.read(join(this.directory, "review.json"));
    return bytes === null ? null : this.parse(bytes);
  }

  async readLegacy(): Promise<unknown | null> {
    const bytes = await this.read(join(this.directory, "comments.json"));
    if (bytes === null) return null;
    try {
      const value: unknown = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      );
      if (value === null)
        return fail({
          code: "corruptStore",
          messageKey: "store.invalidLegacy",
          retryable: false,
        });
      return value;
    } catch {
      return fail({
        code: "corruptStore",
        messageKey: "store.invalidLegacy",
        retryable: false,
      });
    }
  }

  private sessionPath(folder: "sessions" | "recovery", id: string): string {
    if (!isUuid(id))
      return fail({
        code: "notAllowed",
        messageKey: "store.unsafeSessionId",
        retryable: false,
      });
    return join(this.directory, folder, `${id}.json`);
  }

  async readSession(id: string): Promise<StoredDocument | null> {
    const bytes = await this.read(this.sessionPath("sessions", id));
    if (bytes === null) return null;
    const expected = this.archiveFingerprints.get(id);
    if (expected !== undefined && fingerprint(bytes) !== expected)
      return fail({
        code: "revisionConflict",
        messageKey: "store.archiveConflict",
        retryable: false,
      });
    return this.parse(bytes);
  }

  async archive(stored: StoredDocument): Promise<void> {
    const path = this.sessionPath("sessions", stored.document.id);
    const existing = await this.read(path);
    const actual = existing === null ? null : fingerprint(existing);
    const expected = this.archiveFingerprints.get(stored.document.id);
    if (expected !== undefined && actual !== expected)
      return fail({
        code: "revisionConflict",
        messageKey: "store.archiveConflict",
        retryable: false,
      });
    if (existing !== null) {
      const previous = this.parse(existing).document;
      if (
        previous.id !== stored.document.id ||
        previous.repositoryId !== stored.document.repositoryId
      )
        return fail({
          code: "revisionConflict",
          messageKey: "store.archiveConflict",
          retryable: false,
        });
      if (canonicalJson(previous) === canonicalJson(stored.document)) {
        this.archiveFingerprints.set(stored.document.id, actual!);
        return;
      }
      if (expected === undefined)
        return fail({
          code: "revisionConflict",
          messageKey: "store.archiveConflict",
          retryable: false,
        });
    }
    const temp = `${path}.${this.token()}.tmp`;
    const owned: string[] = [];
    try {
      await this.writeExclusive(temp, stored.bytes, owned);
      const recheck = await this.read(path);
      if ((recheck === null ? null : fingerprint(recheck)) !== actual)
        return fail({
          code: "revisionConflict",
          messageKey: "store.archiveConflict",
          retryable: false,
        });
      await this.filesystem.rename(temp, path);
      await this.syncDirectory(dirname(path));
      const verified = await this.read(path);
      if (!verified || fingerprint(verified) !== stored.fingerprint)
        throw new StorePersistenceError(ioError());
      this.archiveFingerprints.set(stored.document.id, stored.fingerprint);
    } finally {
      for (const path of owned) {
        try {
          await this.filesystem.unlink(path);
        } catch (error) {
          if (code(error) !== "ENOENT") throw error;
        }
      }
    }
  }

  async activate(
    target: StoredDocument,
    accepted: StoredDocument,
  ): Promise<StoredDocument> {
    const recovery = await this.read(
      this.sessionPath("recovery", target.document.id),
    );
    if (
      recovery !== null &&
      canonicalJson(this.parse(recovery).document) !==
        canonicalJson(target.document)
    )
      return fail({
        code: "corruptStore",
        messageKey: "store.recoveryMismatch",
        retryable: false,
      });
    await this.archive(accepted);
    this.archiveFingerprints.set(target.document.id, target.fingerprint);
    return this.commit(
      target.document,
      accepted.fingerprint,
      accepted.document.revision,
      recovery === null ? null : fingerprint(recovery),
    );
  }

  async verifyRecovery(active: StoredDocument): Promise<void> {
    const recovery = await this.read(
      this.sessionPath("recovery", active.document.id),
    );
    if (recovery === null || fingerprint(recovery) !== active.fingerprint)
      return fail({
        code: "corruptStore",
        messageKey: "store.recoveryMismatch",
        retryable: false,
      });
  }

  async withLock<T>(action: () => Promise<T>): Promise<T> {
    const path = join(this.directory, "review.lock");
    const token = Buffer.from(this.token());
    await this.directories(path, true);
    let handle;
    try {
      handle = await this.filesystem.open(path, "wx", 0o600);
    } catch (error) {
      if (code(error) === "EEXIST")
        return fail({
          code: "revisionConflict",
          messageKey: "store.locked",
          retryable: true,
        });
      throw error;
    }
    this.ownedLock = { path, token };
    let result: T;
    let initializing = true;
    let identity: { dev: number; ino: number } | undefined;
    try {
      const opened = await handle.stat();
      identity = { dev: opened.dev, ino: opened.ino };
      await this.writeHandle(handle, token);
      await handle.sync();
      await handle.close();
      handle = undefined;
      initializing = false;
      result = await action();
    } finally {
      if (handle) await handle.close();
      const owned = await this.read(path);
      let partialOwned = false;
      if (
        initializing &&
        identity &&
        owned &&
        owned.length < token.length &&
        token.subarray(0, owned.length).equals(owned)
      ) {
        const current = await this.filesystem.lstat(path);
        partialOwned =
          !current.isSymbolicLink() &&
          current.dev === identity.dev &&
          current.ino === identity.ino;
      }
      if (owned?.equals(token) || partialOwned) {
        await this.filesystem.unlink(path);
        this.ownedLock = undefined;
      }
    }
    this.pending = undefined;
    return result;
  }

  private async writeHandle(
    handle: fs.FileHandle,
    bytes: Buffer,
  ): Promise<void> {
    let written = 0;
    while (written < bytes.length) {
      const result = await handle.write(
        bytes,
        written,
        bytes.length - written,
        null,
      );
      if (
        result.bytesWritten <= 0 ||
        result.bytesWritten > bytes.length - written
      )
        throw new StorePersistenceError(ioError());
      written += result.bytesWritten;
    }
  }

  private async writeExclusive(
    path: string,
    bytes: Buffer,
    owned?: string[],
  ): Promise<void> {
    await this.directories(path, true);
    const handle = await this.filesystem.open(path, "wx", 0o600);
    owned?.push(path);
    try {
      await this.writeHandle(handle, bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
  }

  private async syncDirectory(directory: string): Promise<void> {
    let handle;
    try {
      handle = await this.filesystem.open(directory, "r");
      await handle.sync();
    } catch (error) {
      if (!(process.platform === "win32" && code(error) === "EPERM"))
        throw error;
    } finally {
      if (handle) await handle.close();
    }
  }

  uncertainError(): ReviewError | undefined {
    const pending = this.pending;
    return pending
      ? {
          code: "ioFailure",
          messageKey: "store.commitUncertain",
          retryable: false,
          details: {
            outcome: "unknown",
            sessionId: pending.candidate.document.id,
            lastAcceptedRevision: pending.lastAcceptedRevision,
            candidateRevision: pending.candidate.document.revision,
          },
        }
      : undefined;
  }

  /** Reconciles only this process's retained transaction, never a guessed crash outcome. */
  async reconcile(): Promise<StoredDocument> {
    const pending = this.pending;
    if (!pending) throw new Error("store.noPendingCommit");
    const uncertain = () => fail(this.uncertainError()!);
    const lock = this.ownedLock;
    if (lock) {
      const bytes = await this.read(lock.path);
      if (bytes !== null) {
        if (!bytes.equals(lock.token)) return uncertain();
        await this.filesystem.unlink(lock.path);
      }
      this.ownedLock = undefined;
    }
    return this.withLock(async () => {
      const active = await this.readActive();
      if (!active) return uncertain();
      const recoveryPath = this.sessionPath(
        "recovery",
        pending.candidate.document.id,
      );
      const recovery = await this.read(recoveryPath);
      const recoveryHash = recovery === null ? null : fingerprint(recovery);
      if (active.fingerprint === pending.previous) {
        await this.verifyRecovery(active);
        return active;
      }
      if (
        active.fingerprint !== pending.candidate.fingerprint ||
        (recoveryHash !== pending.previousRecovery &&
          recoveryHash !== pending.candidate.fingerprint)
      )
        return uncertain();
      if (recoveryHash !== pending.candidate.fingerprint) {
        const temp = `${recoveryPath}.${this.token()}.reconcile`;
        await this.writeExclusive(temp, pending.candidate.bytes);
        const recheck = await this.readActive();
        const recoveryRecheck = await this.read(recoveryPath);
        if (
          recheck?.fingerprint !== pending.candidate.fingerprint ||
          (recoveryRecheck === null ? null : fingerprint(recoveryRecheck)) !==
            recoveryHash
        )
          return uncertain();
        await this.filesystem.rename(temp, recoveryPath);
        await this.syncDirectory(dirname(recoveryPath));
      }
      const verified = await this.readActive();
      if (verified?.fingerprint !== pending.candidate.fingerprint)
        return uncertain();
      await this.verifyRecovery(verified);
      return verified;
    });
  }

  /** Stages both files before replacement; acknowledges only a verified active/recovery pair. */
  async commit(
    document: ReviewDocument,
    expected: string | null,
    lastAcceptedRevision: number,
    recoveryExpected = expected,
  ): Promise<StoredDocument> {
    const parsed = parseReviewDocument(document);
    if (!parsed.ok) return fail(parsed.error);
    const bytes = Buffer.from(
      JSON.stringify(parsed.value, null, 2) + "\n",
      "utf8",
    );
    if (bytes.length > MAX_BYTES)
      return fail({
        code: "sizeLimit",
        messageKey: "store.sizeLimit",
        retryable: false,
      });
    const candidate = {
      document: parsed.value,
      bytes,
      fingerprint: fingerprint(bytes),
    };
    const activePath = join(this.directory, "review.json");
    const recoveryPath = this.sessionPath("recovery", document.id);
    const activeBytes = await this.read(activePath);
    if ((activeBytes === null ? null : fingerprint(activeBytes)) !== expected)
      return fail({
        code: "revisionConflict",
        messageKey: "store.externalChange",
        retryable: false,
      });
    const recoveryBytes = await this.read(recoveryPath);
    if (
      (recoveryBytes === null ? null : fingerprint(recoveryBytes)) !==
      recoveryExpected
    )
      return fail({
        code: "corruptStore",
        messageKey: "store.recoveryMismatch",
        retryable: false,
      });
    const token = this.token();
    const activeTemp = `${activePath}.${token}.tmp`;
    const recoveryTemp = `${recoveryPath}.${token}.tmp`;
    const owned: string[] = [];
    let attempted = false;
    try {
      await this.writeExclusive(activeTemp, bytes, owned);
      await this.writeExclusive(recoveryTemp, bytes, owned);
      if (recoveryBytes !== null)
        await this.writeExclusive(
          `${recoveryPath}.${token}.previous`,
          recoveryBytes,
        );
      const recoveryPreflight = await this.read(recoveryPath);
      if (
        (recoveryPreflight === null ? null : fingerprint(recoveryPreflight)) !==
        recoveryExpected
      )
        return fail({
          code: "corruptStore",
          messageKey: "store.recoveryMismatch",
          retryable: false,
        });
      const preflight = await this.read(activePath);
      if ((preflight === null ? null : fingerprint(preflight)) !== expected)
        return fail({
          code: "revisionConflict",
          messageKey: "store.externalChange",
          retryable: false,
        });
      attempted = true;
      this.pending = {
        candidate,
        previous: expected,
        previousRecovery: recoveryExpected,
        lastAcceptedRevision,
      };
      await this.filesystem.rename(activeTemp, activePath);
      await this.filesystem.rename(recoveryTemp, recoveryPath);
      await this.syncDirectory(this.directory);
      await this.syncDirectory(dirname(recoveryPath));
      const verified = await this.readActive();
      if (!verified || verified.fingerprint !== candidate.fingerprint)
        throw new Error("store.verifyFailed");
      await this.verifyRecovery(verified);
      return verified;
    } catch (error) {
      if (attempted) return fail(this.uncertainError()!);
      throw error;
    } finally {
      if (!attempted || !this.pending)
        for (const path of owned) {
          try {
            await this.filesystem.unlink(path);
          } catch (error) {
            if (code(error) !== "ENOENT") throw error;
          }
        }
    }
  }
}
