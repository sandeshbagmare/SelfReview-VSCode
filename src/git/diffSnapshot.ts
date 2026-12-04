import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readlink,
  stat,
  realpath,
  rm,
  writeFile,
  utimes,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, sep, win32 } from "node:path";
import type {
  DiffDocument,
  DiffFileSummary,
  DiffFileStatus,
  NormalizedFilePatch,
} from "../shared/diff";
import type { DiffOptions, FileId, Oid, SnapshotId } from "../shared/git";
import { isLocalReviewData } from "./reviewMetadata";
import { checkSelectedRefs, type ScopeResolution } from "./scopes";
import {
  oidPattern,
  readHead,
  type RegisteredRepository,
} from "./repositories";
import {
  decode,
  copyBytes,
  payloadContext,
  failure,
  GitReadFailure,
  runGit,
  readTogether,
  type CaptureStorage,
  type GitCommand,
  type GitRunOutput,
  type GitRunner,
} from "./runner";

const FILE_LIMIT = 8 * 1024 * 1024;
const CAPTURE_LIMIT = 64 * 1024 * 1024;
const DIFF_PATH_LIMIT = 16 * 1024;
export interface CapturedFile {
  readonly patch: Omit<NormalizedFilePatch, "patchText">;
  readonly patchBytes: Uint8Array;
  readonly oldBytes?: Uint8Array;
  readonly newBytes?: Uint8Array;
  readonly gitlink: boolean;
}
export interface CapturedSnapshot {
  readonly document: DiffDocument;
  readonly files: ReadonlyMap<FileId, CapturedFile>;
  readonly bytes: number;
}
interface Entry {
  readonly mode: string;
  readonly oid: string;
  readonly path: string;
}
interface RawFile {
  readonly oldMode: string;
  readonly newMode: string;
  readonly oldOid: string;
  readonly newOid: string;
  readonly oldPath?: string;
  readonly newPath?: string;
  readonly status: DiffFileStatus;
}
interface DiffBatch {
  readonly files: readonly RawFile[];
  readonly paths: readonly string[];
}
const digest = (data: string | Uint8Array) =>
  createHash("sha256").update(data).digest("hex");
const metadataFailure = () =>
  new GitReadFailure(failure("gitFailure", "git.invalidMetadata"));
function nul(bytes: Uint8Array): string[] {
  const text = decode(bytes);
  if (text && !text.endsWith("\0")) throw metadataFailure();
  return text ? text.slice(0, -1).split("\0") : [];
}
function validPath(path: string): string {
  if (
    !path ||
    path.includes("\0") ||
    isAbsolute(path) ||
    win32.isAbsolute(path) ||
    path.split("/").some((part) => !part || part === "." || part === "..") ||
    (process.platform === "win32" && /[\\:]/.test(path))
  )
    throw new GitReadFailure(failure("notAllowed", "git.unsupportedPath"));
  return path;
}
function isReviewFile(file: RawFile): boolean {
  return [file.oldPath, file.newPath].every(
    (path) => path === undefined || !isLocalReviewData(path),
  );
}
function indexEntries(bytes: Uint8Array): Entry[] {
  return nul(bytes).map((record) => {
    const match =
      /^(\d{6}) ([0-9a-f]{40}|[0-9a-f]{64}) ([0-3])\t([\s\S]+)$/.exec(record);
    if (!match) throw metadataFailure();
    if (match[3] !== "0")
      throw new GitReadFailure(
        failure("gitFailure", "git.unmergedIndex", true),
      );
    return { mode: match[1]!, oid: match[2]!, path: validPath(match[4]!) };
  });
}
function rawFiles(bytes: Uint8Array): RawFile[] {
  const records = nul(bytes),
    files: RawFile[] = [];
  for (let i = 0; i < records.length;) {
    const match =
      /^:(\d{6}) (\d{6}) ([0-9a-f]{40}|[0-9a-f]{64}) ([0-9a-f]{40}|[0-9a-f]{64}) ([AMDT]|[RC]\d+)$/.exec(
        records[i++]!,
      );
    if (!match) throw metadataFailure();
    const first = validPath(records[i++] ?? "");
    const code = match[5]![0]!;
    const second =
      code === "R" || code === "C" ? validPath(records[i++] ?? "") : first;
    const status: DiffFileStatus = (
      {
        A: "added",
        M: "modified",
        D: "deleted",
        T: "typeChanged",
        R: "renamed",
        C: "copied",
      } as const
    )[code as "A" | "M" | "D" | "T" | "R" | "C"];
    files.push({
      oldMode: match[1]!,
      newMode: match[2]!,
      oldOid: match[3]!,
      newOid: match[4]!,
      ...(code !== "A" ? { oldPath: first } : {}),
      ...(code !== "D" ? { newPath: second } : {}),
      status,
    });
  }
  return files;
}
function diffBatches(files: readonly RawFile[]): DiffBatch[] {
  const roots = files.map((_, index) => index);
  const root = (index: number): number => {
    while (roots[index] !== index) {
      roots[index] = roots[roots[index]!]!;
      index = roots[index]!;
    }
    return index;
  };
  const owners = new Map<string, number>();
  files.forEach((file, index) => {
    for (const path of [file.oldPath, file.newPath]) {
      if (path === undefined) continue;
      const owner = owners.get(path);
      if (owner !== undefined) roots[root(index)] = root(owner);
      owners.set(path, index);
    }
  });
  // A literal ancestor selects descendants too; keep their whole pairs together.
  const selectors: { path: string; index: number }[] = [];
  for (const [path, index] of owners) {
    let slash = path.lastIndexOf("/");
    while (slash >= 0) {
      const owner = owners.get(path.slice(0, slash));
      if (owner !== undefined) {
        roots[root(index)] = root(owner);
        break;
      }
      slash = path.lastIndexOf("/", slash - 1);
    }
    if (slash < 0) selectors.push({ path, index });
  }
  const groups = new Map<number, { indices: number[]; paths: string[] }>();
  files.forEach((_, index) => {
    const key = root(index);
    if (!groups.has(key)) groups.set(key, { indices: [], paths: [] });
    groups.get(key)!.indices.push(index);
  });
  for (const { path, index } of selectors)
    groups.get(root(index))!.paths.push(path);
  const batches: DiffBatch[] = [];
  let indices: number[] = [],
    paths: string[] = [],
    size = 0;
  const flush = () => {
    if (!indices.length) return;
    batches.push({
      files: indices
        .sort((left, right) => left - right)
        .map((index) => files[index]!),
      paths,
    });
    indices = [];
    paths = [];
    size = 0;
  };
  for (const group of groups.values()) {
    // Bound UTF-8 bytes and worst-case Windows quoting, leaving runner headroom.
    const length = group.paths.reduce(
      (sum, path) => sum + 2 * Buffer.byteLength(path) + 4,
      0,
    );
    if (length > DIFF_PATH_LIMIT)
      throw new GitReadFailure(failure("notAllowed", "git.unsupportedPath"));
    if (size + length > DIFF_PATH_LIMIT) flush();
    for (const index of group.indices) indices.push(index);
    paths.push(...group.paths);
    size += length;
  }
  flush();
  return batches;
}
function numstats(bytes: Uint8Array, files: readonly RawFile[]) {
  const records = nul(bytes),
    stats: { additions: number; deletions: number; isBinary: boolean }[] = [];
  for (let i = 0; i < records.length;) {
    const match = /^(-|\d+)\t(-|\d+)\t([\s\S]*)$/.exec(records[i++]!);
    if (!match) throw metadataFailure();
    const oldPath = match[3] || records[i++],
      newPath = match[3] || records[i++];
    const file = files[stats.length];
    if (
      !file ||
      oldPath !== (file.oldPath ?? file.newPath) ||
      newPath !== (file.newPath ?? file.oldPath) ||
      (match[1] === "-") !== (match[2] === "-")
    )
      throw metadataFailure();
    const additions = match[1] === "-" ? 0 : Number(match[1]),
      deletions = match[2] === "-" ? 0 : Number(match[2]);
    if (!Number.isSafeInteger(additions) || !Number.isSafeInteger(deletions))
      throw metadataFailure();
    stats.push({ additions, deletions, isBinary: match[1] === "-" });
  }
  if (stats.length !== files.length) throw metadataFailure();
  return stats;
}
function patches(bytes: Uint8Array, count: number): Uint8Array[] {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const starts: number[] = [];
  if (buffer.subarray(0, 11).toString("ascii") === "diff --git ")
    starts.push(0);
  const needle = copyBytes("\ndiff --git ");
  let position = 0;
  while ((position = buffer.indexOf(needle, position)) !== -1) {
    starts.push(++position);
  }
  if (starts.length !== count) throw metadataFailure();
  return starts.map((start, index) => {
    const block = buffer.subarray(start, starts[index + 1] ?? buffer.length);
    const hunk = block.indexOf(copyBytes("\n@@ "));
    return hunk < 0 ? Buffer.alloc(0) : copyBytes(block.subarray(hunk + 1));
  });
}
async function boundedRead(
  handle: Awaited<ReturnType<typeof open>>,
  expectedSize: number,
): Promise<Buffer> {
  if (!Number.isSafeInteger(expectedSize) || expectedSize > FILE_LIMIT)
    throw new GitReadFailure(failure("sizeLimit", "git.fileLimit"));
  payloadContext.getStore()?.charge(expectedSize + 1);
  const bytes = Buffer.alloc(expectedSize + 1);
  let offset = 0;
  while (offset < bytes.length) {
    const read = await handle.read(
      bytes,
      offset,
      bytes.length - offset,
      offset,
    );
    if (!read.bytesRead) break;
    offset += read.bytesRead;
  }
  if (offset !== expectedSize)
    throw new GitReadFailure(failure("staleSnapshot", "git.fileChanged", true));
  return bytes.subarray(0, offset);
}
async function optionalRead(
  path: string,
  modified?: (value: number) => void,
): Promise<Buffer> {
  try {
    const handle = await open(path, "r");
    try {
      const stat = await handle.stat();
      modified?.(stat.mtimeMs);
      return await boundedRead(handle, stat.size);
    } finally {
      await handle.close();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return Buffer.alloc(0);
    throw error;
  }
}
async function rawFingerprint(
  runner: GitRunner,
  root: string,
  paths: readonly string[],
  tracked: ReadonlySet<string>,
  gitlinks: ReadonlySet<string>,
  signal?: AbortSignal,
): Promise<{ digest: string; allowed: string[]; removals: string[] }> {
  const records = new Array<string>(paths.length),
    allowed = new Set<string>(),
    removals = new Set<string>();
  const fingerprintRecord = (path: string, values: readonly unknown[]) => {
    payloadContext.getStore()?.charge(path.length * 12 + 1024);
    return JSON.stringify([path, ...values]);
  };
  let cursor = 0,
    total = 0;
  const scan = async (index: number) => {
    if (signal?.aborted)
      throw new GitReadFailure(failure("cancelled", "git.cancelled"));
    const path = validPath(paths[index]!),
      target = join(root, path);
    let skip = false;
    let parent = dirname(target);
    while (parent !== root) {
      const rel = relative(root, parent);
      if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel))
        throw new GitReadFailure(
          failure("notAllowed", "git.pathOutsideRepository"),
        );
      try {
        if ((await lstat(parent)).isSymbolicLink()) {
          skip = true;
          break;
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      parent = dirname(parent);
    }
    if (skip) {
      if (tracked.has(path))
        throw new GitReadFailure(
          failure("notAllowed", "git.pathOutsideRepository"),
        );
      records[index] = fingerprintRecord(path, ["untrackedLink"]);
      return;
    }
    try {
      const before = await lstat(target);
      if (before.isDirectory()) {
        if (gitlinks.has(path)) {
          const nested = await runGit(
            runner,
            target,
            "rev-parse",
            [
              "--show-toplevel",
              "--verify",
              "--end-of-options",
              "HEAD^{commit}",
            ],
            signal,
            true,
          );
          if (nested.exitCode !== 0)
            throw new GitReadFailure(
              failure("gitFailure", "git.submoduleUnavailable", true),
            );
          const [top, oid] = decode(nested.stdout).trimEnd().split("\n");
          const initialized =
            top && (await realpath(top)) === (await realpath(target));
          if (initialized && (!oid || !oidPattern.test(oid)))
            throw metadataFailure();
          if (
            initialized &&
            (
              await runGit(
                runner,
                target,
                "status",
                [
                  "--porcelain=v1",
                  "-z",
                  "--untracked-files=normal",
                  "--ignore-submodules=none",
                  "--",
                ],
                signal,
              )
            ).stdout.length
          )
            throw new GitReadFailure(
              failure("notAllowed", "git.submoduleDirty"),
            );
          records[index] = fingerprintRecord(path, [
            "gitlink",
            initialized ? oid : "uninitialized",
          ]);
          if (initialized) allowed.add(path);
        } else {
          records[index] = fingerprintRecord(path, [
            "directory",
            before.ino,
            before.mtimeMs,
            before.ctimeMs,
          ]);
          if (tracked.has(path)) removals.add(path);
        }
        return;
      }
      if (!before.isFile() && !before.isSymbolicLink()) {
        if (tracked.has(path))
          throw new GitReadFailure(
            failure("notAllowed", "git.unsupportedFileType"),
          );
        records[index] = fingerprintRecord(path, ["special"]);
        return;
      }
      if (before.isSymbolicLink() && !tracked.has(path)) {
        records[index] = fingerprintRecord(path, ["untrackedLink"]);
        return;
      }
      if (before.isSymbolicLink()) {
        try {
          if ((await stat(target)).isDirectory())
            throw new GitReadFailure(
              failure("notAllowed", "git.directoryLinkUnsupported"),
            );
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
      }
      if (before.size > FILE_LIMIT)
        throw new GitReadFailure(failure("sizeLimit", "git.fileLimit"));
      total += before.size;
      if (total > CAPTURE_LIMIT)
        throw new GitReadFailure(failure("sizeLimit", "git.captureLimit"));
      let contentDigest: string;
      if (before.isSymbolicLink()) {
        const allocation = payloadContext.getStore();
        allocation?.charge(256 * 1024);
        try {
          contentDigest = digest(copyBytes(await readlink(target)));
        } finally {
          allocation?.release(256 * 1024);
        }
      } else {
        const handle = await open(target, "r");
        try {
          const opened = await handle.stat();
          if (
            !opened.isFile() ||
            opened.ino !== before.ino ||
            opened.dev !== before.dev ||
            opened.size !== before.size
          )
            throw new GitReadFailure(
              failure("staleSnapshot", "git.worktreeChanged", true),
            );
          const scratch = Math.min(64 * 1024, before.size + 1),
            allocation = payloadContext.getStore();
          allocation?.charge(scratch);
          try {
            const hash = createHash("sha256"),
              buffer = Buffer.alloc(scratch);
            let offset = 0;
            while (offset <= before.size) {
              const read = await handle.read(
                buffer,
                0,
                Math.min(buffer.length, before.size + 1 - offset),
                offset,
              );
              if (!read.bytesRead) break;
              hash.update(buffer.subarray(0, read.bytesRead));
              offset += read.bytesRead;
            }
            if (offset !== before.size)
              throw new GitReadFailure(
                failure("staleSnapshot", "git.fileChanged", true),
              );
            contentDigest = hash.digest("hex");
          } finally {
            allocation?.release(scratch);
          }
        } finally {
          await handle.close();
        }
      }
      const after = await lstat(target);
      if (
        before.ino !== after.ino ||
        before.size !== after.size ||
        before.mtimeMs !== after.mtimeMs ||
        before.ctimeMs !== after.ctimeMs
      )
        throw new GitReadFailure(
          failure("staleSnapshot", "git.worktreeChanged", true),
        );
      records[index] = fingerprintRecord(path, [
        before.mode,
        before.ino,
        before.size,
        before.mtimeMs,
        before.ctimeMs,
        contentDigest,
      ]);
      allowed.add(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        records[index] = fingerprintRecord(path, ["missing"]);
        if (tracked.has(path)) allowed.add(path);
      } else throw error;
    }
  };
  const worker = async () => {
    while (cursor < paths.length) {
      const index = cursor++;
      await scan(index);
    }
  };
  await readTogether(Array.from({ length: Math.min(4, paths.length) }, worker));
  const hash = createHash("sha256");
  for (const record of records) hash.update(record);
  return {
    digest: hash.digest("hex"),
    allowed: paths.filter((path) => allowed.has(path)),
    removals: paths.filter((path) => removals.has(path)),
  };
}
async function blobs(
  run: (
    command: GitCommand,
    args: readonly string[],
    input?: Uint8Array,
  ) => Promise<GitRunOutput>,
  files: readonly RawFile[],
): Promise<Map<string, Uint8Array>> {
  const ids = [
    ...new Set(
      files
        .flatMap((file) => [
          file.oldMode !== "000000" && file.oldMode !== "160000"
            ? file.oldOid
            : "",
          file.newMode !== "000000" && file.newMode !== "160000"
            ? file.newOid
            : "",
        ])
        .filter(Boolean),
    ),
  ];
  const result = new Map<string, Uint8Array>();
  if (!ids.length) return result;
  const check = decode(
    (
      await run(
        "cat-file",
        ["--batch-check=%(objectname) %(objecttype) %(objectsize)"],
        copyBytes(ids.join("\n") + "\n"),
      )
    ).stdout,
  );
  const sizes = new Map<string, number>();
  let aggregate = 0;
  for (const record of check.trimEnd().split("\n")) {
    const match = /^([0-9a-f]+) blob (\d+)$/.exec(record);
    if (!match) throw metadataFailure();
    const size = Number(match[2]);
    if (!Number.isSafeInteger(size) || size > FILE_LIMIT)
      throw new GitReadFailure(failure("sizeLimit", "git.fileLimit"));
    sizes.set(match[1]!, size);
    aggregate += size;
  }
  if (sizes.size !== ids.length || aggregate > CAPTURE_LIMIT)
    throw new GitReadFailure(failure("sizeLimit", "git.captureLimit"));
  let group: string[] = [],
    groupSize = 0;
  const flush = async () => {
    if (!group.length) return;
    const bytes = copyBytes(
      (await run("cat-file", ["--batch"], copyBytes(group.join("\n") + "\n")))
        .stdout,
    );
    let offset = 0;
    for (const oid of group) {
      const end = bytes.indexOf(10, offset);
      if (
        end < 0 ||
        bytes.subarray(offset, end).toString("ascii") !==
          `${oid} blob ${sizes.get(oid)}`
      )
        throw metadataFailure();
      offset = end + 1;
      const size = sizes.get(oid)!;
      if (bytes[offset + size] !== 10) throw metadataFailure();
      result.set(oid, copyBytes(bytes.subarray(offset, offset + size)));
      offset += size + 1;
    }
    if (offset !== bytes.length) throw metadataFailure();
    group = [];
    groupSize = 0;
  };
  for (const oid of ids) {
    const size = sizes.get(oid)! + 100;
    if (groupSize + size > 12 * 1024 * 1024) await flush();
    group.push(oid);
    groupSize += size;
  }
  await flush();
  return result;
}

/** Captures canonical Git review bytes once, retaining no live path dependency. */
export async function captureSnapshot(
  runner: GitRunner,
  repo: RegisteredRepository,
  resolution: ScopeResolution,
  options: DiffOptions,
  createId: () => string,
  now: () => Date,
): Promise<CapturedSnapshot> {
  let indexTime: Date | undefined;
  const signal = options.signal,
    root = repo.root;
  const scope = Object.freeze({ ...resolution.resolved.scope });
  const mutable = scope.kind === "working" || scope.kind === "staged";
  const [
    head,
    initialIndex,
    configResult,
    entryResult,
    untrackedResult,
    deletedResult,
  ] = await readTogether([
    readHead(runner, root, signal),
    mutable
      ? optionalRead(repo.indexPath, (modified) => {
          indexTime = new Date(Math.floor(modified / 1000) * 1000);
        })
      : Promise.resolve(Buffer.alloc(0)),
    runGit(
      runner,
      root,
      "config",
      ["--null", "--list", "--show-origin", "--show-scope"],
      signal,
    ),
    mutable
      ? runGit(runner, root, "ls-files", ["--stage", "-z"], signal)
      : Promise.resolve(undefined),
    scope.kind === "working"
      ? runGit(
          runner,
          root,
          "ls-files",
          ["--others", "--exclude-standard", "-z"],
          signal,
        )
      : Promise.resolve(undefined),
    scope.kind === "working"
      ? runGit(runner, root, "ls-files", ["--deleted", "-z"], signal)
      : Promise.resolve(undefined),
  ]);
  if (scope.kind === "staged" && resolution.resolved.baseOid !== (head ?? null))
    throw new GitReadFailure(failure("staleSnapshot", "git.scopeMoved", true));
  const initialConfig = configResult.stdout;
  const originalEntries = entryResult?.stdout ?? Buffer.alloc(0);
  const entries = indexEntries(originalEntries).filter(
    (entry) => !isLocalReviewData(entry.path),
  );
  // Retain deletion names for native rename detection, never private worktree bodies.
  const missingPrivatePaths = deletedResult
    ? nul(deletedResult.stdout).map(validPath).filter(isLocalReviewData)
    : [];
  const untracked = untrackedResult
    ? nul(untrackedResult.stdout)
        .map(validPath)
        .filter((path) => !isLocalReviewData(path))
    : [];
  const tracked = new Set(entries.map((entry) => entry.path));
  const gitlinks = new Set(
    entries
      .filter((entry) => entry.mode === "160000")
      .map((entry) => entry.path),
  );
  const paths = [...new Set([...tracked, ...untracked])].sort();
  const attributePaths = mutable
    ? paths
    : [
        ...new Set(
          (
            await readTogether(
              [resolution.resolved.baseOid, resolution.resolved.headOid]
                .filter((oid): oid is Oid => !!oid)
                .map(async (oid) =>
                  nul(
                    (
                      await runGit(
                        runner,
                        root,
                        "ls-tree",
                        ["-r", "--name-only", "-z", oid],
                        signal,
                      )
                    ).stdout,
                  )
                    .map(validPath)
                    .filter((path) => !isLocalReviewData(path)),
                ),
            )
          ).flat(),
        ),
      ].sort();
  const attributeInput = copyBytes(
    attributePaths.length ? attributePaths.join("\0") + "\0" : "",
  );
  const effectiveAttributes = (
    await runGit(
      runner,
      root,
      "check-attr",
      ["--all", "--stdin", "-z"],
      signal,
      false,
      attributeInput,
    )
  ).stdout;
  const beforeRaw =
    scope.kind === "working"
      ? await rawFingerprint(runner, root, paths, tracked, gitlinks, signal)
      : undefined;
  const infoAttributes = await optionalRead(
    join(repo.info.gitDir, "info", "attributes"),
  );
  const directory = await mkdtemp(join(tmpdir(), "selfreview-capture-"));
  try {
    const objectsPath = join(directory, "objects"),
      indexPath = join(directory, "index");
    await mkdir(objectsPath);
    const sourceObjectsPath = await realpath(
      join(repo.info.commonDir, "objects"),
    );
    const capture: CaptureStorage = {
      objectsPath,
      indexPath,
      sourceObjectsPath,
    };
    const run = async (
      command: GitCommand,
      args: readonly string[],
      input?: Uint8Array,
    ) => {
      const result = await runner.run({
        cwd: root,
        command,
        args,
        capture,
        ...(signal ? { signal } : {}),
        ...(input ? { input } : {}),
      });
      if (!result.ok) throw new GitReadFailure(result.error);
      if (signal?.aborted)
        throw new GitReadFailure(failure("cancelled", "git.cancelled"));
      if (result.value.exitCode !== 0)
        throw new GitReadFailure(
          failure("gitFailure", "git.captureFailed", true),
        );
      return result.value;
    };
    const empty = async () => {
      const oid = decode(
        (
          await run(
            "hash-object",
            ["-w", "-t", "tree", "--stdin"],
            Buffer.alloc(0),
          )
        ).stdout,
      ).trim();
      if (!oidPattern.test(oid)) throw metadataFailure();
      return oid;
    };
    let base: string, tip: string;
    if (mutable) {
      if (initialIndex.length) {
        await writeFile(indexPath, initialIndex);
        if (initialIndex.includes(copyBytes("link")))
          await run("update-index", ["--no-split-index"]);
      } else await run("read-tree", ["--empty"]);
      const indexTree = decode((await run("write-tree", [])).stdout).trim();
      if (!oidPattern.test(indexTree)) throw metadataFailure();
      if (scope.kind === "staged") {
        base = resolution.resolved.baseOid ?? (await empty());
        tip = indexTree;
      } else {
        base = indexTree;
        const removals = [...beforeRaw!.removals, ...missingPrivatePaths];
        if (removals.length)
          await run(
            "update-index",
            ["--force-remove", "-z", "--stdin"],
            copyBytes(removals.join("\0") + "\0"),
          );
        // Preserve a conservative original timestamp so Git rechecks racy copied stat entries without changing flags.
        if (indexTime) await utimes(indexPath, indexTime, indexTime);
        const selected = beforeRaw!.allowed.filter(
          (path) => tracked.has(path) || options.includeUntracked !== false,
        );
        if (selected.length)
          await run(
            "add",
            ["--all", "--pathspec-from-file=-", "--pathspec-file-nul"],
            copyBytes(selected.join("\0") + "\0"),
          );
        tip = decode((await run("write-tree", [])).stdout).trim();
        if (!oidPattern.test(tip)) throw metadataFailure();
      }
    } else {
      base = resolution.resolved.baseOid ?? (await empty());
      tip = resolution.resolved.headOid!;
    }
    const diffArgs = [
      "--no-ext-diff",
      "--no-textconv",
      "--no-color",
      "--no-relative",
      "--find-renames=50%",
      "--submodule=short",
      "--ignore-submodules=none",
      "--diff-algorithm=myers",
      base,
      tip,
      "--",
    ];
    // Select whole rename pairs before requesting any patch or blob payload.
    const comparison = rawFiles(
      (await run("diff", ["--raw", "--no-abbrev", "-z", ...diffArgs])).stdout,
    );
    const reviewFiles = comparison.filter(isReviewFile);
    const excluded = comparison.filter((file) => !isReviewFile(file));
    if (excluded.length) {
      const selectedPaths = new Set(
        reviewFiles
          .flatMap((file) => [file.oldPath, file.newPath])
          .filter((path): path is string => path !== undefined),
      );
      // Literal Git pathspecs also select descendants of a deleted file path.
      for (const file of excluded)
        for (let path of [file.oldPath, file.newPath])
          while (path !== undefined) {
            if (selectedPaths.has(path))
              throw new GitReadFailure(
                failure("notAllowed", "git.unsupportedPath"),
              );
            const slash = path.lastIndexOf("/");
            path = slash < 0 ? undefined : path.slice(0, slash);
          }
    }
    const batches = excluded.length
      ? diffBatches(reviewFiles)
      : [{ files: reviewFiles, paths: [] }];
    const key = (file: RawFile) => JSON.stringify([file.oldPath, file.newPath]);
    const readDiff = async (batch: DiffBatch, ignoreWhitespace = false) => {
      if (!batch.files.length)
        return {
          raw: [] as RawFile[],
          stats: [] as ReturnType<typeof numstats>,
          hunks: [] as Uint8Array[],
        };
      const combined = copyBytes(
        (
          await run("diff", [
            "--raw",
            "--numstat",
            "--patch",
            "--no-abbrev",
            "-z",
            "--unified=3",
            ...(ignoreWhitespace ? ["--ignore-all-space"] : []),
            ...diffArgs,
            ...batch.paths,
          ])
        ).stdout,
      );
      if (!combined.length || (combined.length === 1 && combined[0] === 0)) {
        if (!ignoreWhitespace) throw metadataFailure();
        return {
          raw: [] as RawFile[],
          stats: [] as ReturnType<typeof numstats>,
          hunks: [] as Uint8Array[],
        };
      }
      const boundary = combined.indexOf(copyBytes(new Uint8Array([0, 0])));
      if (boundary < 0) throw metadataFailure();
      const records = nul(combined.subarray(0, boundary + 1));
      let rawEnd = 0;
      while (records[rawEnd]?.startsWith(":")) {
        const header = records[rawEnd]!;
        rawEnd += / [RC]\d+$/.test(header) ? 3 : 2;
      }
      const encodeRecords = (values: readonly string[]) =>
        copyBytes(values.length ? values.join("\0") + "\0" : "");
      const raw = rawFiles(encodeRecords(records.slice(0, rawEnd)));
      const expected = new Set(batch.files.map((file) => JSON.stringify(file)));
      if (
        raw.some(
          (file) => !isReviewFile(file) || !expected.has(JSON.stringify(file)),
        ) ||
        (!ignoreWhitespace &&
          JSON.stringify(raw) !== JSON.stringify(batch.files))
      )
        throw metadataFailure();
      return {
        raw,
        stats: numstats(encodeRecords(records.slice(rawEnd)), raw),
        hunks: patches(combined.subarray(boundary + 2), raw.length),
      };
    };
    const readBatches = async (ignoreWhitespace = false) => {
      if (!excluded.length) return readDiff(batches[0]!, ignoreWhitespace);
      const captured = new Map<
        string,
        { stat: ReturnType<typeof numstats>[number]; hunk: Uint8Array }
      >();
      for (const batch of batches) {
        if (excluded.length && !ignoreWhitespace) {
          const preflight = rawFiles(
            (
              await run("diff", [
                "--raw",
                "--no-abbrev",
                "-z",
                ...diffArgs,
                ...batch.paths,
              ])
            ).stdout,
          );
          if (JSON.stringify(preflight) !== JSON.stringify(batch.files))
            throw metadataFailure();
        }
        const part = await readDiff(batch, ignoreWhitespace);
        part.raw.forEach((file, index) => {
          const id = key(file);
          if (captured.has(id)) throw metadataFailure();
          captured.set(id, {
            stat: part.stats[index]!,
            hunk: part.hunks[index]!,
          });
        });
      }
      const raw = reviewFiles.filter((file) => captured.has(key(file)));
      return {
        raw,
        stats: raw.map((file) => captured.get(key(file))!.stat),
        hunks: raw.map((file) => captured.get(key(file))!.hunk),
      };
    };
    const ordinary = await readBatches();
    const { raw } = ordinary;
    const presentation = options.ignoreWhitespace
      ? await readBatches(true)
      : ordinary;
    const visible = new Map(
      presentation.raw.map((file, index) => [key(file), index]),
    );
    const stats = raw.map((file, index) => {
      const display = visible.get(key(file));
      return display === undefined
        ? {
            additions: 0,
            deletions: 0,
            isBinary: ordinary.stats[index]!.isBinary,
          }
        : presentation.stats[display]!;
    });
    const hunks = raw.map((file) => {
      const display = visible.get(key(file));
      return display === undefined
        ? Buffer.alloc(0)
        : presentation.hunks[display]!;
    });
    const content = await blobs(run, raw);
    const [
      finalHead,
      finalIndex,
      finalEntries,
      finalConfig,
      finalAttributes,
      finalUntracked,
      finalDeleted,
    ] = await readTogether([
      readHead(runner, root, signal),
      mutable ? optionalRead(repo.indexPath) : Promise.resolve(Buffer.alloc(0)),
      mutable
        ? runGit(runner, root, "ls-files", ["--stage", "-z"], signal)
        : Promise.resolve(undefined),
      runGit(
        runner,
        root,
        "config",
        ["--null", "--list", "--show-origin", "--show-scope"],
        signal,
      ),
      optionalRead(join(repo.info.gitDir, "info", "attributes")),
      beforeRaw
        ? runGit(
            runner,
            root,
            "ls-files",
            ["--others", "--exclude-standard", "-z"],
            signal,
          )
        : Promise.resolve(undefined),
      beforeRaw
        ? runGit(runner, root, "ls-files", ["--deleted", "-z"], signal)
        : Promise.resolve(undefined),
    ]);
    if (
      head !== finalHead ||
      (mutable &&
        (!initialIndex.equals(finalIndex) ||
          !copyBytes(originalEntries).equals(finalEntries!.stdout))) ||
      !copyBytes(initialConfig).equals(finalConfig.stdout) ||
      !infoAttributes.equals(finalAttributes)
    )
      throw new GitReadFailure(
        failure("staleSnapshot", "git.captureChanged", true),
      );
    if (beforeRaw) {
      const afterPaths = [
        ...new Set([
          ...tracked,
          ...nul(finalUntracked!.stdout)
            .map(validPath)
            .filter((path) => !isLocalReviewData(path)),
        ]),
      ].sort();
      if (
        JSON.stringify(missingPrivatePaths) !==
          JSON.stringify(
            nul(finalDeleted!.stdout).map(validPath).filter(isLocalReviewData),
          ) ||
        JSON.stringify(paths) !== JSON.stringify(afterPaths) ||
        beforeRaw.digest !==
          (
            await rawFingerprint(
              runner,
              root,
              afterPaths,
              tracked,
              gitlinks,
              signal,
            )
          ).digest
      )
        throw new GitReadFailure(
          failure("staleSnapshot", "git.worktreeChanged", true),
        );
    }
    if (
      !copyBytes(effectiveAttributes).equals(
        (
          await runGit(
            runner,
            root,
            "check-attr",
            ["--all", "--stdin", "-z"],
            signal,
            false,
            attributeInput,
          )
        ).stdout,
      )
    )
      throw new GitReadFailure(
        failure("staleSnapshot", "git.attributesChanged", true),
      );
    await checkSelectedRefs(runner, root, resolution.selectedRefs, signal);
    const snapshotId = createId() as SnapshotId;
    const files = new Map<FileId, CapturedFile>();
    const summaries: DiffFileSummary[] = [];
    raw.forEach((file, index) => {
      const fileId = createId() as FileId;
      const summary = Object.freeze({
        fileId,
        snapshotId,
        ...(file.oldPath !== undefined ? { oldPath: file.oldPath } : {}),
        ...(file.newPath !== undefined ? { newPath: file.newPath } : {}),
        status:
          file.status === "added" &&
          scope.kind === "working" &&
          untracked.includes(file.newPath!)
            ? ("untracked" as const)
            : file.status,
        ...stats[index]!,
      });
      payloadContext
        .getStore()
        ?.charge(
          1024 +
            2 *
              ((summary.oldPath?.length ?? 0) + (summary.newPath?.length ?? 0)),
        );
      summaries.push(summary);
      const patch = Object.freeze({
        ...summary,
        ...(file.oldMode !== "000000"
          ? { oldBlobOid: file.oldOid as Oid }
          : {}),
        ...(file.newMode !== "000000"
          ? { newBlobOid: file.newOid as Oid }
          : {}),
      });
      files.set(fileId, {
        patch,
        patchBytes: hunks[index]!,
        ...(content.has(file.oldOid)
          ? { oldBytes: content.get(file.oldOid)! }
          : {}),
        ...(content.has(file.newOid)
          ? { newBytes: content.get(file.newOid)! }
          : {}),
        gitlink: file.oldMode === "160000" || file.newMode === "160000",
      });
    });
    const bytes =
      [...content.values()].reduce((sum, value) => sum + value.byteLength, 0) +
      hunks.reduce((sum, value) => sum + value.byteLength, 0) +
      summaries.reduce(
        (sum, file) =>
          sum +
          1024 +
          2 * ((file.oldPath?.length ?? 0) + (file.newPath?.length ?? 0)),
        1024,
      );
    if (bytes > CAPTURE_LIMIT)
      throw new GitReadFailure(failure("sizeLimit", "git.captureLimit"));
    const indexFingerprint = mutable
      ? createHash("sha256")
          .update(initialIndex)
          .update(originalEntries)
          .digest("hex")
      : undefined;
    const document: DiffDocument = Object.freeze({
      snapshotId,
      repositoryId: repo.info.id,
      scope,
      files: Object.freeze(summaries),
      createdAt: now().toISOString(),
      ...(head ? { headOid: head } : {}),
      ...(indexFingerprint ? { indexFingerprint } : {}),
      freshnessFingerprint: digest(
        JSON.stringify({
          base,
          tip,
          head,
          indexFingerprint,
          config: digest(initialConfig),
          attributes: digest(effectiveAttributes),
          raw: beforeRaw?.digest,
          missingPrivatePaths: deletedResult ? missingPrivatePaths : undefined,
        }),
      ),
    });
    return { document, files, bytes };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
