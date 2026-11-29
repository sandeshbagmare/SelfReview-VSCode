import { expect, it } from "vitest";
import {
  mkdtemp,
  link,
  mkdir,
  readdir,
  realpath,
  rm,
  readFile,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";

const helper = fileURLToPath(
  new URL("../ci/linux-sandbox.mjs", import.meta.url),
);
type GitHubCommandFile = {
  handle: import("node:fs/promises").FileHandle;
  path: string;
  inode: string;
  device: string;
  uid: number;
};
const load = () =>
  createRequire(import.meta.url)(helper) as {
    assertGitHubLinux(
      env: Record<string, string | undefined>,
      platform: string,
      arch: string,
      uid: number,
    ): void;
    resolveHeadlessShell(cache: string, revision: string): Promise<string>;
    resolveInstalledHeadlessShell(cache: string): Promise<string>;
    headlessProfile(executable: string): string;
    assertOfficialAcquisition(
      runtime: Record<string, unknown>,
      requested: string,
      env: Record<string, string | undefined>,
    ): void;
    vscodeSandboxFiles(
      repo: string,
      runtime: Record<string, unknown>,
    ): Promise<{
      code: Record<string, unknown>;
      helper: Record<string, unknown>;
    }>;
    assertSandboxMount(result: Record<string, unknown>, helper: string): void;
    assertPreparedVSCode(
      before: {
        code: Record<string, unknown>;
        helper: Record<string, unknown>;
      },
      after: { code: Record<string, unknown>; helper: Record<string, unknown> },
    ): void;
    openGitHubEnvironment(
      env: Record<string, string | undefined>,
      uid: number,
    ): Promise<GitHubCommandFile>;
    publishVSCodePath(
      file: GitHubCommandFile,
      executable: string,
    ): Promise<void>;
  };
const hosted = {
  CI: "true",
  GITHUB_ACTIONS: "true",
  RUNNER_OS: "Linux",
  RUNNER_ENVIRONMENT: "github-hosted",
};

it.each(["setup", "setup-vscode"])(
  "refuses manual %s before creating output or invoking privileged setup",
  async (action) => {
    const temporary = await mkdtemp(join(tmpdir(), "selfreview-linux-fence-"));
    try {
      const result = spawnSync(process.execPath, [helper, action], {
        cwd: temporary,
        env: { ...process.env, ...hosted, GITHUB_ACTIONS: "false" },
        encoding: "utf8",
        timeout: 10000,
        windowsHide: true,
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(
        "requires a non-root GitHub-hosted Linux x64 job",
      );
      expect(await readdir(temporary)).toEqual([]);
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  },
);

const acquisition = {
  version: "1.90.0",
  requestedVersion: "1.90.0",
  source: "exact-version",
  executableSource: "official-test-electron-downloader",
};

it("requires official acquisition and rejects inherited executable or sandbox overrides including empty values", () => {
  const { assertOfficialAcquisition } = load();
  expect(() =>
    assertOfficialAcquisition(acquisition, "1.90.0", {}),
  ).not.toThrow();
  expect(() =>
    assertOfficialAcquisition(
      {
        ...acquisition,
        version: "1.148.0",
        requestedVersion: "stable",
        source: "official-stable-release-api",
      },
      "stable",
      {},
    ),
  ).not.toThrow();
  for (const env of [
    { VSCODE_EXECUTABLE_PATH: "/tmp/code" },
    { vscode_executable_path: "" },
    { CHROME_DEVEL_SANDBOX: "" },
    { CHROME_DEVEL_SANDBOX: "/tmp/helper" },
  ])
    expect(() => assertOfficialAcquisition(acquisition, "1.90.0", env)).toThrow(
      /inherited/,
    );
  for (const runtime of [
    { ...acquisition, executableSource: "provided-executable" },
    { ...acquisition, version: "1.91.0" },
    { ...acquisition, requestedVersion: "stable" },
    { ...acquisition, source: "cache-guess" },
  ])
    expect(() => assertOfficialAcquisition(runtime, "1.90.0", {})).toThrow(
      /official|version|source/,
    );
});

async function vscodeFixture() {
  const repo = await realpath(
    await mkdtemp(join(tmpdir(), "selfreview-vscode-sandbox-")),
  );
  const directory = join(repo, ".vscode-test", "vscode-linux-x64-1.90.0");
  await mkdir(directory, { recursive: true });
  const code = join(directory, "code");
  const shipped = join(directory, "chrome-sandbox");
  await writeFile(code, "official application fixture", { mode: 0o755 });
  await writeFile(shipped, "adjacent shipped helper fixture", { mode: 0o755 });
  return {
    repo,
    directory,
    code,
    shipped,
    runtime: { ...acquisition, executablePath: code },
  };
}

it("accepts only the exact canonical Code and single-link adjacent shipped helper", async () => {
  const fixture = await vscodeFixture();
  try {
    const files = await load().vscodeSandboxFiles(
      fixture.repo,
      fixture.runtime,
    );
    expect(files.code.path).toBe(fixture.code);
    expect(files.helper.path).toBe(fixture.shipped);
    expect(files.helper.links).toBe(1);
    expect(files.helper.sha256).toMatch(/^[0-9a-f]{64}$/);
    await link(fixture.shipped, join(fixture.repo, "other-helper-name"));
    await expect(
      load().vscodeSandboxFiles(fixture.repo, fixture.runtime),
    ).rejects.toThrow(/single-link/);
  } finally {
    await rm(fixture.repo, { recursive: true, force: true });
  }
});

it("rejects a version-directory link escaping the repository cache", async () => {
  const fixture = await vscodeFixture();
  try {
    const outside = join(fixture.repo, "outside");
    await mkdir(outside);
    await writeFile(join(outside, "code"), "other code", { mode: 0o755 });
    await writeFile(join(outside, "chrome-sandbox"), "other helper", {
      mode: 0o755,
    });
    await rm(fixture.directory, { recursive: true });
    await symlink(
      outside,
      fixture.directory,
      process.platform === "win32" ? "junction" : "dir",
    );
    await expect(
      load().vscodeSandboxFiles(fixture.repo, fixture.runtime),
    ).rejects.toThrow(/canonical/);
  } finally {
    await rm(fixture.repo, { recursive: true, force: true });
  }
});

it("rejects missing, non-file and wrong-version helper layouts", async () => {
  const fixture = await vscodeFixture();
  try {
    await expect(
      load().vscodeSandboxFiles(fixture.repo, {
        ...fixture.runtime,
        version: "1.91.0",
      }),
    ).rejects.toThrow(/version|canonical/);
    await rm(fixture.shipped);
    await expect(
      load().vscodeSandboxFiles(fixture.repo, fixture.runtime),
    ).rejects.toThrow();
    await mkdir(fixture.shipped);
    await expect(
      load().vscodeSandboxFiles(fixture.repo, fixture.runtime),
    ).rejects.toThrow(/regular/);
  } finally {
    await rm(fixture.repo, { recursive: true, force: true });
  }
});

it("requires a known writable executable mount without disabling setuid", () => {
  const { assertSandboxMount } = load();
  const result = (options: string, fstype = "ext4") => ({
    status: 0,
    stdout: JSON.stringify({ filesystems: [{ target: "/", fstype, options }] }),
  });
  expect(() =>
    assertSandboxMount(
      result("rw,relatime,discard"),
      "/home/runner/code/chrome-sandbox",
    ),
  ).not.toThrow();
  for (const bad of [
    result("rw,nosuid"),
    result("rw,noexec"),
    result("ro,relatime"),
    result(""),
    result("rw", "unknown"),
    { status: 1, stdout: "" },
    { status: 0, stdout: "not json" },
    { status: 0, stdout: '{"filesystems":[]}' },
  ])
    expect(() =>
      assertSandboxMount(bad, "/home/runner/code/chrome-sandbox"),
    ).toThrow();
});

it("verifies helper root permissions while rejecting changed bytes, inode or Code permissions", async () => {
  const fixture = await vscodeFixture();
  try {
    const { vscodeSandboxFiles, assertPreparedVSCode } = load();
    const before = await vscodeSandboxFiles(fixture.repo, fixture.runtime);
    const after = {
      code: { ...before.code },
      helper: { ...before.helper, uid: 0, gid: 0, mode: "4755" },
    };
    expect(() => assertPreparedVSCode(before, after)).not.toThrow();
    for (const changed of [
      { ...after, helper: { ...after.helper, inode: "other" } },
      { ...after, helper: { ...after.helper, mode: "755" } },
      { ...after, code: { ...after.code, mode: "4755" } },
    ])
      expect(() => assertPreparedVSCode(before, changed)).toThrow();
    await writeFile(fixture.shipped, "changed helper content");
    const changed = await vscodeSandboxFiles(fixture.repo, fixture.runtime);
    await expect(
      Promise.resolve().then(() =>
        assertPreparedVSCode(before, {
          ...changed,
          helper: { ...changed.helper, uid: 0, gid: 0, mode: "4755" },
        }),
      ),
    ).rejects.toThrow();
  } finally {
    await rm(fixture.repo, { recursive: true, force: true });
  }
});

it("appends only one safe executable assignment to the owned existing GitHub command file", async () => {
  const temporary = await realpath(
    await mkdtemp(join(tmpdir(), "selfreview-github-env-")),
  );
  const file = join(temporary, "set_env_owned");
  await writeFile(file, "EXISTING=value\n");
  const env = {
    RUNNER_TEMP: temporary,
    GITHUB_ENV: file,
    VSCODE_VERSION: "stable",
  };
  const commandFile = await load().openGitHubEnvironment(
    env,
    (await stat(temporary)).uid,
  );
  try {
    await expect(
      load().publishVSCodePath(commandFile, "/tmp/code\nOTHER=injected"),
    ).rejects.toThrow(/path/);
    await load().publishVSCodePath(
      commandFile,
      "/home/runner/work/repo/.vscode-test/vscode-linux-x64-1.148.0/code",
    );
    expect(await readFile(file, "utf8")).toBe(
      "EXISTING=value\nVSCODE_EXECUTABLE_PATH=/home/runner/work/repo/.vscode-test/vscode-linux-x64-1.148.0/code\n",
    );
    expect(env.VSCODE_VERSION).toBe("stable");
  } finally {
    await commandFile.handle.close();
    await rm(temporary, { recursive: true, force: true });
  }
});

it("refuses outside, linked, non-file and wrong-owner GitHub command destinations without modifying them", async () => {
  const temporary = await realpath(
    await mkdtemp(join(tmpdir(), "selfreview-github-env-fence-")),
  );
  const owned = join(temporary, "owned");
  await mkdir(owned);
  const outside = join(temporary, "outside");
  const inside = join(owned, "set_env");
  await writeFile(outside, "outside unchanged\n");
  await writeFile(inside, "inside unchanged\n");
  const uid = (await stat(owned)).uid;
  try {
    await expect(
      load().openGitHubEnvironment(
        { RUNNER_TEMP: owned, GITHUB_ENV: outside },
        uid,
      ),
    ).rejects.toThrow(/owned|canonical/);
    await expect(
      load().openGitHubEnvironment(
        { RUNNER_TEMP: owned, GITHUB_ENV: inside },
        uid + 1,
      ),
    ).rejects.toThrow(/owner|owned/);
    await expect(
      load().openGitHubEnvironment(
        { RUNNER_TEMP: owned, GITHUB_ENV: owned },
        uid,
      ),
    ).rejects.toThrow(/regular|owned/);
    await link(inside, join(owned, "linked-command"));
    await expect(
      load().openGitHubEnvironment(
        { RUNNER_TEMP: owned, GITHUB_ENV: inside },
        uid,
      ),
    ).rejects.toThrow(/single-link|regular/);
    expect(await readFile(outside, "utf8")).toBe("outside unchanged\n");
    expect(await readFile(inside, "utf8")).toBe("inside unchanged\n");
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

it("permits only the expected non-root hosted Linux job", () => {
  const { assertGitHubLinux } = load();
  expect(() => assertGitHubLinux(hosted, "linux", "x64", 1001)).not.toThrow();
  for (const [env, platform, arch, uid] of [
    [{ ...hosted, CI: "false" }, "linux", "x64", 1001],
    [{ ...hosted, GITHUB_ACTIONS: undefined }, "linux", "x64", 1001],
    [{ ...hosted, RUNNER_ENVIRONMENT: "self-hosted" }, "linux", "x64", 1001],
    [{ ...hosted, RUNNER_OS: "Windows" }, "linux", "x64", 1001],
    [hosted, "win32", "x64", 1001],
    [hosted, "linux", "arm64", 1001],
    [hosted, "linux", "x64", 0],
  ] as const)
    expect(() => assertGitHubLinux(env, platform, arch, uid)).toThrow(
      /requires/,
    );
});

it("attaches the userns allowance only to the literal headless executable", () => {
  const { headlessProfile } = load();
  expect(
    headlessProfile(
      "/home/runner/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell",
    ),
  ).toBe(
    'abi <abi/4.0>,\ninclude <tunables/global>\nprofile selfreview-ci-headless "/home/runner/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell" flags=(unconfined) {\n  userns,\n}\n',
  );
  for (const unsafe of [
    "/tmp/chrome*",
    '/tmp/chrome" { capability, }',
    "/tmp/chrome\nprofile injected /bin/** {}",
    "/tmp/chrome\\escape",
    "/tmp/../bin/chrome-headless-shell",
    "relative/chrome-headless-shell",
    "/tmp/chrome headless shell",
  ])
    expect(() => headlessProfile(unsafe)).toThrow(/literal absolute/);
});

async function browserFixture() {
  const temporary = await realpath(
    await mkdtemp(join(tmpdir(), "selfreview-linux-path-")),
  );
  const cache = join(temporary, "cache");
  const executable = join(
    cache,
    "chromium_headless_shell-1255",
    "chrome-headless-shell-linux64",
    "chrome-headless-shell",
  );
  await mkdir(dirname(executable), { recursive: true });
  await writeFile(executable, "pinned test binary fixture", { mode: 0o755 });
  return { temporary, cache, executable };
}

it("resolves the pinned shell rather than regular Chrome or a stale shell", async () => {
  const { temporary, cache, executable } = await browserFixture();
  try {
    const { resolveHeadlessShell } = load();
    await expect(resolveHeadlessShell(cache, "1255")).resolves.toBe(executable);
    await expect(resolveHeadlessShell(cache, "1254")).rejects.toThrow();
    await expect(resolveHeadlessShell(cache, "../1255")).rejects.toThrow(
      /revision/,
    );
    await rm(executable);
    await mkdir(executable);
    await expect(resolveHeadlessShell(cache, "1255")).rejects.toThrow(
      /regular executable/,
    );
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

it("uses the installed Playwright manifest through its exported package root", async () => {
  const { temporary, cache, executable } = await browserFixture();
  try {
    await expect(load().resolveInstalledHeadlessShell(cache)).resolves.toBe(
      executable,
    );
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

it("rejects a real browser directory link escaping the trusted cache", async () => {
  const { temporary, cache } = await browserFixture();
  try {
    const revision = join(cache, "chromium_headless_shell-1255");
    const outside = join(temporary, "outside");
    await mkdir(join(outside, "chrome-headless-shell-linux64"), {
      recursive: true,
    });
    await writeFile(
      join(outside, "chrome-headless-shell-linux64", "chrome-headless-shell"),
      "other binary",
      { mode: 0o755 },
    );
    await rm(revision, { recursive: true });
    await symlink(
      outside,
      revision,
      process.platform === "win32" ? "junction" : "dir",
    );
    await expect(load().resolveHeadlessShell(cache, "1255")).rejects.toThrow(
      /canonical pinned/,
    );
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
