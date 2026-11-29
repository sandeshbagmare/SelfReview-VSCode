import { transform as transformTypeScript } from "esbuild";
import { defineConfig, type ViteUserConfig } from "vitest/config";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { playwright } from "@vitest/browser-playwright";
import scope from "./tests/coverage-scope.json" with { type: "json" };
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const { listRuntimeSources } = createRequire(import.meta.url)(
  "./scripts/check-coverage.js",
) as { listRuntimeSources(root: string): Promise<string[]> };

export default defineConfig(async (): Promise<ViteUserConfig> => ({
  plugins: [
    {
      name: "selfreview-typescript-module-formats",
      enforce: "pre",
      async transform(source: string, id: string) {
        const file = id.split("?")[0];
        if (!/\.[mc]ts$/.test(file) || /\.d\.[mc]ts$/.test(file)) return null;
        const result = await transformTypeScript(source, {
          loader: "ts",
          format: "esm",
          sourcefile: file,
          sourcemap: "external",
        });
        return { code: result.code, map: result.map };
      },
    },
    svelte({ configFile: false, compilerOptions: { hmr: false } }),
  ],
  resolve: {
    alias: {
      vscode: fileURLToPath(
        new URL("./tests/helpers/vscode.ts", import.meta.url),
      ),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          sequence: { groupOrder: 0 },
          maxWorkers: 2,
          include: ["tests/unit/**/*.test.{ts,tsx,mts,cts}"],
          environment: "node",
        },
      },
      {
        extends: true,
        resolve: { conditions: ["browser"] },
        test: {
          name: "components",
          sequence: { groupOrder: 1 },
          include: ["tests/components/**/*.test.{ts,tsx,mts,cts}"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({ launchOptions: { chromiumSandbox: true } }),
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: await listRuntimeSources(process.cwd()),
      exclude: [
        ...scope.declarationSuffixes.map((suffix) => `**/*${suffix}`),
        ...scope.legacyFiles,
      ],
      reporter: ["text", "json", "json-summary", "lcov"],
      reportOnFailure: true,
      thresholds: { lines: 85, autoUpdate: false },
    },
  },
}));
