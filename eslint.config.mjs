import scope from "./tests/coverage-scope.json" with { type: "json" };
import typescriptEslint from "@typescript-eslint/eslint-plugin";
import typescriptParser from "@typescript-eslint/parser";

export default [
  {
    ignores: [
      "node_modules/**",
      "out/**",
      "media/**",
      ...scope.legacyFiles.filter((file) => file.startsWith("src/webview/")),
    ],
  },
  {
    files: [
      "src/**/*.{ts,tsx,mts,cts}",
      "tests/**/*.{ts,tsx,mts,cts}",
      "scripts/**/*.js",
      "tests/**/*.js",
      "tests/**/*.mjs",
      "*.mts",
      "esbuild.js",
    ],
    languageOptions: {
      parser: typescriptParser,
      parserOptions: { ecmaVersion: "latest", sourceType: "module" },
    },
    plugins: { "@typescript-eslint": typescriptEslint },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_" },
      ],
    },
  },
];
