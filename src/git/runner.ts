import { AsyncLocalStorage } from "node:async_hooks";
import { spawn } from "node:child_process";
import { mkdtemp, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TextDecoder } from "node:util";
import { err, ok, type Result, type ReviewError } from "../shared/result";

export type GitCommand =
  | "rev-parse"
  | "symbolic-ref"
  | "for-each-ref"
  | "status"
  | "diff"
  | "ls-files"
  | "ls-tree"
  | "cat-file"
  | "merge-base"
  | "rev-list"
  | "hash-object"
  | "check-attr"
  | "config"
  | "add"
  | "read-tree"
  | "write-tree"
  | "update-index";
const commands: readonly string[] = [
  "rev-parse",
  "symbolic-ref",
  "for-each-ref",
  "status",
  "diff",
  "ls-files",
  "ls-tree",
  "cat-file",
  "merge-base",
  "rev-list",
  "hash-object",
  "config",
  "check-attr",
  "add",
  "read-tree",
  "write-tree",
  "update-index",
];
export interface CaptureStorage {
  readonly indexPath: string;
  readonly objectsPath: string;
  readonly sourceObjectsPath: string;
}
export interface GitRunRequest {
  readonly cwd: string;
  readonly command: GitCommand;
  readonly args?: readonly string[];
  readonly input?: Uint8Array;
  readonly signal?: AbortSignal;
  readonly capture?: CaptureStorage;
}
export interface GitRunOutput {
  readonly stdout: Uint8Array;
  readonly stderr: Uint8Array;
  readonly exitCode: number;
}
/** Host-injected, bounded argument-array Git boundary. */
export interface GitRunner {
  run(request: GitRunRequest): Promise<Result<GitRunOutput>>;
}
export interface ProcessGitRunnerOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly timeoutMs?: number;
  readonly maxOutputBytes?: number;
}

/** Accounts owned buffers/string payloads; this is not a process RSS limit. */
export class PayloadBudget {
  private used = 0;
  constructor(private readonly limit = 128 * 1024 * 1024) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 128 * 1024 * 1024)
      throw new RangeError("Invalid Git payload budget");
  }
  charge(bytes: number): void {
    if (this.used + bytes > this.limit)
      throw new GitReadFailure(failure("sizeLimit", "git.payloadLimit"));
    this.used += bytes;
  }
  release(bytes: number): void {
    this.used -= bytes;
  }
  begin(): PayloadAllocation {
    let held = 0;
    return {
      charge: (bytes) => {
        this.charge(bytes);
        held += bytes;
      },
      release: (bytes) => {
        held -= bytes;
        this.release(bytes);
      },
      close: () => {
        this.release(held);
        held = 0;
      },
    };
  }
}
export interface PayloadAllocation {
  charge(bytes: number): void;
  release(bytes: number): void;
  close(): void;
}
export const payloadContext = new AsyncLocalStorage<PayloadAllocation>();
/** Reserves a buffer copy before allocating it. */
export function copyBytes(value: string | Uint8Array): Buffer {
  payloadContext
    .getStore()
    ?.charge(
      typeof value === "string" ? Buffer.byteLength(value) : value.byteLength,
    );
  return typeof value === "string" ? Buffer.from(value) : Buffer.from(value);
}
async function cwdFailure(cwd: string): Promise<ReviewError | undefined> {
  try {
    if ((await stat(cwd)).isDirectory()) return undefined;
    return failure("notFound", "git.repositoryUnavailable", true);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return failure(
      code === "ENOENT" || code === "ENOTDIR" ? "notFound" : "ioFailure",
      "git.repositoryUnavailable",
      true,
    );
  }
}
/** Quotes exactly one Git alternate-list entry, including separators and controls. */
function alternateObjectEntry(path: string): string {
  payloadContext.getStore()?.charge(path.length * 16 + 4);
  return (
    '"' +
    path.replace(
      /["\\\u0000-\u001f\u007f]/g,
      (character) =>
        "\\" +
        (character === '"' || character === "\\"
          ? character
          : character.charCodeAt(0).toString(8).padStart(3, "0")),
    ) +
    '"'
  );
}
/** Executes fixed local Git operations with no shell or inherited repository redirection. */
export class ProcessGitRunner implements GitRunner {
  private readonly env: NodeJS.ProcessEnv;
  private readonly timeoutMs: number;
  private readonly maxOutputBytes: number;
  private hooks?: Promise<string>;
  constructor(options: ProcessGitRunnerOptions = {}) {
    this.env = { ...(options.env ?? process.env) };
    for (const key of Object.keys(this.env)) {
      if (
        key.toUpperCase().startsWith("GIT_") &&
        !(
          options.env &&
          [
            "GIT_CONFIG_GLOBAL",
            "GIT_CONFIG_SYSTEM",
            "GIT_CONFIG_NOSYSTEM",
            "GIT_ATTR_NOSYSTEM",
          ].includes(key.toUpperCase())
        )
      )
        delete this.env[key];
    }
    Object.assign(this.env, {
      GIT_TERMINAL_PROMPT: "0",
      GIT_OPTIONAL_LOCKS: "0",
      GIT_NO_LAZY_FETCH: "1",
    });
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.maxOutputBytes = options.maxOutputBytes ?? 16 * 1024 * 1024;
  }
  async run(request: GitRunRequest): Promise<Result<GitRunOutput>> {
    if (request.signal?.aborted)
      return err(failure("cancelled", "git.cancelled"));
    if (
      !commands.includes(request.command) ||
      (["add", "read-tree", "write-tree", "update-index"].includes(
        request.command,
      ) &&
        !request.capture) ||
      (request.command === "hash-object" &&
        request.args?.includes("-w") &&
        !request.capture) ||
      request.args?.some((arg) => typeof arg !== "string" || arg.includes("\0"))
    )
      return err(failure("invalidInput", "git.invalidCommand"));
    const missingDirectory = await cwdFailure(request.cwd);
    if (missingDirectory) return err(missingDirectory);
    this.hooks ??= mkdtemp(join(tmpdir(), "selfreview-hooks-"));
    const hooks = await this.hooks;
    if (request.signal?.aborted)
      return err(failure("cancelled", "git.cancelled"));
    const allocation = payloadContext.getStore();
    return new Promise((resolve) => {
      const child = spawn(
        "git",
        [
          "--no-pager",
          "--no-optional-locks",
          "--literal-pathspecs",
          "--no-replace-objects",
          "--no-lazy-fetch",
          "-c",
          "core.fsmonitor=false",
          "-c",
          `core.hooksPath=${hooks}`,
          "-c",
          "gc.auto=0",
          "-c",
          "maintenance.auto=false",
          request.command,
          ...(request.args ?? []),
        ],
        {
          cwd: request.cwd,
          env: {
            ...this.env,
            ...(request.capture
              ? {
                  GIT_INDEX_FILE: request.capture.indexPath,
                  GIT_OBJECT_DIRECTORY: request.capture.objectsPath,
                  GIT_ALTERNATE_OBJECT_DIRECTORIES: alternateObjectEntry(
                    request.capture.sourceObjectsPath,
                  ),
                }
              : {}),
          },
          shell: false,
          windowsHide: true,
          stdio: ["pipe", "pipe", "pipe"],
        },
      );
      const stdout: Buffer[] = [],
        stderr: Buffer[] = [];
      let outSize = 0,
        errSize = 0;
      let stopped: ReviewError | undefined;
      const stop = (error: ReviewError) => {
        stopped ??= error;
        child.kill("SIGKILL");
        stdout.length = 0;
        stderr.length = 0;
        child.stdin.destroy();
        child.stdout.destroy();
        child.stderr.destroy();
      };
      const cancel = () => stop(failure("cancelled", "git.cancelled"));
      request.signal?.addEventListener("abort", cancel, { once: true });
      const timer = setTimeout(
        () => stop(failure("gitFailure", "git.timeout", true)),
        this.timeoutMs,
      );
      child.stdout.on("data", (chunk: Buffer) => {
        outSize += chunk.length;
        if (outSize > this.maxOutputBytes)
          stop(failure("sizeLimit", "git.outputLimit"));
        else if (!stopped) {
          try {
            allocation?.charge(chunk.length * 2);
            stdout.push(chunk);
          } catch (error) {
            stop(
              error instanceof GitReadFailure
                ? error.error
                : failure("ioFailure", "git.readFailed", true),
            );
          }
        }
      });
      child.stderr.on("data", (chunk: Buffer) => {
        errSize += chunk.length;
        if (errSize > Math.min(this.maxOutputBytes, 256 * 1024))
          stop(failure("sizeLimit", "git.outputLimit"));
        else if (!stopped) {
          try {
            allocation?.charge(chunk.length * 2);
            stderr.push(chunk);
          } catch (error) {
            stop(
              error instanceof GitReadFailure
                ? error.error
                : failure("ioFailure", "git.readFailed", true),
            );
          }
        }
      });
      child.stdin.on("error", () => {
        /* A process may close input after its own failure. */
      });
      let processError: Promise<ReviewError> | undefined;
      child.on("error", (error: NodeJS.ErrnoException) => {
        processError =
          error.code === "ENOENT"
            ? cwdFailure(request.cwd).then(
                (missing) =>
                  missing ?? failure("gitUnavailable", "git.unavailable", true),
              )
            : Promise.resolve(failure("ioFailure", "git.processFailure", true));
      });
      child.on("close", async (code) => {
        clearTimeout(timer);
        request.signal?.removeEventListener("abort", cancel);
        const issue =
          stopped ?? (processError ? await processError : undefined);
        resolve(
          issue
            ? err(issue)
            : ok({
                stdout: Buffer.concat(stdout),
                stderr: Buffer.concat(stderr),
                exitCode: code ?? -1,
              }),
        );
      });
      if (request.signal?.aborted) cancel();
      child.stdin.end(request.input);
    });
  }
}
export const failure = (
  code: ReviewError["code"],
  messageKey: string,
  retryable = false,
): ReviewError => ({ code, messageKey, retryable });
export class GitReadFailure extends Error {
  constructor(readonly error: ReviewError) {
    super(error.messageKey);
  }
}
export function decode(bytes: Uint8Array): string {
  payloadContext.getStore()?.charge(bytes.byteLength * 10);
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch {
    throw new GitReadFailure(failure("notAllowed", "git.invalidUtf8"));
  }
}
export async function runGit(
  runner: GitRunner,
  cwd: string,
  command: GitCommand,
  args: readonly string[],
  signal?: AbortSignal,
  allowFailure = false,
  input?: Uint8Array,
): Promise<GitRunOutput> {
  if (signal?.aborted)
    throw new GitReadFailure(failure("cancelled", "git.cancelled"));
  const result = await runner.run({
    cwd,
    command,
    args,
    ...(signal ? { signal } : {}),
    ...(input ? { input } : {}),
  });
  if (!result.ok) throw new GitReadFailure(result.error);
  if (signal?.aborted)
    throw new GitReadFailure(failure("cancelled", "git.cancelled"));
  if (result.value.exitCode !== 0 && !allowFailure)
    throw new GitReadFailure(failure("gitFailure", "git.commandFailed", true));
  return result.value;
}
/** Waits for bounded peers so a failed read never leaves sibling processes running. */
export async function readTogether<const T extends readonly unknown[]>(
  operations: T,
): Promise<{ [K in keyof T]: Awaited<T[K]> }> {
  const results = await Promise.allSettled(operations);
  for (const result of results)
    if (result.status === "rejected") throw result.reason;
  return results.map(
    (result) => (result as PromiseFulfilledResult<unknown>).value,
  ) as { [K in keyof T]: Awaited<T[K]> };
}
