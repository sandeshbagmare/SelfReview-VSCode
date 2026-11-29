import assert from "node:assert/strict";
import path from "node:path";

export const modifier = process.platform === "darwin" ? "Meta" : "Control";
const forbiddenSwitches = [
  "no-sandbox",
  "disable-workspace-trust",
  "disable-gpu-sandbox",
  "disable-setuid-sandbox",
  "disable-seccomp-filter-sandbox",
];
const normalized = (value) =>
  process.platform === "win32"
    ? path.resolve(value).toLowerCase()
    : path.resolve(value);

/** Checks actual process evidence before any fixture trust interaction. */
export function validateLaunchEvidence(evidence, { profile, fixture }) {
  assert.equal(
    normalized(evidence.userData),
    normalized(profile),
    "Refusing an owner or unexpected user-data profile",
  );
  assert(
    evidence.argv.some(
      (value) =>
        !value.startsWith("--") && normalized(value) === normalized(fixture),
    ),
    "Generated fixture is not the actual workspace argument",
  );
  for (const name of forbiddenSwitches)
    assert(
      !evidence.argv.some(
        (value) => value === `--${name}` || value.startsWith(`--${name}=`),
      ),
      `Forbidden security bypass in actual argv: ${name}`,
    );
  assert.equal(
    evidence.disablingSwitches.length,
    0,
    "Native command line has a sandbox/trust bypass",
  );
  assert(
    !evidence.argv.some(
      (value) =>
        value.startsWith("--disable-features=") && /sandbox/i.test(value),
    ),
    "Actual argv disables a sandbox feature",
  );
  assert.equal(
    evidence.rendererSandbox,
    true,
    "Renderer sandbox must remain enabled",
  );
  return {
    isolatedProfile: true,
    fixtureArgumentPresent: true,
    rendererSandbox: true,
    disablingSwitches: [],
    argv: evidence.argv.map((value, index) =>
      index === 0
        ? "<vscode-executable>"
        : value
            .replaceAll(profile, "<isolated-profile>")
            .replaceAll(fixture, "<generated-fixture>")
            .replace(
              /(--extension(?:Development|Tests)Path)=.*/,
              "$1=<test-owned-extension>",
            ),
    ),
  };
}

/** Shared by the UI flow and official extensionTestsPath launcher. */
export async function assertSafeLaunch(app, expected) {
  const evidence = await app.evaluate(
    ({ app, BrowserWindow }, forbidden) => ({
      argv: process.argv,
      userData: app.getPath("userData"),
      disablingSwitches: forbidden.filter((name) =>
        app.commandLine.hasSwitch(name),
      ),
      rendererSandbox: BrowserWindow.getAllWindows()
        .find((window) => window.isVisible())
        ?.webContents.getLastWebPreferences().sandbox,
    }),
    forbiddenSwitches,
  );
  return validateLaunchEvidence(evidence, expected);
}

/** Uses the normal localized command palette with platform-native shortcuts. */
export async function command(page, label) {
  await page.keyboard.press(`${modifier}+Shift+P`);
  await page.keyboard.type(label);
  await page
    .getByRole("option", { name: label, exact: false })
    .first()
    .waitFor({ timeout: 20000 });
  await page.keyboard.press("Enter");
}

/** Trusts only a fresh generated fixture through normal Restricted Mode UI. */
export async function trustGeneratedFixture(page, app, profile, result = {}) {
  const actual = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.equal(
    normalized(actual),
    normalized(profile),
    "Refusing trust outside the generated profile",
  );
  const initial = page.getByRole("button", {
    name: /Yes, I trust the authors/,
  });
  const restricted = page.getByText(
    "Restricted Mode is intended for safe code browsing.",
    { exact: false },
  );
  const status = page.getByText("Restricted Mode", { exact: true });
  const waitForRestricted = () =>
    Promise.any([
      restricted.waitFor({ state: "visible", timeout: 45000 }),
      status.first().waitFor({ state: "visible", timeout: 45000 }),
    ]);
  await Promise.any([
    initial.waitFor({ state: "visible", timeout: 45000 }),
    waitForRestricted(),
  ]);
  if (await initial.isVisible()) {
    await page.getByRole("button", { name: /No, I don.t trust/ }).click();
    await waitForRestricted();
  }
  if (await restricted.isVisible()) {
    await page.getByText("Manage", { exact: true }).first().click();
    result.trustRoute = "restricted-banner-manage";
  } else {
    await status.first().click();
    result.trustRoute = "restricted-status-bar";
  }
  await page.getByText("You are in Restricted Mode", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Trust", exact: true }).click();
  await page
    .getByText("You are in Restricted Mode", { exact: true })
    .waitFor({ state: "hidden" });
  await page.keyboard.press(`${modifier}+w`);
  await restricted.waitFor({ state: "hidden" });
  await status.first().waitFor({ state: "hidden" });
  (result.actions ??= []).push(
    "Trusted only the generated fixture through normal Manage/Trust UI after checking the isolated profile",
  );
}
