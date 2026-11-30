import { randomUUID } from "node:crypto";
import type { DiffDocument, DiffSide } from "../shared/diff";
import type {
  FileId,
  GitReadOptions,
  GitService,
  RepositoryId,
  SnapshotId,
  SourceLine,
} from "../shared/git";
import { err, ok, type Result } from "../shared/result";
import {
  decode,
  failure,
  readTogether,
  GitReadFailure,
  ProcessGitRunner,
  PayloadBudget,
  payloadContext,
  type GitRunner,
} from "./runner";
import { discoverRepository, type RegisteredRepository } from "./repositories";
import { resolveReviewScope } from "./scopes";
import {
  captureSnapshot,
  type CapturedFile,
  type CapturedSnapshot,
} from "./diffSnapshot";

export interface GitServiceOptions {
  /** Host may lower, but never raise, the 128 MiB owned-payload ceiling. */
  readonly maxPayloadBytes?: number;
  readonly runner?: GitRunner;
  readonly now?: () => Date;
  readonly createId?: () => string;
  readonly isWorkspaceTrusted?: () => boolean;
}
const unavailable = (): Promise<Result<never>> =>
  Promise.resolve(err(failure("notAllowed", "git.mutationUnavailable")));
/** Owns trusted repository registration and bounded immutable Git review snapshots. */
export class GitServiceImpl implements GitService {
  private readonly runner: GitRunner;
  private readonly createId: () => string;
  private readonly now: () => Date;
  private readonly trusted: () => boolean;
  private readonly payload: PayloadBudget;
  private readonly registrationBytes = new Map<RepositoryId, number>();
  private readonly repositories = new Map<RepositoryId, RegisteredRepository>();
  private readonly snapshots = new Map<SnapshotId, CapturedSnapshot>();
  private captures: Promise<unknown> = Promise.resolve();
  constructor(options: GitServiceOptions = {}) {
    this.payload = new PayloadBudget(options.maxPayloadBytes);
    this.runner = options.runner ?? new ProcessGitRunner();
    this.createId = options.createId ?? randomUUID;
    this.now = options.now ?? (() => new Date());
    this.trusted = options.isWorkspaceTrusted ?? (() => false);
  }
  private async read<T>(
    operation: () => Promise<T>,
    options?: GitReadOptions,
    publish?: () => void,
  ): Promise<Result<T>> {
    const allocation = this.payload.begin();
    try {
      if (!this.trusted())
        throw new GitReadFailure(
          failure("notAllowed", "git.workspaceUntrusted"),
        );
      if (options?.signal?.aborted)
        throw new GitReadFailure(failure("cancelled", "git.cancelled"));
      const value = await payloadContext.run(allocation, operation);
      if (!this.trusted())
        throw new GitReadFailure(
          failure("notAllowed", "git.workspaceUntrusted"),
        );
      if (options?.signal?.aborted)
        throw new GitReadFailure(failure("cancelled", "git.cancelled"));
      publish?.();
      return ok(value);
    } catch (error) {
      return err(
        error instanceof GitReadFailure
          ? error.error
          : failure("ioFailure", "git.readFailed", true),
      );
    } finally {
      allocation.close();
    }
  }
  discoverRepositories: GitService["discoverRepositories"] = (
    uris,
    options,
  ) => {
    let publish = () => {};
    return this.read(
      async () => {
        const known = new Map(
          [...this.repositories.values()].map((repo) => [
            repo.info.gitDir,
            repo.info.id,
          ]),
        );
        const found = new Map<RepositoryId, RegisteredRepository>();
        const unique = [...new Set(uris)];
        if (unique.length > 64)
          throw new GitReadFailure(failure("sizeLimit", "git.workspaceLimit"));
        for (let index = 0; index < unique.length; index += 8) {
          const repositories = await readTogether(
            unique
              .slice(index, index + 8)
              .map((uri) =>
                discoverRepository(
                  this.runner,
                  uri,
                  this.createId,
                  known,
                  options?.signal,
                ),
              ),
          );
          for (const repo of repositories)
            if (repo) {
              known.set(repo.info.gitDir, repo.info.id);
              found.set(repo.info.id, repo);
            }
        }
        if (options?.signal?.aborted)
          throw new GitReadFailure(failure("cancelled", "git.cancelled"));
        const registrations = [...found].map(([id, repo]) => ({
          id,
          repo,
          bytes:
            1024 +
            2 *
              (repo.root.length +
                repo.indexPath.length +
                Object.values(repo.info).reduce(
                  (sum: number, value) =>
                    sum +
                    (typeof value === "string"
                      ? value.length
                      : Array.isArray(value)
                        ? value.reduce(
                            (length: number, item: string) =>
                              length + item.length,
                            0,
                          )
                        : 0),
                  0,
                )),
        }));
        publish = () => {
          this.payload.charge(
            registrations.reduce((sum, value) => sum + value.bytes, 0),
          );
          for (const { id, repo, bytes } of registrations) {
            this.payload.release(this.registrationBytes.get(id) ?? 0);
            this.registrationBytes.set(id, bytes);
            this.repositories.set(id, repo);
          }
        };
        return [...found.values()].map((repo) => repo.info);
      },
      options,
      () => publish(),
    );
  };
  getRepository: GitService["getRepository"] = (id) =>
    this.read(async () => this.repository(id).info);
  private repository(id: RepositoryId): RegisteredRepository {
    const repo = this.repositories.get(id);
    if (!repo)
      throw new GitReadFailure(failure("notFound", "git.repositoryNotFound"));
    return repo;
  }
  resolveScope: GitService["resolveScope"] = (id, scope, options) =>
    this.read(
      async () =>
        (
          await resolveReviewScope(
            this.runner,
            this.repository(id).root,
            scope,
            options?.signal,
          )
        ).resolved,
      options,
    );
  getDiff: GitService["getDiff"] = (id, scope, options = {}) => {
    const controller = new AbortController();
    let started = false,
      expired = false;
    let interrupt!: (result: Result<DiffDocument>) => void;
    const interrupted = new Promise<Result<DiffDocument>>((resolve) => {
      interrupt = resolve;
    });
    const cancel = () => {
      controller.abort();
      if (!started) interrupt(err(failure("cancelled", "git.cancelled")));
    };
    const timer = setTimeout(() => {
      expired = true;
      controller.abort();
      if (!started)
        interrupt(err(failure("gitFailure", "git.captureTimeout", true)));
    }, 60_000);
    options.signal?.addEventListener("abort", cancel, { once: true });
    if (options.signal?.aborted) cancel();
    const pending = this.captures.then(() => {
      started = true;
      let publish = () => {};
      return this.read(
        async () => {
          const repo = this.repository(id);
          try {
            const resolution = await resolveReviewScope(
              this.runner,
              repo.root,
              scope,
              controller.signal,
            );
            const snapshot = await captureSnapshot(
              this.runner,
              repo,
              resolution,
              { ...options, signal: controller.signal },
              this.createId,
              this.now,
            );
            if (controller.signal.aborted)
              throw new GitReadFailure(failure("cancelled", "git.cancelled"));
            publish = () => {
              this.payload.charge(snapshot.bytes);
              this.snapshots.set(snapshot.document.snapshotId, snapshot);
              const sameRepo = () =>
                [...this.snapshots.values()].filter(
                  (entry) => entry.document.repositoryId === id,
                );
              while (sameRepo().length > 2)
                this.dropSnapshot(sameRepo()[0]!.document.snapshotId);
              while (
                this.snapshots.size > 4 ||
                [...this.snapshots.values()].reduce(
                  (sum, entry) => sum + entry.bytes,
                  0,
                ) >
                  64 * 1024 * 1024
              )
                this.dropSnapshot(this.snapshots.keys().next().value!);
            };
            return snapshot.document;
          } catch (error) {
            if (expired)
              throw new GitReadFailure(
                failure("gitFailure", "git.captureTimeout", true),
              );
            throw error;
          }
        },
        { signal: controller.signal },
        () => publish(),
      );
    });
    this.captures = pending;
    return Promise.race([pending, interrupted]).finally(() => {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", cancel);
    });
  };
  private dropSnapshot(id: SnapshotId): void {
    const snapshot = this.snapshots.get(id)!;
    this.payload.release(snapshot.bytes);
    this.snapshots.delete(id);
  }
  private captured(snapshotId: SnapshotId, fileId: FileId): CapturedFile {
    const snapshot = this.snapshots.get(snapshotId);
    if (!snapshot)
      throw new GitReadFailure(
        failure("staleSnapshot", "git.snapshotExpired", true),
      );
    const file = snapshot.files.get(fileId);
    if (!file)
      throw new GitReadFailure(failure("notFound", "git.fileNotFound"));
    this.snapshots.delete(snapshotId);
    this.snapshots.set(snapshotId, snapshot);
    return file;
  }
  private text(file: CapturedFile, side: DiffSide): string {
    if (side !== "old" && side !== "new")
      throw new GitReadFailure(failure("invalidInput", "git.invalidSide"));
    if (file.gitlink)
      throw new GitReadFailure(failure("notAllowed", "git.submoduleContent"));
    const bytes = side === "old" ? file.oldBytes : file.newBytes;
    if (!bytes)
      throw new GitReadFailure(failure("notFound", "git.sideMissing"));
    if (file.patch.isBinary)
      throw new GitReadFailure(failure("notAllowed", "git.binaryContent"));
    return decode(bytes);
  }
  getFileContent: GitService["getFileContent"] = (
    snapshotId,
    fileId,
    side,
    options,
  ) =>
    this.read(
      async () => ({
        snapshotId,
        fileId,
        side,
        content: this.text(this.captured(snapshotId, fileId), side),
        truncated: false,
      }),
      options,
    );
  getFilePatch: GitService["getFilePatch"] = (snapshotId, fileId, options) =>
    this.read(async () => {
      const file = this.captured(snapshotId, fileId);
      return Object.freeze({
        ...file.patch,
        patchText: decode(file.patchBytes),
      });
    }, options);
  getContext: GitService["getContext"] = (
    snapshotId,
    fileId,
    side,
    range,
    options,
  ) =>
    this.read(async () => {
      if (
        !Number.isSafeInteger(range.startLine) ||
        !Number.isSafeInteger(range.endLine) ||
        range.startLine < 1 ||
        range.endLine < range.startLine
      )
        throw new GitReadFailure(
          failure("invalidInput", "git.invalidLineRange"),
        );
      const text = this.text(this.captured(snapshotId, fileId), side);
      const lines: SourceLine[] = [];
      let offset = 0,
        number = 1,
        size = 0;
      while (offset < text.length && number <= range.endLine) {
        const newline = text.indexOf("\n", offset),
          end = newline < 0 ? text.length : newline;
        if (number >= range.startLine) {
          const line = text.slice(offset, end);
          size += Buffer.byteLength(line);
          if (lines.length >= 1000 || size > 256 * 1024)
            throw new GitReadFailure(failure("sizeLimit", "git.contextLimit"));
          lines.push(
            Object.freeze({
              lineNumber: number,
              text: line,
              noFinalNewline: newline < 0,
            }),
          );
        }
        number++;
        offset = end + 1;
      }
      return Object.freeze(lines);
    }, options);
  stageFiles: GitService["stageFiles"] = unavailable;
  unstageFiles: GitService["unstageFiles"] = unavailable;
  planPatch: GitService["planPatch"] = unavailable;
  applyPatch: GitService["applyPatch"] = unavailable;
  discardHunk: GitService["discardHunk"] = unavailable;
}
