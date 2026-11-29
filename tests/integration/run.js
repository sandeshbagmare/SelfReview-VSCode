const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { _electron } = require("playwright");
const esbuild = require("esbuild");
const { createGitFixture } = require("../fixtures/git");

async function main() {
  const repository = path.resolve(__dirname, "../..");
  const { isolatedGitEnvironment, readOptions } =
    await import("../ui/options.mjs");
  const { resolveVSCode } = await import("../ui/runtime.mjs");
  const { trustGeneratedFixture, assertSafeLaunch } =
    await import("../ui/workbench.mjs");
  const options = readOptions(
    process.argv.slice(2),
    {
      ...process.env,
      SELFREVIEW_ARTIFACTS_DIR:
        process.env.SELFREVIEW_ARTIFACTS_DIR || "tests/integration/artifacts",
    },
    repository,
  );
  const metadataEnv = isolatedGitEnvironment(process.env);
  function sourceGit(args) {
    const result = spawnSync("git", ["-c", "core.fsmonitor=false", ...args], {
      cwd: repository,
      encoding: "utf8",
      env: metadataEnv,
      timeout: 20000,
      windowsHide: true,
    });
    if (result.error || result.status !== 0)
      throw new Error("Source metadata Git command failed: " + args[0]);
    return result.stdout;
  }
  const source = sourceGit(["rev-parse", "HEAD"]).trim();
  if (!/^[0-9a-f]{40,64}$/.test(source))
    throw new Error("Source identity was not returned by Git");
  const dirty = sourceGit(["status", "--short"]);
  if (options.requireClean && dirty.trim())
    throw new Error("Native integration requires a clean source checkout");
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), "selfreview-integration-"),
  );
  const { fixture, env: fixtureEnv } = await createGitFixture(root);
  const profile = path.join(root, "profile");
  const extensions = path.join(root, "extensions");
  await fs.mkdir(path.join(profile, "User"), { recursive: true });
  await fs.mkdir(extensions);
  await fs.writeFile(
    path.join(profile, "User/settings.json"),
    JSON.stringify({
      "telemetry.telemetryLevel": "off",
      "update.mode": "none",
      "extensions.autoCheckUpdates": false,
      "extensions.autoUpdate": false,
      "workbench.startupEditor": "none",
      "window.titleBarStyle": "custom",
    }),
  );
  const runtime = await resolveVSCode(options, repository);
  const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}-${source.slice(0, 8)}-${crypto.randomUUID().slice(0, 8)}`;
  const artifacts = path.join(
    options.artifactsBase,
    runId,
    process.platform,
    runtime.version,
    "extension-host",
  );
  await fs.mkdir(artifacts, { recursive: true });
  const suite = path.join(repository, ".test-out/integration/suite.cjs");
  await esbuild.build({
    entryPoints: [path.join(__dirname, "suite.ts")],
    bundle: true,
    platform: "node",
    target: "node20",
    format: "cjs",
    external: ["vscode"],
    outfile: suite,
    sourcemap: true,
  });
  const hash = async (file) =>
    crypto
      .createHash("sha256")
      .update(await fs.readFile(path.join(repository, file)))
      .digest("hex");
  const report = {
    status: "failed",
    mechanism: "official-download-and-native-extensionTestsPath-protocol",
    source,
    dirty,
    sourceCleanRequired: options.requireClean,
    runId,
    artifacts,
    runtime,
    orchestrationNode: process.version,
    lockfileSha256: await hash("package-lock.json"),
    bundleSha256: await hash("out/extension.js"),
    actions: [],
  };
  const output = path.join(artifacts, "host-result.json");
  const control = path.join(root, "launch-validated.json");
  let app;
  let page;
  const commonArgs = [
    "--new-window",
    "--user-data-dir=" + profile,
    "--extensions-dir=" + extensions,
    "--skip-welcome",
    "--skip-release-notes",
    "--disable-extensions",
    "--extensionDevelopmentPath=" + repository,
  ];
  try {
    app = await _electron.launch({
      executablePath: runtime.executablePath,
      chromiumSandbox: true,
      timeout: 45000,
      args: [...commonArgs, fixture],
      env: fixtureEnv,
    });
    page = await app.firstWindow();
    await page.waitForFunction(
      () => document.title.includes("fixture"),
      undefined,
      { timeout: 30000 },
    );
    report.trustBootstrap = await assertSafeLaunch(app, { profile, fixture });
    await trustGeneratedFixture(page, app, profile, report);
    await app.close();
    app = undefined;
    app = await _electron.launch({
      executablePath: runtime.executablePath,
      chromiumSandbox: true,
      timeout: 45000,
      args: [...commonArgs, "--extensionTestsPath=" + suite, fixture],
      env: {
        ...fixtureEnv,
        SELFREVIEW_FIXTURE: fixture,
        SELFREVIEW_INTEGRATION_RESULT: output,
        SELFREVIEW_INTEGRATION_CONTROL: control,
      },
    });
    const window = await app.firstWindow();
    page = window;
    await window.waitForFunction(
      () => document.title.includes("fixture"),
      undefined,
      { timeout: 30000 },
    );
    report.safeLaunch = await assertSafeLaunch(app, { profile, fixture });
    let ready;
    const readyDeadline = Date.now() + 30000;
    while (Date.now() < readyDeadline && !ready) {
      try {
        ready = JSON.parse(await fs.readFile(output + ".ready.json", "utf8"));
      } catch {}
      if (!ready) await new Promise((accept) => setTimeout(accept, 50));
    }
    if (!ready)
      throw new Error("Actual extension-host suite did not become ready");
    report.initialHostTrust = ready.trusted;
    if (!ready.trusted)
      await trustGeneratedFixture(window, app, profile, report);
    await fs.writeFile(control, JSON.stringify({ launchValidated: true }));
    const child = app.process();
    const exitCode = await new Promise((accept, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Extension-host protocol did not finish")),
        90000,
      );
      if (child.exitCode !== null) {
        clearTimeout(timeout);
        accept(child.exitCode);
        return;
      }
      child.once("exit", (code) => {
        clearTimeout(timeout);
        accept(code);
      });
    });
    const host = JSON.parse(await fs.readFile(output, "utf8"));
    report.host = host;
    if (exitCode !== 0 || host.status !== "passed")
      throw new Error("Real extension-host suite failed");
    if (host.vscode !== runtime.version)
      throw new Error(
        "Actual extension-host version differs from the resolved target",
      );
    report.sourceAtEnd = sourceGit(["rev-parse", "HEAD"]).trim();
    report.dirtyAtEnd = sourceGit(["status", "--short"]);
    report.lockfileSha256AtEnd = await hash("package-lock.json");
    report.bundleSha256AtEnd = await hash("out/extension.js");
    if (
      report.sourceAtEnd !== source ||
      report.lockfileSha256AtEnd !== report.lockfileSha256 ||
      report.bundleSha256AtEnd !== report.bundleSha256
    )
      throw new Error(
        "Source or tested inputs changed during native integration",
      );
    if (options.requireClean && report.dirtyAtEnd.trim())
      throw new Error("Source checkout became dirty during native integration");
    report.status = "passed";
  } catch (error) {
    report.error = error.message;
    if (page && !page.isClosed())
      await page
        .screenshot({ path: path.join(artifacts, "failure.png") })
        .catch(() => {});
    process.exitCode = 1;
  } finally {
    if (app) await app.close().catch(() => {});
    if (report.status === "passed") {
      await fs.rm(root, {
        recursive: true,
        force: true,
        maxRetries: 3,
        retryDelay: 200,
      });
      report.fixtureCleanup = "removed-test-owned-temp-root";
    } else report.fixtureCleanup = "retained-for-failure-diagnosis";
    await fs.writeFile(
      path.join(artifacts, "result.json"),
      JSON.stringify(report, null, 2),
    );
    console.log(JSON.stringify(report, null, 2));
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
