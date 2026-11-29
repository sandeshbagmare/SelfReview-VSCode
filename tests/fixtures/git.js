const fs = require("node:fs/promises");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
/** Creates a neutral fixture without the user's Git configuration or hooks. */
async function createGitFixture(root) {
  const fixture = path.join(root, "fixture"),
    hooks = path.join(root, "empty-hooks"),
    configuration = path.join(root, "empty-gitconfig");
  await fs.mkdir(fixture, { recursive: true });
  await fs.mkdir(hooks, { recursive: true });
  await fs.writeFile(configuration, "");
  const env = { ...process.env };
  for (const key of Object.keys(env))
    if (key.toUpperCase().startsWith("GIT_")) delete env[key];
  Object.assign(env, {
    GIT_CONFIG_GLOBAL: configuration,
    GIT_CONFIG_SYSTEM: configuration,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_ATTR_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_AUTHOR_DATE: "2026-01-01T00:00:00Z",
    GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z",
  });
  function git(args) {
    const result = spawnSync(
      "git",
      [
        "-c",
        "user.name=Review Fixture",
        "-c",
        "user.email=review@example.test",
        "-c",
        "core.hooksPath=" + hooks,
        "-c",
        "core.attributesFile=" + configuration,
        "-c",
        "core.autocrlf=false",
        "-c",
        "core.fsmonitor=false",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "tag.gpgsign=false",
        "-c",
        "credential.helper=",
        ...args,
      ],
      {
        cwd: fixture,
        env,
        encoding: "utf8",
        timeout: 20000,
        windowsHide: true,
      },
    );
    if (result.error || result.status !== 0)
      throw new Error("Fixture Git command failed: " + args[0]);
    return result.stdout.trim();
  }
  git(["init", "--initial-branch=main"]);
  await fs.writeFile(
    path.join(fixture, "sample.ts"),
    'export const greeting = "Hello";\n',
  );
  git(["add", "--", "sample.ts"]);
  git(["commit", "-m", "test: initialize review fixture"]);
  await fs.writeFile(
    path.join(fixture, "sample.ts"),
    'export const greeting = "Hello, reviewer";\n',
  );
  return { fixture, git, env };
}
module.exports = { createGitFixture };
