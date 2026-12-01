import { createHash } from "node:crypto";
import { access, realpath } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type {
  Oid,
  RepositoryId,
  RepositoryInfo,
  RepositoryState,
} from "../shared/git";
import {
  decode,
  failure,
  GitReadFailure,
  runGit,
  readTogether,
  type GitRunner,
} from "./runner";

export interface RegisteredRepository {
  readonly info: RepositoryInfo;
  readonly root: string;
  readonly indexPath: string;
}
export interface GitRef {
  readonly name: string;
  readonly oid: Oid;
  readonly symbolic: string;
  readonly upstream: string;
}
export const oidPattern = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
export async function readRefs(
  runner: GitRunner,
  root: string,
  signal?: AbortSignal,
): Promise<readonly GitRef[]> {
  const output = await runGit(
    runner,
    root,
    "for-each-ref",
    [
      "--format=%(refname)%00%(objectname)%00%(symref)%00%(upstream)",
      "refs/heads",
      "refs/remotes",
    ],
    signal,
  );
  return decode(output.stdout)
    .split("\n")
    .filter(Boolean)
    .map((record) => {
      const [name, oid, symbolic, upstream] = record.split("\0");
      if (
        !name ||
        !oid ||
        !oidPattern.test(oid) ||
        symbolic === undefined ||
        upstream === undefined
      )
        throw new GitReadFailure(failure("gitFailure", "git.invalidMetadata"));
      return { name, oid: oid as Oid, symbolic, upstream };
    });
}
export async function readHead(
  runner: GitRunner,
  root: string,
  signal?: AbortSignal,
): Promise<Oid | undefined> {
  const result = await runGit(
    runner,
    root,
    "rev-parse",
    ["--verify", "--end-of-options", "HEAD^{commit}"],
    signal,
    true,
  );
  if (result.exitCode !== 0) {
    const branch = await runGit(
      runner,
      root,
      "symbolic-ref",
      ["--quiet", "HEAD"],
      signal,
      true,
    );
    if (branch.exitCode !== 0)
      throw new GitReadFailure(
        failure("gitFailure", "git.headUnavailable", true),
      );
    const refs = await readRefs(runner, root, signal);
    if (refs.some((ref) => ref.name === decode(branch.stdout).trim()))
      throw new GitReadFailure(
        failure("gitFailure", "git.headUnavailable", true),
      );
    return undefined;
  }
  const oid = decode(result.stdout).trim();
  if (!oidPattern.test(oid))
    throw new GitReadFailure(failure("gitFailure", "git.invalidMetadata"));
  return oid as Oid;
}
async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}
/** Discovers only an explicitly supplied workspace root; identities are worktree-specific. */
export async function discoverRepository(
  runner: GitRunner,
  uri: string,
  _createId: () => string,
  known: ReadonlyMap<string, RepositoryId>,
  signal?: AbortSignal,
): Promise<RegisteredRepository | undefined> {
  let workspace: string;
  try {
    const url = new URL(uri);
    if (url.protocol !== "file:") throw new Error();
    if (decodeURIComponent(url.pathname).includes("\0")) throw new Error();
    workspace = fileURLToPath(url);
  } catch {
    throw new GitReadFailure(
      failure("invalidInput", "git.invalidWorkspaceUri"),
    );
  }
  const top = await runGit(
    runner,
    workspace,
    "rev-parse",
    [
      "--path-format=absolute",
      "--show-toplevel",
      "--absolute-git-dir",
      "--git-common-dir",
      "--git-path",
      "index",
    ],
    signal,
    true,
  );
  if (top.exitCode !== 0) {
    if (decode(top.stderr).includes("not a git repository")) return undefined;
    throw new GitReadFailure(
      failure("gitFailure", "git.repositoryUnavailable", true),
    );
  }
  const locations = decode(top.stdout).trimEnd().split("\n");
  if (locations.length !== 4)
    throw new GitReadFailure(
      failure("notAllowed", "git.unsupportedRepositoryPath"),
    );
  const [root, gitDir, commonDir] = await readTogether(
    locations.slice(0, 3).map((path) => realpath(path)),
  );
  const indexPath = locations[3]!;
  const [head, branch, refs] = await readTogether([
    runGit(
      runner,
      root!,
      "rev-parse",
      ["--verify", "--end-of-options", "HEAD^{commit}"],
      signal,
      true,
    ),
    runGit(
      runner,
      root!,
      "symbolic-ref",
      ["--quiet", "--short", "HEAD"],
      signal,
      true,
    ),
    readRefs(runner, root!, signal),
  ]);
  if (branch.exitCode !== 0 && branch.exitCode !== 1)
    throw new GitReadFailure(failure("gitFailure", "git.branchUnavailable"));
  const branchName =
    branch.exitCode === 0 ? decode(branch.stdout).trim() : undefined;
  const headOid =
    head.exitCode === 0 ? (decode(head.stdout).trim() as Oid) : undefined;
  if (
    (headOid && !oidPattern.test(headOid)) ||
    (!headOid &&
      (!branchName ||
        refs.some((ref) => ref.name === `refs/heads/${branchName}`)))
  )
    throw new GitReadFailure(
      failure("gitFailure", "git.headUnavailable", true),
    );
  const upstreamRef = refs.find(
    (ref) => ref.name === `refs/heads/${branchName}`,
  )?.upstream;
  const defaultBaseCandidates = [
    ...new Set(
      [
        upstreamRef,
        ...refs
          .filter((ref) => ref.name.endsWith("/HEAD"))
          .map((ref) => ref.symbolic),
        ...["main", "master"].flatMap((name) =>
          refs
            .filter((ref) => ref.name === `refs/heads/${name}`)
            .map((ref) => ref.name),
        ),
      ].filter(
        (value): value is string =>
          !!value && refs.some((ref) => ref.name === value),
      ),
    ),
  ];
  let repositoryState: RepositoryState = "normal";
  for (const [marker, state] of [
    ["MERGE_HEAD", "merging"],
    ["rebase-merge", "rebasing"],
    ["rebase-apply", "rebasing"],
    ["CHERRY_PICK_HEAD", "cherryPicking"],
    ["REVERT_HEAD", "reverting"],
    ["BISECT_LOG", "bisecting"],
  ] as const) {
    if (await exists(join(gitDir, marker))) {
      repositoryState = state;
      break;
    }
  }
  const id =
    known.get(gitDir) ??
    (("repository-" +
      createHash("sha256")
        .update(JSON.stringify([root, gitDir]))
        .digest("hex")) as RepositoryId);
  return {
    root,
    indexPath,
    info: {
      id,
      rootUri: pathToFileURL(root).href,
      gitDir,
      commonDir,
      ...(branchName ? { branchName } : {}),
      ...(headOid ? { headOid } : {}),
      ...(upstreamRef ? { upstreamRef } : {}),
      defaultBaseCandidates,
      repositoryState,
    },
  };
}
