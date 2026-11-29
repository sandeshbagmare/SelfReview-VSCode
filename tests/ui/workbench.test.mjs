import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { validateLaunchEvidence } from "./workbench.mjs";
const profile = path.resolve("isolated-profile"),
  fixture = path.resolve("generated-fixture");
const evidence = () => ({
  argv: ["code", "--new-window", fixture],
  userData: profile,
  disablingSwitches: [],
  rendererSandbox: true,
});
test("safe actual-process evidence records isolated profile, target fixture and enabled renderer sandbox", () => {
  const result = validateLaunchEvidence(evidence(), { profile, fixture });
  assert.equal(result.isolatedProfile, true);
  assert.equal(result.fixtureArgumentPresent, true);
  assert.equal(result.rendererSandbox, true);
});
test("rejects sandbox or workspace-trust bypasses in either actual argv or native switches", () => {
  for (const flag of [
    "no-sandbox",
    "disable-workspace-trust",
    "disable-gpu-sandbox",
    "disable-setuid-sandbox",
    "disable-seccomp-filter-sandbox",
  ]) {
    const argv = evidence();
    argv.argv.push("--" + flag);
    assert.throws(
      () => validateLaunchEvidence(argv, { profile, fixture }),
      flag,
    );
    const native = evidence();
    native.disablingSwitches = [flag];
    assert.throws(
      () => validateLaunchEvidence(native, { profile, fixture }),
      flag,
    );
  }
});
test("rejects renderer sandbox disabled, owner profile, or a different workspace argument", () => {
  for (const change of [
    { rendererSandbox: false },
    { userData: path.resolve("owner-profile") },
    { argv: ["code", path.resolve("owner-repository")] },
  ])
    assert.throws(() =>
      validateLaunchEvidence(
        { ...evidence(), ...change },
        { profile, fixture },
      ),
    );
});
