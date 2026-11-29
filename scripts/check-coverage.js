const fs = require("node:fs/promises");
const path = require("node:path");
const ts = require("typescript");
const { createCoverageMap } = require("istanbul-lib-coverage");
const scope = require("../tests/coverage-scope.json");

const slash = (value) => value.replaceAll("\\", "/");

const hasSuffix = (file, suffixes) =>
  suffixes.some((suffix) => file.endsWith(suffix));
const isDeclaration = (file, policy) =>
  hasSuffix(file, policy.declarationSuffixes);
const moduleStem = (file, policy) => {
  const extension = policy.runtimeExtensions.find((suffix) =>
    file.endsWith(suffix),
  );
  return extension ? file.slice(0, -extension.length) : file;
};

/** Ignores declarations and compiler-only module markers, not authored operations. */
async function hasRuntime(absolute, relative) {
  if (relative.endsWith(".svelte")) return true;
  const emitted = ts.transpileModule(await fs.readFile(absolute, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ESNext,
      removeComments: true,
    },
    fileName: absolute,
  }).outputText;
  const parsed = ts.createSourceFile(
    "emitted.js",
    emitted,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  return parsed.statements.some((statement) => {
    if (
      ts.isExpressionStatement(statement) &&
      ts.isStringLiteral(statement.expression)
    )
      return false;
    const compact = statement.getText(parsed).replace(/\s+/g, "");
    return ![
      "export{};",
      "export{}",
      'Object.defineProperty(exports,"__esModule",{value:true});',
    ].includes(compact);
  });
}
function assertSupportedAuthored(file, policy) {
  if (hasSuffix(file, policy.unsupportedRuntimeExtensions))
    throw new Error(
      `Unsupported authored runtime source (strict TypeScript policy): ${file}`,
    );
}

/** Enumerates executable canonical source, even when no test imports it. */
async function listRuntimeSources(root, policy = scope) {
  const files = [];
  async function visit(directory) {
    for (const item of await fs.readdir(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, item.name);
      if (item.isDirectory()) await visit(absolute);
      else if (item.isFile()) {
        const relative = slash(path.relative(root, absolute));
        if (policy.legacyFiles.includes(relative)) continue;
        assertSupportedAuthored(relative, policy);
        if (
          !hasSuffix(relative, policy.runtimeExtensions) ||
          isDeclaration(relative, policy)
        )
          continue;
        if (await hasRuntime(absolute, relative)) files.push(relative);
      }
    }
  }
  await visit(path.join(root, "src"));
  return files.sort();
}

/** Checks the real production graph against the same positive source universe. */
async function assertProductionInputs(root, inputs, policy = scope) {
  const normalized = inputs.map((input) =>
    slash(path.relative(root, path.resolve(root, input))),
  );
  assertNoLegacyRuntime(normalized, policy);
  const runtimeSources = await listRuntimeSources(root, policy);
  const runtimeInputs = [];
  for (const file of normalized) {
    if (file.startsWith("node_modules/")) continue;
    if (
      !hasSuffix(file, [
        ...policy.runtimeExtensions,
        ...policy.unsupportedRuntimeExtensions,
      ])
    )
      continue;
    if (!file.startsWith("src/"))
      throw new Error(`Authored runtime outside canonical src: ${file}`);
    assertSupportedAuthored(file, policy);
    if (isDeclaration(file, policy)) continue;
    if (await hasRuntime(path.resolve(root, file), file)) {
      if (!runtimeSources.includes(file))
        throw new Error(
          `Production runtime missing from source coverage universe: ${file}`,
        );
      runtimeInputs.push(file);
    }
  }
  return { runtimeSources, runtimeInputs };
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
            (selection.modules || []).includes(moduleStem(row.file, policy)) ||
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
  assertProductionInputs,
};
if (require.main === module)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
