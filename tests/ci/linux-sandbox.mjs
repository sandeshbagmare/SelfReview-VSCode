import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, constants } from "node:fs";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const profileName = "selfreview-ci-headless";
const profilePath = `/etc/apparmor.d/${profileName}`;
const diagnostics = path.resolve(".test-out/diagnostics");
const statePath = path.join(diagnostics, "linux-sandbox-state.json");
const policyPaths = [
  "/sys/module/apparmor/parameters/enabled",
  "/proc/sys/kernel/apparmor_restrict_unprivileged_userns",
  "/proc/sys/kernel/unprivileged_userns_clone",
  "/proc/sys/user/max_user_namespaces",
];

/** Privileged setup is limited to the disposable hosted runner used by this CI. */
export function assertGitHubLinux(env, platform, arch, uid) {
  assert(
    platform === "linux" &&
      arch === "x64" &&
      uid > 0 &&
      ["true", "1"].includes(env.CI) &&
      env.GITHUB_ACTIONS === "true" &&
      env.RUNNER_OS === "Linux" &&
      env.RUNNER_ENVIRONMENT === "github-hosted",
    "Linux sandbox setup requires a non-root GitHub-hosted Linux x64 job",
  );
}

/** Resolve the pinned shell, never regular Chrome, stale revisions or linked files. */
export async function resolveHeadlessShell(cache, revision) {
  assert(/^\d+$/.test(revision), "Invalid pinned headless-shell revision");
  const root = await fs.realpath(cache);
  const expected = path.join(
    root,
    `chromium_headless_shell-${revision}`,
    "chrome-headless-shell-linux64",
    "chrome-headless-shell",
  );
  const actual = await fs.realpath(expected);
  assert.equal(
    actual,
    expected,
    "Expected a canonical pinned headless shell in its cache",
  );
  assert(
    (await fs.lstat(actual)).isFile(),
    "Headless shell must be a regular executable",
  );
  await fs.access(actual, constants.X_OK);
  return actual;
}

/** Read metadata beside the exported package root, not an unexported subpath. */
export async function resolveInstalledHeadlessShell(cache) {
  const packageRoot = path.dirname(
    createRequire(import.meta.url).resolve("playwright-core/package.json"),
  );
  const manifest = JSON.parse(
    await fs.readFile(path.join(packageRoot, "browsers.json"), "utf8"),
  );
  const shells = manifest.browsers.filter(
    (browser) => browser.name === "chromium-headless-shell",
  );
  assert(
    shells.length === 1 && !shells[0].revisionOverrides,
    "Pinned headless-shell metadata is unavailable or platform-dependent; update the CI resolver explicitly",
  );
  return resolveHeadlessShell(cache, shells[0].revision);
}

/** Restrict profile syntax to one literal canonical path without attachment globs. */
export function headlessProfile(executable) {
  assert(
    /^\/[a-zA-Z0-9_./-]+$/.test(executable) &&
      path.posix.normalize(executable) === executable,
    "AppArmor attachment must be a safe literal absolute canonical path",
  );
  return `abi <abi/4.0>,\ninclude <tunables/global>\nprofile ${profileName} "${executable}" flags=(unconfined) {\n  userns,\n}\n`;
}

function command(file, args) {
  const result = spawnSync(file, args, {
    encoding: "utf8",
    timeout: 10000,
    maxBuffer: 65536,
    windowsHide: true,
  });
  return {
    status: result.status,
    signal: result.signal,
    error: result.error?.message,
    stdout: result.stdout?.slice(0, 16000),
    stderr: result.stderr?.slice(0, 16000),
  };
}

function required(file, args, action) {
  const result = command(file, args);
  assert(
    result.status === 0,
    `${action} failed; this runner must support an AppArmor ABI 4.0 userns profile. ${JSON.stringify(result)}`,
  );
  return result.stdout;
}

async function policy() {
  return Object.fromEntries(
    await Promise.all(
      policyPaths.map(async (file) => [
        file,
        await fs.readFile(file, "utf8").then(
          (value) => value.trim(),
          (error) => `unavailable: ${error.code}`,
        ),
      ]),
    ),
  );
}

async function fileEvidence(file) {
  const stat = await fs.stat(file);
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return {
    path: await fs.realpath(file),
    uid: stat.uid,
    gid: stat.gid,
    mode: (stat.mode & 0o7777).toString(8),
    sha256: digest.digest("hex"),
  };
}

async function capture(phase, state) {
  const runtimeCache = path.resolve(".vscode-test");
  const codes = [];
  for (const name of (await fs.readdir(runtimeCache).catch(() => [])).slice(
    0,
    50,
  )) {
    if (!/^vscode-linux-x64-\d+\.\d+\.\d+$/.test(name)) continue;
    const executable = path.join(runtimeCache, name, "code");
    const helper = path.join(runtimeCache, name, "chrome-sandbox");
    codes.push({
      executable,
      helper: await fs.stat(helper).then(
        (stat) => ({
          uid: stat.uid,
          gid: stat.gid,
          mode: (stat.mode & 0o7777).toString(8),
        }),
        (error) => ({ unavailable: error.code }),
      ),
      mount: command("findmnt", ["-T", helper, "-o", "TARGET,FSTYPE,OPTIONS"]),
    });
  }
  const report = {
    phase,
    capturedAt: new Date().toISOString(),
    state,
    policy: await policy(),
    display: process.env.DISPLAY,
    xdgRuntimeDirectory: process.env.XDG_RUNTIME_DIR,
    chromeDevelSandboxSet: !!process.env.CHROME_DEVEL_SANDBOX,
    kernel: command("uname", ["-a"]),
    identity: command("id", []),
    apparmor: command("sudo", ["-n", "aa-status"]),
    audit: command("sudo", [
      "-n",
      "journalctl",
      "-k",
      "--since",
      `@${state.startedAt}`,
      "--no-pager",
      "-o",
      "short-iso",
      "--grep=apparmor|userns|DENIED",
      "-n",
      "200",
    ]),
    codes,
  };
  await fs.writeFile(
    path.join(diagnostics, `linux-sandbox-${phase}.json`),
    JSON.stringify(report, null, 2) + "\n",
  );
}

async function setup(state) {
  assert(
    !process.env.PLAYWRIGHT_BROWSERS_PATH,
    "Clear PLAYWRIGHT_BROWSERS_PATH; CI sandbox setup expects the pinned standard browser cache",
  );
  const cache = path.join(
    process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"),
    "ms-playwright",
  );
  const executable = await resolveInstalledHeadlessShell(cache);
  const profile = headlessProfile(executable);
  state.headless = await fileEvidence(executable);
  state.headless.mount = command("findmnt", [
    "-T",
    executable,
    "-o",
    "TARGET,FSTYPE,OPTIONS",
  ]);
  state.policyBefore = await policy();
  assert.equal(
    state.policyBefore[policyPaths[0]],
    "Y",
    "AppArmor is unavailable; inspect retained Linux diagnostics instead of disabling the browser sandbox",
  );
  const restriction = state.policyBefore[policyPaths[1]];
  assert(
    ["0", "1"].includes(restriction),
    "AppArmor userns policy is unavailable; inspect retained Linux diagnostics",
  );
  if (restriction === "0") {
    state.profile =
      "not-required: host userns restriction already off; no host policy changed";
    return;
  }
  state.parserVersion = required(
    "sudo",
    ["-n", "apparmor_parser", "--version"],
    "AppArmor parser availability check",
  );
  await fs.lstat(profilePath).then(
    () => {
      throw new Error(`Refusing to replace an existing ${profilePath}`);
    },
    (error) => {
      if (error.code !== "ENOENT") throw error;
    },
  );
  assert(
    process.env.RUNNER_TEMP,
    "RUNNER_TEMP is required for the owned profile staging directory",
  );
  const temporaryRoot = await fs.realpath(process.env.RUNNER_TEMP);
  const temporary = await fs.mkdtemp(
    path.join(temporaryRoot, "selfreview-linux-sandbox-"),
  );
  try {
    const staged = path.join(temporary, profileName);
    await fs.writeFile(staged, profile, { mode: 0o644, flag: "wx" });
    required(
      "sudo",
      [
        "-n",
        "install",
        "-o",
        "root",
        "-g",
        "root",
        "-m",
        "0644",
        "--",
        staged,
        profilePath,
      ],
      "Exact headless AppArmor profile installation",
    );
    const installed = await fs.lstat(profilePath);
    assert(
      installed.isFile() &&
        installed.uid === 0 &&
        installed.gid === 0 &&
        (installed.mode & 0o7777) === 0o644,
      "Installed AppArmor profile must be a root-owned mode-0644 regular file",
    );
    assert.equal(
      await fs.readFile(profilePath, "utf8"),
      profile,
      "Installed AppArmor profile differs from the validated exact attachment",
    );
    required(
      "sudo",
      ["-n", "apparmor_parser", "-r", profilePath],
      "AppArmor userns profile load",
    );
    required(
      "sudo",
      [
        "-n",
        "grep",
        "-Fx",
        `${profileName} (unconfined)`,
        "/sys/kernel/security/apparmor/profiles",
      ],
      "Loaded exact headless profile verification",
    );
    state.profile = {
      name: profileName,
      path: profilePath,
      contents: profile,
      loaded: true,
    };
    assert.deepEqual(
      await policy(),
      state.policyBefore,
      "Global userns/AppArmor policy changed during setup",
    );
  } finally {
    assert.equal(path.dirname(await fs.realpath(temporary)), temporaryRoot);
    await fs.rm(temporary, { recursive: true });
  }
}

async function main() {
  const [action, phase, ...extra] = process.argv.slice(2);
  assert(
    !extra.length &&
      ((action === "setup" && !phase) ||
        (action === "diagnostics" &&
          ["after-coverage", "after-native", "after-ui"].includes(phase))),
    "Use linux-sandbox.mjs setup or diagnostics after-coverage|after-native|after-ui",
  );
  assertGitHubLinux(
    process.env,
    process.platform,
    process.arch,
    process.getuid?.(),
  );
  await fs.mkdir(diagnostics, { recursive: true });
  const state =
    action === "setup"
      ? { startedAt: Math.floor(Date.now() / 1000) }
      : JSON.parse(await fs.readFile(statePath, "utf8"));
  assert(
    Number.isSafeInteger(state.startedAt) &&
      state.startedAt > Date.now() / 1000 - 86400 &&
      state.startedAt <= Date.now() / 1000,
    "Missing or invalid bounded diagnostic start time",
  );
  if (action === "diagnostics") return capture(phase, state);
  await fs.writeFile(statePath, JSON.stringify(state, null, 2) + "\n");
  await capture("before-setup", state);
  try {
    await setup(state);
  } catch (error) {
    state.error = error.message;
    throw error;
  } finally {
    await fs.writeFile(statePath, JSON.stringify(state, null, 2) + "\n");
    await capture("after-setup", state);
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
