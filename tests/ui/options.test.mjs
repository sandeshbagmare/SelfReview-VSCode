import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { readOptions, isOwnedTempDirectory } from "./options.mjs";
const repo = path.resolve("fixture-repository");
test("defaults to the official stable resolver and repository artifact directory", () => {
  const value = readOptions([], {}, repo);
  assert.equal(value.version, "stable");
  assert.equal(value.executable, undefined);
  assert.equal(
    value.artifactsBase,
    path.join(repo, "tests", "ui", "artifacts"),
  );
  assert.equal(value.requireClean, false);
});
test("CLI parameters override shared CI environment values", () => {
  const value = readOptions(
    [
      "--vscode-version",
      "1.90.0",
      "--vscode-executable",
      "cache/Code.exe",
      "--artifacts-dir",
      "evidence",
      "--require-clean",
    ],
    {
      VSCODE_VERSION: "stable",
      VSCODE_EXECUTABLE_PATH: "other",
      SELFREVIEW_ARTIFACTS_DIR: "other-evidence",
    },
    repo,
  );
  assert.equal(value.version, "1.90.0");
  assert.equal(value.executable, path.resolve(repo, "cache/Code.exe"));
  assert.equal(value.artifactsBase, path.resolve(repo, "evidence"));
  assert.equal(value.requireClean, true);
});
test("shared environment interface sets version, executable, artifacts and CI clean gate", () => {
  const value = readOptions(
    [],
    {
      VSCODE_VERSION: "1.90.0",
      VSCODE_EXECUTABLE_PATH: "cached-code",
      SELFREVIEW_ARTIFACTS_DIR: "ci-artifacts",
      CI: "true",
    },
    repo,
  );
  assert.equal(value.version, "1.90.0");
  assert.equal(value.executable, path.resolve(repo, "cached-code"));
  assert.equal(value.artifactsBase, path.resolve(repo, "ci-artifacts"));
  assert.equal(value.requireClean, true);
});
test("invalid or ambiguous options fail before any browser or filesystem mutation", () => {
  for (const argv of [
    ["--unknown"],
    ["--vscode-version"],
    ["--vscode-version", "../../other"],
    ["--vscode-version", "1.90.0", "--vscode-version", "stable"],
  ])
    assert.throws(() => readOptions(argv, {}, repo));
});
test("cleanup authorizes only a generated direct child of the actual temporary root", () => {
  const base = path.resolve("temporary-root");
  assert.equal(
    isOwnedTempDirectory(path.join(base, "selfreview-ui-abcdef"), base),
    true,
  );
  for (const value of [
    base,
    path.join(base, "other"),
    path.join(base, "selfreview-ui-"),
    path.join(base, "selfreview-ui-x", "nested"),
    path.join(base + "-sibling", "selfreview-ui-x"),
  ])
    assert.equal(isOwnedTempDirectory(value, base), false, value);
});

test("source and app environments cannot be redirected by inherited Git overrides, including Windows case variants", async () => {
  const { isolatedGitEnvironment } = await import("./options.mjs");
  const clean = isolatedGitEnvironment({
    PATH: "neutral-path",
    GIT_DIR: "owner-repo",
    git_work_tree: "owner-tree",
    Git_Config_Global: "owner-config",
    GIT_CONFIG_COUNT: "1",
  });
  assert.equal(clean.PATH, "neutral-path");
  for (const key of [
    "GIT_DIR",
    "git_work_tree",
    "Git_Config_Global",
    "GIT_CONFIG_COUNT",
  ])
    assert.equal(key in clean, false, key);
  assert.equal(clean.GIT_CONFIG_NOSYSTEM, "1");
  assert.equal(clean.GIT_TERMINAL_PROMPT, "0");
});

test("isolated environment works with the actual platform Git and cannot mislabel source provenance", async () => {
  const { spawnSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const { isolatedGitEnvironment } = await import("./options.mjs");
  const repository = fileURLToPath(new URL("../../", import.meta.url));
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    cwd: repository,
    env: isolatedGitEnvironment(process.env),
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(path.resolve(result.stdout.trim()), path.resolve(repository));
});
