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

function assertSourceEnvironment(env) {
  assert(
    !Object.keys(env).some((key) =>
      ["vscode_executable_path", "chrome_devel_sandbox"].includes(
        key.toLowerCase(),
      ),
    ),
    "Refusing inherited executable or CHROME_DEVEL_SANDBOX override, including empty values",
  );
}

/** Keep official acquisition evidence separate from subsequent provided-path launches. */
export function assertOfficialAcquisition(runtime, requested, env) {
  assertSourceEnvironment(env);
  assert(
    runtime.executableSource === "official-test-electron-downloader",
    "VS Code acquisition must use the official downloader",
  );
  assert(
    /^\d+\.\d+\.\d+$/.test(runtime.version) &&
      runtime.requestedVersion === requested,
    "Official VS Code version/request mismatch",
  );
  assert(
    runtime.source ===
      (requested === "stable"
        ? "official-stable-release-api"
        : "exact-version"),
    "Official VS Code resolution source mismatch",
  );
  assert(
    requested === "stable" || runtime.version === requested,
    "Official exact VS Code version mismatch",
  );
}

/** Only the downloaded version's regular, single-link adjacent helper may be prepared. */
export async function vscodeSandboxFiles(repository, runtime) {
  assert(
    /^\d+\.\d+\.\d+$/.test(runtime.version),
    "Invalid resolved VS Code version",
  );
  const root = await fs.realpath(repository);
  const cache = path.join(root, ".vscode-test");
  assert(
    (await fs.lstat(cache)).isDirectory() &&
      (await fs.realpath(cache)) === cache,
    "VS Code cache must be canonical and repository-owned",
  );
  const code = path.join(cache, `vscode-linux-x64-${runtime.version}`, "code");
  assert.equal(
    runtime.executablePath,
    code,
    "Expected the canonical resolved VS Code version path",
  );
  const helper = path.join(path.dirname(code), "chrome-sandbox");
  for (const file of [code, helper]) {
    assert.equal(
      await fs.realpath(file),
      file,
      "VS Code and its shipped helper must be canonical nonlinked files",
    );
    const stat = await fs.lstat(file);
    assert(
      stat.isFile() && stat.nlink === 1,
      "VS Code and its shipped helper must be regular single-link files",
    );
    await fs.access(file, constants.X_OK);
  }
  return { code: await fileEvidence(code), helper: await fileEvidence(helper) };
}

/** The demonstrated hosted-runner filesystem supports setuid without a mount change. */
export function assertSandboxMount(result, helper) {
  assert(
    result.status === 0 && !result.error,
    "Cannot establish the VS Code helper mount",
  );
  const mounts = JSON.parse(result.stdout).filesystems;
  assert(
    Array.isArray(mounts) && mounts.length === 1,
    "Expected one known helper mount",
  );
  const mount = mounts[0];
  const relative =
    typeof mount.target === "string" &&
    path.posix.relative(mount.target, helper);
  const options = new Set(
    typeof mount.options === "string"
      ? mount.options.split(",").map((value) => value.trim())
      : [],
  );
  assert(
    mount.fstype === "ext4" &&
      path.posix.isAbsolute(mount.target) &&
      relative !== false &&
      relative !== ".." &&
      !relative.startsWith("../") &&
      !path.posix.isAbsolute(relative) &&
      options.has("rw") &&
      !["ro", "nosuid", "noexec"].some((option) => options.has(option)),
    "VS Code helper requires a known writable ext4 mount without nosuid/noexec; no mount policy will be changed",
  );
}

/** Ownership/mode may change only on the helper; both files' bytes and identity must survive. */
export function assertPreparedVSCode(before, after) {
  assert.deepEqual(
    after.code,
    before.code,
    "VS Code executable changed during helper preparation",
  );
  for (const key of ["path", "sha256", "device", "inode", "links", "size"])
    assert.equal(
      after.helper[key],
      before.helper[key],
      `Shipped helper ${key} changed during preparation`,
    );
  assert(
    after.helper.uid === 0 &&
      after.helper.gid === 0 &&
      after.helper.mode === "4755",
    "Shipped VS Code helper must be root:root mode 4755",
  );
}

/** Open the runner-owned command file before any privileged helper mutation. */
export async function openGitHubEnvironment(env, uid) {
  assert(
    typeof env.RUNNER_TEMP === "string" &&
      typeof env.GITHUB_ENV === "string" &&
      !/[\r\n\0]/.test(env.RUNNER_TEMP + env.GITHUB_ENV),
    "Missing or unsafe owned GitHub command paths",
  );
  const root = await fs.realpath(env.RUNNER_TEMP);
  const owner = await fs.lstat(root);
  assert(
    path.resolve(env.RUNNER_TEMP) === root &&
      path.dirname(root) !== root &&
      owner.isDirectory() &&
      owner.uid === uid,
    "RUNNER_TEMP must be a canonical owned directory",
  );
  const target = path.resolve(env.GITHUB_ENV);
  const relative = path.relative(root, target);
  assert(
    relative &&
      relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative) &&
      (await fs.realpath(target)) === target,
    "GITHUB_ENV must be canonical beneath the owned runner temp directory",
  );
  const before = await fs.lstat(target, { bigint: true });
  assert(
    before.isFile() &&
      before.nlink === 1n &&
      Number(before.uid) === uid &&
      before.size <= 1048576n,
    "GITHUB_ENV must be an owned regular single-link command file",
  );
  const contents = await fs.readFile(target, "utf8");
  assert(
    (!contents || contents.endsWith("\n")) &&
      !/^VSCODE_EXECUTABLE_PATH(?:=|<<)/m.test(contents),
    "Refusing malformed or duplicate VS Code environment assignment",
  );
  const handle = await fs.open(
    target,
    constants.O_WRONLY |
      constants.O_APPEND |
      (process.platform === "linux" ? constants.O_NOFOLLOW : 0),
  );
  try {
    const opened = await handle.stat({ bigint: true });
    assert(
      opened.dev === before.dev &&
        opened.ino === before.ino &&
        opened.nlink === 1n &&
        Number(opened.uid) === uid,
      "GITHUB_ENV identity or owner changed while opening",
    );
    return {
      handle,
      path: target,
      device: opened.dev.toString(),
      inode: opened.ino.toString(),
      uid,
    };
  } catch (error) {
    await handle.close();
    throw error;
  }
}

/** Publish only the validated executable; retain the original requested version selector. */
export async function publishVSCodePath(file, executable) {
  assert(
    /^\/[a-zA-Z0-9_./-]+$/.test(executable) &&
      path.posix.normalize(executable) === executable,
    "Unsafe executable path for GitHub environment command",
  );
  const current = await fs.lstat(file.path, { bigint: true });
  assert(
    current.isFile() &&
      current.nlink === 1n &&
      Number(current.uid) === file.uid &&
      current.dev.toString() === file.device &&
      current.ino.toString() === file.inode,
    "GITHUB_ENV identity changed before publication",
  );
  await file.handle.appendFile(
    `VSCODE_EXECUTABLE_PATH=${executable}\n`,
    "utf8",
  );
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
    `${action} failed; retain the Linux setup diagnostics. ${JSON.stringify(result)}`,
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
  const stat = await fs.stat(file, { bigint: true });
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return {
    path: await fs.realpath(file),
    uid: Number(stat.uid),
    gid: Number(stat.gid),
    mode: (stat.mode & 0o7777n).toString(8),
    device: stat.dev.toString(),
    inode: stat.ino.toString(),
    links: Number(stat.nlink),
    size: stat.size.toString(),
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

async function setupVSCode(state) {
  assertSourceEnvironment(process.env);
  const requested = process.env.VSCODE_VERSION || "stable";
  const commandFile = await openGitHubEnvironment(
    process.env,
    process.getuid(),
  );
  try {
    const { resolveVSCode } = await import("../ui/runtime.mjs");
    const runtime = await resolveVSCode({ version: requested }, process.cwd());
    assertOfficialAcquisition(runtime, requested, process.env);
    state.vscode = { acquisition: runtime, policyBefore: await policy() };
    const before = await vscodeSandboxFiles(process.cwd(), runtime);
    state.vscode.before = before;
    assert(
      before.helper.uid === process.getuid() &&
        before.helper.gid === process.getgid() &&
        before.helper.mode === "755",
      "Expected the demonstrated runner-owned mode-755 shipped helper before preparation",
    );
    const mount = command("findmnt", [
      "--json",
      "--target",
      before.helper.path,
      "--output",
      "TARGET,FSTYPE,OPTIONS",
    ]);
    state.vscode.mount = mount;
    assertSandboxMount(mount, before.helper.path);
    try {
      required(
        "sudo",
        ["-n", "chown", "--", "root:root", before.helper.path],
        "Set ownership of only the shipped VS Code helper",
      );
      required(
        "sudo",
        ["-n", "chmod", "--", "4755", before.helper.path],
        "Set mode 4755 on only the shipped VS Code helper",
      );
    } finally {
      state.vscode.after = await vscodeSandboxFiles(process.cwd(), runtime);
      state.vscode.policyAfter = await policy();
    }
    assertPreparedVSCode(before, state.vscode.after);
    assert.deepEqual(
      state.vscode.policyAfter,
      state.vscode.policyBefore,
      "Global userns/AppArmor policy changed during VS Code helper preparation",
    );
    await publishVSCodePath(commandFile, runtime.executablePath);
    state.vscode.publishedEnvironment =
      "VSCODE_EXECUTABLE_PATH only; requested version unchanged";
  } finally {
    await commandFile.handle.close();
  }
}

async function main() {
  const [action, phase, ...extra] = process.argv.slice(2);
  assert(
    !extra.length &&
      ((["setup", "setup-vscode"].includes(action) && !phase) ||
        (action === "diagnostics" &&
          ["after-coverage", "after-native", "after-ui"].includes(phase))),
    "Use linux-sandbox.mjs setup|setup-vscode or diagnostics after-coverage|after-native|after-ui",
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
  const stage = action === "setup" ? "setup" : "vscode";
  await capture(`before-${stage}`, state);
  try {
    if (action === "setup") await setup(state);
    else await setupVSCode(state);
  } catch (error) {
    state[stage === "setup" ? "error" : "vscodeSetupError"] = error.message;
    throw error;
  } finally {
    await fs.writeFile(statePath, JSON.stringify(state, null, 2) + "\n");
    await capture(`after-${stage}`, state);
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
