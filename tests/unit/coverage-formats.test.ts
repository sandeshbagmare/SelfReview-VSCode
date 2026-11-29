import { fixtureLabel as cjsLabel } from "../fixtures/runtime-format.cjs";
import { fixtureLabel as esmLabel } from "../fixtures/runtime-format.mjs";
import { afterEach, expect, it } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { createRequire } from "node:module";
import { build } from "esbuild";
import * as ts from "typescript";
const require = createRequire(import.meta.url);
const {
  listRuntimeSources,
  evaluateCoverage,
  assertProductionInputs,
} = require("../../scripts/check-coverage.js");
const scope = require("../coverage-scope.json");
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});
async function fixture(extension: string) {
  const root = await mkdtemp(join(tmpdir(), "selfreview-source-formats-"));
  roots.push(root);
  await mkdir(join(root, "src/diff"), { recursive: true });
  const target = `src/diff/critical.${extension}`;
  await writeFile(join(root, target), "export const critical = 1;\n");
  const specifier =
    extension === "cts" ? "cjs" : extension === "mts" ? "mjs" : extension;
  await writeFile(
    join(root, "src/entry.ts"),
    `import { critical } from "./diff/critical.${specifier}"; export const result = critical;\n`,
  );
  const graph = await build({
    absWorkingDir: root,
    entryPoints: ["src/entry.ts"],
    bundle: true,
    platform: "node",
    write: false,
    metafile: true,
  });
  return { root, target, inputs: Object.keys(graph.metafile!.inputs) };
}
it.each(["mts", "cts"])(
  "counts a real strict-TypeScript/esbuild %s critical module and fails missing coverage",
  async (extension) => {
    const { root, target, inputs } = await fixture(extension);
    const program = ts.createProgram(
      [join(root, "src/entry.ts"), join(root, target)],
      {
        strict: true,
        noEmit: true,
        types: [],
        skipLibCheck: true,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        target: ts.ScriptTarget.ES2022,
      },
    );
    expect(ts.getPreEmitDiagnostics(program)).toEqual([]);
    expect(inputs).toContain(target);
    const files = await listRuntimeSources(root, scope);
    expect(files).toContain(target);
    const result = evaluateCoverage(files, {}, scope);
    expect(result.passed).toBe(false);
    expect(result.critical.diff.status).toBe("MissingCoverage");
    await expect(
      assertProductionInputs(root, inputs, scope),
    ).resolves.toMatchObject({
      runtimeInputs: expect.arrayContaining([target]),
    });
  },
);
it("exempts declaration and type/comment-only module suffixes", async () => {
  const root = await mkdtemp(join(tmpdir(), "selfreview-source-formats-"));
  roots.push(root);
  await mkdir(join(root, "src"));
  for (const extension of ["ts", "mts", "cts"]) {
    await writeFile(
      join(root, `src/contract.d.${extension}`),
      "export interface Contract { id: string }\n",
    );
    await writeFile(
      join(root, `src/types.${extension}`),
      "export interface Shape { id: string }\n",
    );
    await writeFile(
      join(root, `src/comment.${extension}`),
      "// no executable code\n",
    );
  }
  await expect(listRuntimeSources(root, scope)).resolves.toEqual([]);
});
it.each(["js", "jsx", "mjs", "cjs"])(
  "rejects unsupported authored %s in enumeration and a real production graph",
  async (extension) => {
    const { root, target, inputs } = await fixture(extension);
    expect(inputs).toContain(target);
    await expect(listRuntimeSources(root, scope)).rejects.toThrow(
      /unsupported authored runtime/i,
    );
    await expect(assertProductionInputs(root, inputs, scope)).rejects.toThrow(
      /unsupported authored runtime/i,
    );
  },
);
it.each(["ts", "tsx", "mts", "cts"])(
  "keeps whole-file staging critical for the %s module family",
  (extension) => {
    const result = evaluateCoverage(
      [`src/git/GitServiceImpl.${extension}`],
      {},
      scope,
    );
    expect(result.critical.staging.status).toBe("MissingCoverage");
  },
);
it("rejects executable authored graph inputs outside canonical src", async () => {
  const root = await mkdtemp(join(tmpdir(), "selfreview-source-formats-"));
  roots.push(root);
  await mkdir(join(root, "src"));
  await mkdir(join(root, "tests"));
  await writeFile(join(root, "tests/helper.ts"), "export const value = 1;\n");
  await writeFile(
    join(root, "src/entry.ts"),
    'export { value } from "../tests/helper";\n',
  );
  const graph = await build({
    absWorkingDir: root,
    entryPoints: ["src/entry.ts"],
    bundle: true,
    write: false,
    metafile: true,
  });
  await expect(
    assertProductionInputs(root, Object.keys(graph.metafile!.inputs), scope),
  ).rejects.toThrow(/outside canonical src/i);
});

it("discovers every unimported TS-family suffix through the actual strict host configuration", async () => {
  const root = await mkdtemp(join(tmpdir(), "selfreview-ts-discovery-"));
  roots.push(root);
  await mkdir(join(root, "src/diff"), { recursive: true });
  const config = JSON.parse(
    await readFile(
      fileURLToPath(new URL("../../tsconfig.json", import.meta.url)),
      "utf8",
    ),
  );
  for (const extension of ["ts", "tsx", "mts", "cts"])
    await writeFile(
      join(root, `src/diff/unimported-${extension}.${extension}`),
      'export const invalid: number = "bad";\n',
    );
  const parsed = ts.parseJsonConfigFileContent(config, ts.sys, root);
  expect(parsed.options.strict).toBe(true);
  for (const extension of ["ts", "tsx", "mts", "cts"])
    expect(parsed.fileNames).toContain(
      join(root, `src/diff/unimported-${extension}.${extension}`).replaceAll(
        "\\",
        "/",
      ),
    );
  const program = ts.createProgram(parsed.fileNames, {
    ...parsed.options,
    types: [],
    noEmit: true,
  });
  expect(
    ts
      .getPreEmitDiagnostics(program)
      .filter((diagnostic) => diagnostic.code === 2322),
  ).toHaveLength(4);
});

it("loads typed CTS and MTS through the actual test transform", () => {
  expect(cjsLabel(12)).toBe("12");
  expect(esmLabel(34)).toBe("34");
});
