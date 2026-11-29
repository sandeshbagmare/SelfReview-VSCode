import { defineConfig } from "vitest/config";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { playwright } from "@vitest/browser-playwright";
import scope from "./tests/coverage-scope.json" with { type: "json" };
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [svelte({ configFile: false, compilerOptions: { hmr: false } })],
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
          include: ["tests/unit/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        extends: true,
        resolve: { conditions: ["browser"] },
        test: {
          name: "components",
          include: ["tests/components/**/*.test.ts"],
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
      include: ["src/**/*.{ts,tsx,svelte}"],
      exclude: ["**/*.d.ts", ...scope.legacyFiles],
      reporter: ["text", "json", "json-summary", "lcov"],
      reportOnFailure: true,
      thresholds: { lines: 85, autoUpdate: false },
    },
  },
});
