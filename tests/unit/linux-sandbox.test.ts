import { expect, it } from "vitest";
import {
  mkdtemp,
  mkdir,
  readdir,
  realpath,
  rm,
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
  };
const hosted = {
  CI: "true",
  GITHUB_ACTIONS: "true",
  RUNNER_OS: "Linux",
  RUNNER_ENVIRONMENT: "github-hosted",
};

it("refuses manual execution before creating output or invoking privileged setup", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "selfreview-linux-fence-"));
  try {
    const result = spawnSync(process.execPath, [helper, "setup"], {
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
