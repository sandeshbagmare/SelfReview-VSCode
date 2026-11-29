import { expect, it } from "vitest";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

it("rejects unknown integration options before creating any fixture or launching", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "selfreview-cli-test-"));
  try {
    const result = spawnSync(
      process.execPath,
      [
        fileURLToPath(new URL("../integration/run.js", import.meta.url)),
        "--unrecognised",
      ],
      {
        env: {
          ...process.env,
          TEMP: temporary,
          TMP: temporary,
          TMPDIR: temporary,
          CI: "0",
          VSCODE_VERSION: "1.90.0",
          VSCODE_EXECUTABLE_PATH: join(temporary, "missing", "Code.exe"),
        },
        encoding: "utf8",
        timeout: 15000,
        windowsHide: true,
      },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      "Unknown or repeated UI option: --unrecognised",
    );
    expect(await readdir(temporary)).toEqual([]);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}, 20000);
