const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const result = spawnSync(
  process.execPath,
  ["node_modules/vitest/vitest.mjs", "run", "--coverage"],
  { stdio: "inherit", timeout: 180000 },
);
let guardStatus = 1;
if (fs.existsSync("coverage/coverage-final.json")) {
  const guard = spawnSync(process.execPath, ["scripts/check-coverage.js"], {
    stdio: "inherit",
    timeout: 30000,
  });
  guardStatus = guard.status ?? 1;
}
if (result.error) console.error(result.error.message);
process.exitCode = result.status === 0 && guardStatus === 0 ? 0 : 1;
