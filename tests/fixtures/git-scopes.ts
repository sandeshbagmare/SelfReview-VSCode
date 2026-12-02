import { execFile } from "node:child_process";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import type { Result } from "../../src/shared/result";

const execute = promisify(execFile);

export interface ScopeFixture {
  readonly root: string;
  readonly repo: string;
  readonly uri: string;
  readonly env: NodeJS.ProcessEnv;
  git(args: readonly string[], cwd?: string): Promise<string>;
  write(path: string, content: string | Uint8Array): Promise<void>;
  commit(message?: string): Promise<string>;
}

/** Test-owned Git roots, configuration, index and cleanup; never the active checkout. */
export async function createScopeFixture(
  objectFormat: "sha1" | "sha256" = "sha1",
): Promise<ScopeFixture> {
  const root = await mkdtemp(join(tmpdir(), "selfreview-scopes-"));
  const repo = join(root, "repo");
  const configuration = join(root, "gitconfig");
  const hooks = join(root, "hooks");
  await mkdir(repo);
  await mkdir(hooks);
  await writeFile(configuration, "");
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.toUpperCase().startsWith("GIT_")) delete env[key];
  }
  Object.assign(env, {
    GIT_CONFIG_GLOBAL: configuration,
    GIT_CONFIG_SYSTEM: configuration,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_ATTR_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_AUTHOR_DATE: "2026-01-01T00:00:00Z",
    GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z",
  });
  const git = async (args: readonly string[], cwd = repo): Promise<string> => {
    const result = await execute("git", [...args], {
      cwd,
      env,
      encoding: "utf8",
      windowsHide: true,
      timeout: 20_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return result.stdout.trimEnd();
  };
  await git([
    "init",
    "--initial-branch=main",
    `--object-format=${objectFormat}`,
  ]);
  await writeFile(
    join(repo, ".git", "config"),
    `[core]\nrepositoryformatversion = ${objectFormat === "sha256" ? 1 : 0}\nbare = false\nfilemode = false\nautocrlf = false\nfsmonitor = false\nhooksPath = ${JSON.stringify(hooks.replaceAll("\\", "/"))}\n[user]\nname = Review Fixture\nemail = review@example.test\n[commit]\ngpgsign = false\n[tag]\ngpgsign = false\n[credential]\nhelper =\n${objectFormat === "sha256" ? "[extensions]\nobjectFormat = sha256\n" : ""}`,
  );
  const write = async (path: string, content: string | Uint8Array) => {
    const target = join(repo, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  };
  const commit = async (message = "test: fixture") => {
    await git(["add", "--all", "--", "."]);
    await git(["commit", "-m", message]);
    return git(["rev-parse", "HEAD"]);
  };
  return { root, repo, uri: pathToFileURL(repo).href, env, git, write, commit };
}

export function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(
      `Expected successful result, got ${JSON.stringify(result.error)}`,
    );
  }
  return result.value;
}
