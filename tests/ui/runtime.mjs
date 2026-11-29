import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs/promises";
import { downloadAndUnzipVSCode } from "@vscode/test-electron";

/** Validates the official release payload and prevents lexical-version/cache fallback. */
export function newestStableVersion(payload) {
  assert(
    Array.isArray(payload) && payload.length > 0 && payload.length <= 10000,
    "Official stable release list is empty or invalid",
  );
  assert(
    payload.every(
      (value) =>
        typeof value === "string" &&
        /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(value),
    ),
    "Official stable release list contains invalid versions",
  );
  const candidates = payload.filter((value) => /^\d+\.\d+\.\d+$/.test(value));
  assert(
    candidates.length > 0,
    "Official stable release list has no exact stable version",
  );
  return candidates.sort((left, right) => {
    const a = left.split(".").map(Number),
      b = right.split(".").map(Number);
    return b[0] - a[0] || b[1] - a[1] || b[2] - a[2];
  })[0];
}

/** Resolves an exact official version before invoking the pinned downloader. */
export async function resolveVSCode(options, repo) {
  const requestedVersion = options.version || "stable";
  let version = requestedVersion;
  const source =
    requestedVersion === "stable"
      ? "official-stable-release-api"
      : "exact-version";
  if (requestedVersion === "stable") {
    const response = await fetch(
      "https://update.code.visualstudio.com/api/releases/stable",
      { signal: AbortSignal.timeout(30000) },
    );
    assert(
      response.ok,
      `Official stable release lookup failed: HTTP ${response.status}`,
    );
    const body = await response.text();
    assert(
      body.length <= 1048576,
      "Official stable release list exceeds the allowed size",
    );
    version = newestStableVersion(JSON.parse(body));
  }
  assert(
    /^\d+\.\d+\.\d+$/.test(version),
    "An exact VS Code release version is required",
  );
  const executablePath =
    options.executable ||
    (await downloadAndUnzipVSCode({
      version,
      cachePath: path.join(repo, ".vscode-test"),
    }));
  await assertIsolatedExecutable(executablePath);
  return {
    executablePath,
    version,
    requestedVersion,
    source,
    executableSource: options.executable
      ? "provided-executable"
      : "official-test-electron-downloader",
    resolvedAt: new Date().toISOString(),
  };
}

/** Rejects portable mode before a provided executable can touch its owner data. */
export async function assertIsolatedExecutable(
  executablePath,
  environment = process.env,
  platform = process.platform,
) {
  assert(
    !Object.entries(environment).some(
      ([key, value]) => key.toLowerCase() === "vscode_portable" && value,
    ),
    "Inherited VSCODE_PORTABLE is not an isolated test profile",
  );
  let parent = path.dirname(await fs.realpath(executablePath));
  if (platform === "darwin") {
    while (
      !parent.toLowerCase().endsWith(".app") &&
      path.dirname(parent) !== parent
    )
      parent = path.dirname(parent);
    assert(
      parent.toLowerCase().endsWith(".app"),
      "macOS test executable must be inside the official application bundle",
    );
    parent = path.dirname(parent);
  }
  const portableData = path.join(
    parent,
    platform === "darwin" ? "code-portable-data" : "data",
  );
  try {
    await fs.lstat(portableData);
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  throw new Error(
    "Portable VS Code data exists beside the test executable; use an isolated official test cache",
  );
}
