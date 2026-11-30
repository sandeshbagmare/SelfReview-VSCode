import type { Oid, ResolvedReviewScope, ReviewScope } from "../shared/git";
import {
  decode,
  failure,
  GitReadFailure,
  runGit,
  type GitRunner,
} from "./runner";
import { oidPattern, readHead, readRefs } from "./repositories";

export interface ScopeResolution {
  readonly resolved: ResolvedReviewScope;
  readonly selectedRefs: ReadonlyMap<string, Oid>;
}
async function commit(
  runner: GitRunner,
  root: string,
  oid: string,
  signal?: AbortSignal,
): Promise<Oid> {
  if (!oidPattern.test(oid))
    throw new GitReadFailure(failure("invalidInput", "git.invalidOid"));
  const result = await runGit(
    runner,
    root,
    "rev-parse",
    ["--verify", "--end-of-options", `${oid}^{commit}`],
    signal,
    true,
  );
  if (result.exitCode !== 0)
    throw new GitReadFailure(failure("notFound", "git.commitNotFound"));
  const actual = decode(result.stdout).trim();
  if (actual !== oid)
    throw new GitReadFailure(failure("invalidInput", "git.invalidOid"));
  return actual as Oid;
}
/** Resolves exact immutable endpoints; index and worktree endpoints remain null. */
export async function resolveReviewScope(
  runner: GitRunner,
  root: string,
  scope: ReviewScope,
  signal?: AbortSignal,
): Promise<ScopeResolution> {
  const selectedRefs = new Map<string, Oid>();
  let resolved: ResolvedReviewScope;
  switch (scope.kind) {
    case "working":
      resolved = { scope, baseOid: null, headOid: null };
      break;
    case "staged":
      resolved = {
        scope,
        baseOid: (await readHead(runner, root, signal)) ?? null,
        headOid: null,
      };
      break;
    case "commit": {
      const headOid = await commit(runner, root, scope.commitOid, signal);
      const parents = decode(
        (
          await runGit(
            runner,
            root,
            "rev-list",
            ["--parents", "--max-count=1", headOid, "--"],
            signal,
          )
        ).stdout,
      )
        .trim()
        .split(" ");
      resolved = {
        scope,
        baseOid: (parents[1] as Oid | undefined) ?? null,
        headOid,
      };
      break;
    }
    case "range":
      resolved = {
        scope,
        baseOid: await commit(runner, root, scope.startOid, signal),
        headOid: await commit(runner, root, scope.endOid, signal),
      };
      break;
    case "branch": {
      const refs = await readRefs(runner, root, signal);
      const find = (name: string) => {
        if (
          !name ||
          /[\x00-\x20\x7f~^:?*\[\\]/.test(name) ||
          name.startsWith("-")
        )
          throw new GitReadFailure(failure("invalidInput", "git.invalidRef"));
        const matches = refs.filter(
          (ref) =>
            ref.name === name ||
            ref.name === `refs/heads/${name}` ||
            ref.name === `refs/remotes/${name}`,
        );
        if (matches.length !== 1)
          throw new GitReadFailure(
            failure(
              matches.length ? "invalidInput" : "notFound",
              "git.refNotFound",
            ),
          );
        const ref = matches[0]!;
        selectedRefs.set(ref.name, ref.oid);
        return ref.oid;
      };
      const base = find(scope.baseRef),
        headOid = find(scope.headRef);
      await commit(runner, root, base, signal);
      await commit(runner, root, headOid, signal);
      const merge = await runGit(
        runner,
        root,
        "merge-base",
        ["--all", base, headOid],
        signal,
        true,
      );
      if (merge.exitCode === 1)
        throw new GitReadFailure(failure("gitFailure", "git.noMergeBase"));
      if (merge.exitCode !== 0)
        throw new GitReadFailure(
          failure("gitFailure", "git.commandFailed", true),
        );
      const bases = decode(merge.stdout).trim().split("\n");
      if (bases.length !== 1 || !oidPattern.test(bases[0]!))
        throw new GitReadFailure(
          failure("gitFailure", "git.ambiguousMergeBase"),
        );
      const mergeBaseOid = bases[0]! as Oid;
      resolved = { scope, baseOid: mergeBaseOid, headOid, mergeBaseOid };
      break;
    }
    default:
      throw new GitReadFailure(failure("invalidInput", "git.invalidScope"));
  }
  await checkSelectedRefs(runner, root, selectedRefs, signal);
  return { resolved, selectedRefs };
}
export async function checkSelectedRefs(
  runner: GitRunner,
  root: string,
  expected: ReadonlyMap<string, Oid>,
  signal?: AbortSignal,
): Promise<void> {
  if (!expected.size) return;
  const actual = await readRefs(runner, root, signal);
  for (const [name, oid] of expected)
    if (actual.find((ref) => ref.name === name)?.oid !== oid)
      throw new GitReadFailure(
        failure("staleSnapshot", "git.scopeMoved", true),
      );
}
