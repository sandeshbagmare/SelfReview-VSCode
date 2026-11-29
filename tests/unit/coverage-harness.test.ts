import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const {
  evaluateCoverage,
  assertNoLegacyRuntime,
  listRuntimeSources,
} = require("../../scripts/check-coverage.js");
const scope = require("../coverage-scope.json");
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});
function entry(path: string, hits: number[]) {
  return {
    path,
    statementMap: Object.fromEntries(
      hits.map((_, i) => [
        i,
        { start: { line: i + 1, column: 0 }, end: { line: i + 1, column: 8 } },
      ]),
    ),
    s: Object.fromEntries(hits.map((hit, i) => [i, hit])),
    fnMap: {},
    f: {},
    branchMap: {},
    b: {},
  };
}
describe("coverage completeness and critical budgets", () => {
  it("keeps an unimported canonical runtime source in the denominator", async () => {
    const root = await mkdtemp(join(tmpdir(), "selfreview-coverage-"));
    roots.push(root);
    await mkdir(join(root, "src/store"), { recursive: true });
    await mkdir(join(root, "src/services"), { recursive: true });
    await writeFile(
      join(root, "src/store/schema.ts"),
      "export const validate = () => false;\n",
    );
    await writeFile(
      join(root, "src/store/types.ts"),
      "export interface Session { id: string }\n// retained wire contract comment\n",
    );
    await writeFile(
      join(root, "src/services/CommentStore.ts"),
      "export const legacy = true;\n",
    );
    await expect(listRuntimeSources(root, scope)).resolves.toEqual([
      "src/store/schema.ts",
    ]);
  });
  it("fails when present executable source has no coverage entry", () => {
    const result = evaluateCoverage(["src/store/schema.ts"], {}, scope);
    expect(result.passed).toBe(false);
    expect(result.missing).toEqual(["src/store/schema.ts"]);
    expect(result.overall.status).toBe("MissingCoverage");
  });
  it("fails the actual overall line budget below 85 percent", () => {
    const path = "src/store/schema.ts";
    const result = evaluateCoverage(
      [path],
      { [path]: entry(path, [1, 1, 1, 1, 0]) },
      scope,
    );
    expect(result.overall).toMatchObject({
      status: "BelowThreshold",
      percentage: 80,
    });
    expect(result.passed).toBe(false);
  });
  it("does not replace absent future features with passing coverage", () => {
    const path = "src/store/schema.ts";
    const result = evaluateCoverage(
      [path],
      { [path]: entry(path, [1]) },
      scope,
    );
    expect(result.passed).toBe(true);
    expect(result.critical).toMatchObject({
      diff: { status: "NotImplemented" },
      staging: { status: "NotImplemented" },
      export: { status: "NotImplemented" },
    });
  });
  it("fails whole-file staging below the separate 95 percent budget", () => {
    const path = "src/git/GitServiceImpl.ts";
    const result = evaluateCoverage(
      [path],
      { [path]: entry(path, [...Array(19).fill(1), 0, 0]) },
      scope,
    );
    expect(result.overall.status).toBe("Passed");
    expect(result.critical).toMatchObject({
      staging: { status: "BelowThreshold" },
    });
    expect(result.passed).toBe(false);
  });
  it("fails a present critical module missing its coverage map", () => {
    const result = evaluateCoverage(["src/git/patches/select.ts"], {}, scope);
    expect(result.critical).toMatchObject({
      staging: { status: "MissingCoverage" },
    });
    expect(result.passed).toBe(false);
  });
  it("rejects excluded legacy code becoming production reachable", () => {
    expect(() =>
      assertNoLegacyRuntime(
        ["src/extension.ts", "src/services/CommentStore.ts"],
        scope,
      ),
    ).toThrow(/legacy/i);
    expect(() =>
      assertNoLegacyRuntime(
        ["src/extension.ts", "src/panel/ReviewPanel.ts"],
        scope,
      ),
    ).not.toThrow();
  });
});
