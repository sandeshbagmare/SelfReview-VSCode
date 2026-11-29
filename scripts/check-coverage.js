const fs = require("node:fs/promises");
const path = require("node:path");
const ts = require("typescript");
const { createCoverageMap } = require("istanbul-lib-coverage");
const scope = require("../tests/coverage-scope.json");

const slash = (value) => value.replaceAll("\\", "/");

/** Enumerates executable canonical source, even when no test imports it. */
async function listRuntimeSources(root, policy = scope) {
  const files = [];
  async function visit(directory) {
    for (const item of await fs.readdir(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, item.name);
      if (item.isDirectory()) await visit(absolute);
      else if (item.isFile()) {
        const relative = slash(path.relative(root, absolute));
        if (
          !/\.(?:ts|tsx|svelte)$/.test(relative) ||
          relative.endsWith(".d.ts") ||
          policy.legacyFiles.includes(relative)
        )
          continue;
        if (!relative.endsWith(".svelte")) {
          const source = await fs.readFile(absolute, "utf8");
          const emitted = ts
            .transpileModule(source, {
              compilerOptions: {
                module: ts.ModuleKind.ESNext,
                target: ts.ScriptTarget.ESNext,
                removeComments: true,
              },
              fileName: absolute,
            })
            .outputText.trim();
          if (!emitted || /^export\s*\{\s*\};?$/.test(emitted)) continue;
        }
        files.push(relative);
      }
    }
  }
  await visit(path.join(root, "src"));
  return files.sort();
}

/** Rejects legacy migration code entering either real production bundle. */
function assertNoLegacyRuntime(inputs, policy = scope) {
  const legacy = inputs
    .map(slash)
    .filter((input) => policy.legacyFiles.includes(input));
  if (legacy.length)
    throw new Error(
      `Excluded legacy runtime entered production graph: ${legacy.join(", ")}`,
    );
}

/** Measures real Istanbul line maps; absent future features are never verified. */
function evaluateCoverage(files, data, policy = scope) {
  const map = createCoverageMap(data);
  const rows = files.map((file) => {
    if (!map.files().includes(file))
      return { file, missing: true, covered: 0, total: 0 };
    const lines = map.fileCoverageFor(file).toSummary().lines;
    return {
      file,
      missing: lines.total === 0,
      covered: lines.covered,
      total: lines.total,
    };
  });
  function summarize(selected, threshold, absentAllowed) {
    if (!selected.length && absentAllowed)
      return { status: "NotImplemented", threshold, files: [] };
    const covered = selected.reduce((n, item) => n + item.covered, 0);
    const total = selected.reduce((n, item) => n + item.total, 0);
    const percentage = total ? (covered / total) * 100 : 0;
    const missing = !selected.length || selected.some((item) => item.missing);
    return {
      status: missing
        ? "MissingCoverage"
        : percentage < threshold
          ? "BelowThreshold"
          : "Passed",
      threshold,
      covered,
      total,
      percentage,
      files: selected.map((item) => item.file),
    };
  }
  const overall = summarize(rows, 85, false);
  const critical = Object.fromEntries(
    Object.entries(policy.critical).map(([name, selection]) => [
      name,
      summarize(
        rows.filter(
          (row) =>
            selection.files.includes(row.file) ||
            selection.directories.some((directory) =>
              row.file.startsWith(directory + "/"),
            ),
        ),
        95,
        true,
      ),
    ]),
  );
  return {
    passed:
      overall.status === "Passed" &&
      Object.values(critical).every((group) =>
        ["Passed", "NotImplemented"].includes(group.status),
      ),
    overall,
    critical,
    missing: rows.filter((row) => row.missing).map((row) => row.file),
  };
}

async function main() {
  const root = process.cwd();
  const raw = JSON.parse(
    await fs.readFile(path.join(root, "coverage/coverage-final.json"), "utf8"),
  );
  const normalized = Object.fromEntries(
    Object.entries(raw).map(([file, value]) => [
      slash(path.relative(root, file)),
      { ...value, path: slash(path.relative(root, file)) },
    ]),
  );
  const report = evaluateCoverage(await listRuntimeSources(root), normalized);
  await fs.writeFile(
    path.join(root, "coverage/gate.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
  if (!report.passed) process.exitCode = 1;
}

module.exports = {
  evaluateCoverage,
  assertNoLegacyRuntime,
  listRuntimeSources,
};
if (require.main === module)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
