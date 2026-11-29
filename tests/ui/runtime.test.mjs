import assert from "node:assert/strict";
import test from "node:test";
import { newestStableVersion } from "./runtime.mjs";
test("selects the newest exact stable version numerically rather than trusting cache or lexical order", () => {
  assert.equal(newestStableVersion(["1.9.0", "1.10.0", "1.8.2"]), "1.10.0");
});
test("fails closed for empty, malformed or pre-release-only official release payloads", () => {
  for (const payload of [
    null,
    {},
    [],
    ["1.90.0", "invalid"],
    ["1.91.0-insider"],
    ["../../cached"],
  ])
    assert.throws(() => newestStableVersion(payload));
});

test("accepts the actual official legacy release-list suffixes while selecting the newest stable release", () => {
  assert.equal(
    newestStableVersion([
      "1.148.0",
      "1.147.3",
      "0.10.6-release",
      "0.10.1-preview",
      "0.10.0-preview",
      "0.8.0-preview",
    ]),
    "1.148.0",
  );
});

test("rejects existing portable data and inherited portable-mode overrides before any executable launch", async (context) => {
  const fs = await import("node:fs/promises"),
    os = await import("node:os"),
    path = await import("node:path");
  const { assertIsolatedExecutable } = await import("./runtime.mjs");
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), "selfreview-ui-portable-check-"),
  );
  context.after(() => fs.rm(root, { recursive: true, force: true }));
  const executable = path.join(root, "Code.exe");
  await fs.writeFile(executable, "neutral test file; never executed");
  await fs.mkdir(path.join(root, "data"));
  await assert.rejects(assertIsolatedExecutable(executable, {}, "win32"));
  await fs.rmdir(path.join(root, "data"));
  await assert.rejects(
    assertIsolatedExecutable(
      executable,
      { VSCODE_PORTABLE: "owner-data" },
      "win32",
    ),
  );
  await assert.rejects(
    assertIsolatedExecutable(
      executable,
      { vscode_portable: "owner-data" },
      "win32",
    ),
  );
  await assert.doesNotReject(assertIsolatedExecutable(executable, {}, "win32"));
  const mac = path.join(
    root,
    "Visual Studio Code.app",
    "Contents",
    "MacOS",
    "Electron",
  );
  await fs.mkdir(path.dirname(mac), { recursive: true });
  await fs.writeFile(mac, "neutral test file; never executed");
  await fs.mkdir(path.join(root, "code-portable-data"));
  await assert.rejects(assertIsolatedExecutable(mac, {}, "darwin"));
});

for (const platform of ["win32", "linux", "darwin"]) {
  test(`rejects portable data through a directory alias on ${platform}`, async (context) => {
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const { assertIsolatedExecutable } = await import("./runtime.mjs");
    const root = await fs.mkdtemp(
      path.join(os.tmpdir(), "selfreview-ui-portable-alias-"),
    );
    context.after(() => fs.rm(root, { recursive: true, force: true }));
    const bundle =
      platform === "darwin" ? "Visual Studio Code.app" : "application";
    const realBundle = path.join(root, "real", bundle);
    const aliasBundle = path.join(root, "alias", bundle);
    const executableSuffix =
      platform === "darwin" ? ["Contents", "MacOS", "Electron"] : ["Code.exe"];
    const executable = path.join(realBundle, ...executableSuffix);
    await fs.mkdir(path.dirname(executable), { recursive: true });
    await fs.writeFile(executable, "neutral test file; never executed");
    await fs.mkdir(path.dirname(aliasBundle), { recursive: true });
    await fs.symlink(
      realBundle,
      aliasBundle,
      process.platform === "win32" ? "junction" : "dir",
    );
    const portableData =
      platform === "darwin"
        ? path.join(root, "real", "code-portable-data")
        : path.join(realBundle, "data");
    await fs.mkdir(portableData);
    await assert.rejects(
      assertIsolatedExecutable(
        path.join(aliasBundle, ...executableSuffix),
        {},
        platform,
      ),
      /Portable VS Code data exists/,
    );
    await fs.rmdir(portableData);
    await assert.doesNotReject(
      assertIsolatedExecutable(
        path.join(aliasBundle, ...executableSuffix),
        {},
        platform,
      ),
    );
  });
}
