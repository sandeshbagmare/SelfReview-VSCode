import path from "node:path";

/** Reads the shared local/CI interface before launching or creating a fixture. */
export function readOptions(argv, env, repoRoot) {
  const values = new Map();
  const valued = new Set([
    "--vscode-version",
    "--vscode-executable",
    "--artifacts-dir",
  ]);
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if ((!valued.has(key) && key !== "--require-clean") || values.has(key)) {
      throw new Error(`Unknown or repeated UI option: ${key}`);
    }
    if (key === "--require-clean") {
      values.set(key, true);
      continue;
    }
    const value = argv[++i];
    if (!value || value.startsWith("--"))
      throw new Error(`Missing value for ${key}`);
    values.set(key, value);
  }
  const version =
    values.get("--vscode-version") || env.VSCODE_VERSION || "stable";
  if (!/^(stable|\d+\.\d+\.\d+(?:-[\w.-]+)?)$/.test(version)) {
    throw new Error(
      "VSCODE_VERSION must be stable or an exact semantic version.",
    );
  }
  const executable =
    values.get("--vscode-executable") || env.VSCODE_EXECUTABLE_PATH;
  return {
    version,
    executable: executable ? path.resolve(repoRoot, executable) : undefined,
    artifactsBase: path.resolve(
      repoRoot,
      values.get("--artifacts-dir") ||
        env.SELFREVIEW_ARTIFACTS_DIR ||
        "tests/ui/artifacts",
    ),
    requireClean:
      values.has("--require-clean") || env.CI === "true" || env.CI === "1",
  };
}

/** Authorizes cleanup only after both paths have been resolved with realpath. */
export function isOwnedTempDirectory(candidate, temporaryRoot) {
  const relative = path.relative(
    path.resolve(temporaryRoot),
    path.resolve(candidate),
  );
  return (
    relative.startsWith("selfreview-ui-") &&
    relative.length > "selfreview-ui-".length &&
    !relative.includes(path.sep)
  );
}

/** Prevents inherited Git overrides/config from escaping the generated fixture. */
export function isolatedGitEnvironment(environment) {
  return {
    ...Object.fromEntries(
      Object.entries(environment).filter(([key]) => !/^git_/i.test(key)),
    ),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
  };
}
