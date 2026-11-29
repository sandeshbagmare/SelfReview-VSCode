import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron } from "playwright";
import { resolveVSCode } from "./runtime.mjs";
import {
  modifier,
  command,
  assertSafeLaunch,
  trustGeneratedFixture,
} from "./workbench.mjs";
import {
  readOptions,
  isOwnedTempDirectory,
  isolatedGitEnvironment,
} from "./options.mjs";
import { inspectRecording } from "./inspect.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const assets = [
  "package.json",
  "package.nls.json",
  "LICENSE",
  "extension-icon.png",
  "out/extension.js",
  "media/webview.js",
  "media/webview.css",
];
const hash = async (file) =>
  createHash("sha256")
    .update(await fs.readFile(file))
    .digest("hex");
const writeJson = (file, value) =>
  fs.writeFile(file, JSON.stringify(value, null, 2) + "\n");

function git(
  args,
  cwd = repo,
  environment = isolatedGitEnvironment(process.env),
) {
  const result = spawnSync("git", ["-c", "core.fsmonitor=false", ...args], {
    cwd,
    encoding: "utf8",
    windowsHide: true,
    env: environment,
  });
  if (result.status !== 0)
    throw new Error(
      `Git ${args[0]} failed: ${result.stderr?.slice(0, 2000) || "could not start git"}`,
    );
  return result.stdout.trim();
}

function redact(text) {
  return text.replace(/nonce-[^'"\s]+/g, "nonce-<redacted>");
}

async function findReviewFrame(page) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    for (const frame of page.frames()) {
      try {
        if (
          await frame
            .getByRole("heading", { name: "SelfReview", exact: true })
            .isVisible()
        )
          return frame;
      } catch {
        /* A disposed frame is no longer a candidate. */
      }
    }
    // Poll the actual accessible landmark while VS Code creates its nested frame.
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("SelfReview did not render its actual webview heading");
}

async function connected(page, stage, directory, result) {
  const frame = await findReviewFrame(page);
  await frame
    .getByRole("status")
    .filter({ hasText: "Review workspace connected." })
    .waitFor({ timeout: 15000 });
  await frame
    .getByText(
      "The review foundation is ready. Diff and comment tools are being integrated.",
      { exact: true },
    )
    .waitFor();
  const observed = await frame.evaluate(() => {
    const main = document.querySelector("main");
    const policy =
      document.querySelector('meta[http-equiv="Content-Security-Policy"]')
        ?.content || "";
    const scripts = [...document.scripts].filter(
      (script) =>
        script.src &&
        new URL(script.src).pathname.endsWith("/media/webview.js"),
    );
    return {
      busy: main.getAttribute("aria-busy"),
      text: main.innerText,
      padding: getComputedStyle(main).paddingLeft,
      rootFont: getComputedStyle(document.documentElement).fontSize,
      bodyFont: getComputedStyle(document.body).fontSize,
      lineHeight: getComputedStyle(document.querySelector("p")).lineHeight,
      externalCssLoaded: [
        ...document.querySelectorAll('link[rel="stylesheet"]'),
      ].some(
        (link) =>
          new URL(link.href).pathname.endsWith("/media/webview.css") &&
          !!link.sheet,
      ),
      productScripts: scripts.length,
      productNonceMatches: scripts.every(
        (script) =>
          !!script.nonce && policy.includes("'nonce-" + script.nonce + "'"),
      ),
      policy,
    };
  });
  assert.equal(observed.busy, "false");
  assert.equal(observed.externalCssLoaded, true);
  assert.equal(
    parseFloat(observed.padding),
    1.5 * parseFloat(observed.rootFont),
  );
  assert(
    Math.abs(
      parseFloat(observed.lineHeight) - 1.6 * parseFloat(observed.bodyFont),
    ) < 0.11,
  );
  assert.equal(observed.productScripts, 1);
  assert.equal(observed.productNonceMatches, true);
  assert(
    !observed.policy.includes("unsafe-inline") &&
      !observed.policy.includes("unsafe-eval"),
  );
  assert(observed.policy.includes("default-src 'none'"));
  observed.policy = redact(observed.policy);
  await page.screenshot({
    path: path.join(directory, `${stage}.png`),
    scale: "css",
  });
  result.checks.push({
    stage,
    frameScheme: new URL(frame.url()).protocol,
    ...observed,
  });
  return frame;
}

async function fixture(root) {
  const folder = path.join(root, "fixture"),
    emptyConfig = path.join(root, "empty-git-config"),
    hooks = path.join(root, "empty-hooks");
  await fs.mkdir(folder);
  await fs.mkdir(hooks);
  await fs.writeFile(emptyConfig, "");
  const environment = isolatedGitEnvironment(process.env);
  Object.assign(environment, {
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: emptyConfig,
    GIT_ATTR_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
  });
  const run = (args, extra = {}) =>
    git(args, folder, { ...environment, ...extra });
  run(["init", "--initial-branch=main"]);
  for (const [key, value] of Object.entries({
    "user.name": "Review Fixture",
    "user.email": "review@example.test",
    "core.hooksPath": hooks,
    "core.attributesFile": emptyConfig,
    "core.fsmonitor": "false",
    "core.autocrlf": "false",
    "commit.gpgSign": "false",
    "tag.gpgSign": "false",
    "credential.helper": "",
  }))
    run(["config", key, value]);
  await fs.writeFile(
    path.join(folder, "sample.ts"),
    'export const greeting = "Hello";\n',
  );
  run(["add", "sample.ts"]);
  run(["commit", "-m", "test: initialize review fixture"], {
    GIT_AUTHOR_DATE: "2020-01-01T00:00:00Z",
    GIT_COMMITTER_DATE: "2020-01-01T00:00:00Z",
  });
  await fs.writeFile(
    path.join(folder, "sample.ts"),
    'export const greeting = "Hello, reviewer";\n',
  );
  return { folder, environment };
}

async function main() {
  const options = readOptions(process.argv.slice(2), process.env, repo);
  const sourceCommit = git(["rev-parse", "HEAD"]);
  const sourceStatus = git(["status", "--short"]);
  const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}-${options.version}-${sourceCommit.slice(0, 8)}-${randomUUID().slice(0, 8)}`;
  const directory = path.join(
    options.artifactsBase,
    runId,
    process.platform,
    options.version,
    "vscode",
    "foundation",
  );
  await fs.mkdir(directory, { recursive: true });
  const result = {
    kind: "foundation-ui-smoke",
    status: "failed",
    sourceCommit,
    sourceStatus,
    requestedVersion: options.version,
    sourceCleanRequired: options.requireClean,
    platform: {
      os: process.platform,
      release: os.release(),
      arch: os.arch(),
      runnerNode: process.version,
    },
    startedAt: new Date().toISOString(),
    actions: [],
    checks: [],
    console: [],
    pageErrors: [],
    assets: {},
    observationLimits: [
      "Connected/unavailable-tools UI uses the actual product transport. VS Code document rewriting prevents reliable preload capture of the exact bootstrap JSON body; no mocked response is supplied.",
    ],
    featureVerification: false,
    publicationApproved: false,
  };
  let app,
    page,
    video,
    temporary,
    tracing = false;
  try {
    if (options.requireClean)
      assert.equal(
        sourceStatus,
        "",
        "UI verification requires a clean source checkout",
      );
    const resolution = await resolveVSCode(options, repo);
    const executable = resolution.executablePath;
    result.resolution = {
      version: resolution.version,
      requestedVersion: resolution.requestedVersion,
      source: resolution.source,
      executableSource: resolution.executableSource,
      resolvedAt: resolution.resolvedAt,
    };
    await fs.access(executable);
    temporary = await fs.mkdtemp(path.join(os.tmpdir(), "selfreview-ui-"));
    const snapshot = path.join(temporary, "extension");
    for (const asset of assets) {
      const source = path.join(repo, asset),
        destination = path.join(snapshot, asset);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      try {
        await fs.copyFile(source, destination);
      } catch {
        throw new Error(
          `Missing build asset ${asset}; run npm run build before test:ui`,
        );
      }
      result.assets[asset] = await hash(destination);
    }
    result.lockfileSha256 = await hash(path.join(repo, "package-lock.json"));
    const { folder, environment: fixtureEnvironment } =
      await fixture(temporary);
    const profile = path.join(temporary, "profile"),
      extensions = path.join(temporary, "extensions");
    await fs.mkdir(path.join(profile, "User"), { recursive: true });
    await fs.mkdir(extensions);
    await writeJson(path.join(profile, "User", "settings.json"), {
      "telemetry.telemetryLevel": "off",
      "update.mode": "none",
      "extensions.autoCheckUpdates": false,
      "extensions.autoUpdate": false,
      "workbench.startupEditor": "none",
      "window.titleBarStyle": "custom",
      "workbench.colorTheme": "Default Dark Modern",
    });
    app = await _electron.launch({
      chromiumSandbox: true,
      env: fixtureEnvironment,
      executablePath: executable,
      args: [
        "--new-window",
        "--locale=en",
        `--user-data-dir=${profile}`,
        `--extensions-dir=${extensions}`,
        "--skip-welcome",
        "--skip-release-notes",
        `--extensionDevelopmentPath=${snapshot}`,
        folder,
      ],
      recordVideo: {
        dir: path.join(directory, "video"),
        size: { width: 1440, height: 900 },
      },
      timeout: 60000,
    });
    page = await app.firstWindow({ timeout: 30000 });
    video = page.video();
    page.on("console", (message) => {
      if (["error", "warning"].includes(message.type()))
        result.console.push({
          type: message.type(),
          text: redact(message.text()).slice(0, 5000),
          location: message.location(),
        });
    });
    page.on("pageerror", (error) => result.pageErrors.push(error.message));
    await page.waitForFunction(() => document.title.includes("fixture"), {
      timeout: 30000,
    });
    await page
      .getByText("sample.ts", { exact: true })
      .first()
      .waitFor({ timeout: 30000 });
    result.runtime = await app.evaluate(({ app }) => ({
      application: app.getVersion(),
      versions: process.versions,
    }));
    assert.equal(
      result.runtime.application,
      resolution.version,
      "Actual application differs from the exact resolved release",
    );
    result.launchSecurity = await assertSafeLaunch(app, {
      profile,
      fixture: folder,
    });
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(1440, 900),
    );
    await trustGeneratedFixture(page, app, profile, result);
    await page.screenshot({
      path: path.join(directory, "00-trusted-workbench.png"),
      scale: "css",
    });
    await app
      .context()
      .tracing.start({ screenshots: true, snapshots: true, sources: false });
    tracing = true;
    await command(page, "SelfReview: Open Review");
    let frame = await connected(page, "01-connected", directory, result);
    await page
      .getByRole("tab", { name: "SelfReview", exact: false })
      .first()
      .click();
    const detached = page.waitForEvent("framedetached", {
      predicate: (candidate) => candidate === frame,
      timeout: 20000,
    });
    await page.keyboard.press(`${modifier}+w`);
    await detached;
    await page.screenshot({
      path: path.join(directory, "01b-closed.png"),
      scale: "css",
    });
    result.actions.push(
      "Closed actual review tab and observed its frame detach",
    );
    await command(page, "SelfReview: Open Review");
    frame = await connected(page, "02-reopened", directory, result);
    const reloaded = Promise.any([
      page.waitForEvent("framenavigated", {
        predicate: (candidate) => candidate === frame,
        timeout: 20000,
      }),
      page.waitForEvent("framedetached", {
        predicate: (candidate) => candidate === frame,
        timeout: 20000,
      }),
    ]);
    await command(page, "Developer: Reload Webviews");
    await reloaded;
    frame = await connected(page, "03-reloaded", directory, result);
    result.actions.push(
      "Reloaded actual webview and observed a navigation/disposal boundary plus connected state",
    );
    await frame.evaluate(() => {
      window.__selfreviewCspProbe = { ran: false, violations: [] };
      window.addEventListener(
        "securitypolicyviolation",
        (event) =>
          window.__selfreviewCspProbe.violations.push({
            blockedURI: event.blockedURI,
            directive: event.effectiveDirective,
          }),
        true,
      );
      const script = document.createElement("script");
      script.id = "selfreview-ui-csp-probe";
      script.textContent = "window.__selfreviewCspProbe.ran = true";
      document.body.appendChild(script);
    });
    await frame.waitForFunction(
      () =>
        window.__selfreviewCspProbe.violations.some(
          (entry) =>
            entry.blockedURI === "inline" &&
            entry.directive === "script-src-elem",
        ),
      { timeout: 10000 },
    );
    result.cspProbe = await frame.evaluate(() => {
      const value = window.__selfreviewCspProbe;
      document.getElementById("selfreview-ui-csp-probe")?.remove();
      return value;
    });
    assert.equal(result.cspProbe.ran, false);
    await page.screenshot({
      path: path.join(directory, "04-csp-blocked.png"),
      scale: "css",
    });
    assert.equal(result.pageErrors.length, 0);
    result.actions.push(
      "Actual browser CSP rejected unsigned inert inline-script probe",
    );
    assert.equal(
      git(["rev-parse", "HEAD"]),
      sourceCommit,
      "Source commit changed during UI run",
    );
    result.sourceStatusAfter = git(["status", "--short"]);
    if (options.requireClean)
      assert.equal(
        result.sourceStatusAfter,
        "",
        "Source worktree changed during UI run",
      );
    result.status = "passed";
  } catch (error) {
    result.error = String(error.stack || error);
    if (page)
      try {
        await page.screenshot({
          path: path.join(directory, "failure.png"),
          scale: "css",
        });
      } catch {
        /* The process may already have exited. */
      }
  } finally {
    if (tracing && app)
      try {
        await app
          .context()
          .tracing.stop({ path: path.join(directory, "trace.zip") });
      } catch (error) {
        result.traceError = error.message;
        result.status = "failed";
      }
    if (app)
      try {
        await app.close();
      } catch (error) {
        result.closeError = error.message;
        result.status = "failed";
      }
    if (video)
      try {
        result.videoFile = path
          .relative(directory, await video.path())
          .split(path.sep)
          .join("/");
        result.videoSha256 = await hash(path.join(directory, result.videoFile));
        result.videoInspection = await inspectRecording(
          path.join(directory, result.videoFile),
          directory,
        );
      } catch (error) {
        result.videoError = String(error.stack || error);
        result.status = "failed";
      }
    result.finishedAt = new Date().toISOString();
    if (!video && result.status === "passed") {
      result.status = "failed";
      result.videoError = "No actual Electron recording was produced";
    }
    if (temporary && result.status === "passed") {
      try {
        const actual = await fs.realpath(temporary),
          temporaryRoot = await fs.realpath(os.tmpdir());
        assert(
          isOwnedTempDirectory(actual, temporaryRoot),
          "Refusing cleanup outside the generated temporary workspace",
        );
        await fs.rm(actual, { recursive: true, force: true });
      } catch (error) {
        result.cleanupError = String(error.stack || error);
        result.status = "failed";
      }
    }
    if (temporary && result.status !== "passed")
      await writeJson(path.join(directory, "retained-fixture.json"), {
        path: temporary,
        reason: "Preserved after failed UI run; never an owner repository",
      });
    await writeJson(path.join(directory, "result.json"), result);
    await writeJson(path.join(directory, "console.json"), {
      messages: result.console,
      pageErrors: result.pageErrors,
    });
    console.log(
      JSON.stringify({
        status: result.status,
        sourceCommit,
        actualVersion: result.runtime?.application,
        artifacts: directory,
        stages: result.checks.length,
        error:
          result.error ||
          result.traceError ||
          result.closeError ||
          result.cleanupError,
        videoError: result.videoError,
      }),
    );
    if (result.status !== "passed") process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
