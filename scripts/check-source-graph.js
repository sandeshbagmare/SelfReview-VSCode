const fs = require("node:fs/promises");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { assertProductionInputs } = require("./check-coverage");
async function main() {
  const build = spawnSync(
    process.execPath,
    ["esbuild.js", "--production", "--metafile"],
    { encoding: "utf8", timeout: 60000 },
  );
  if (build.stdout) process.stdout.write(build.stdout);
  if (build.stderr) process.stderr.write(build.stderr);
  if (build.error || build.status !== 0)
    throw new Error("Production source graph build failed");
  const graphs = await Promise.all(
    ["host", "webview"].map(async (name) => [
      name,
      JSON.parse(
        await fs.readFile(
          path.join(".test-out/graphs", name + ".json"),
          "utf8",
        ),
      ),
    ]),
  );
  for (const [name, graph] of graphs) {
    const inputs = Object.keys(graph.inputs);
    const verified = await assertProductionInputs(process.cwd(), inputs);
    console.log(
      JSON.stringify({
        graph: name,
        inputs: inputs.filter((input) => input.startsWith("src/")),
        legacyRuntimeInputs: 0,
        canonicalRuntimeInputs: verified.runtimeInputs,
        unsupportedAuthoredRuntimeInputs: 0,
      }),
    );
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
