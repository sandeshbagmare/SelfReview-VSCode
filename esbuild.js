const esbuild = require("esbuild");
const sveltePlugin = require("esbuild-svelte");
const fs = require("node:fs/promises");

const production = process.argv.includes("--production");
const watch = process.argv.includes("--watch");
const metafile = process.argv.includes("--metafile");

async function main() {
  const ctx = await esbuild.context({
    entryPoints: ["src/extension.ts"],
    bundle: true,
    metafile,
    format: "cjs",
    minify: production,
    sourcemap: !production,
    sourcesContent: false,
    platform: "node",
    target: "node20",
    outfile: "out/extension.js",
    external: ["vscode"],
    logLevel: "silent",
    plugins: [
      {
        name: "watch-plugin",
        setup(build) {
          build.onEnd((result) => {
            if (result.errors.length > 0) {
              console.error("❌ Extension build failed");
            } else {
              console.log("✅ Extension build succeeded");
            }
          });
        },
      },
    ],
  });

  // The active panel uses the Svelte entry point. The legacy React sources
  // remain available for incremental feature migration but are not bundled.
  const svelteCtx = await esbuild.context({
    entryPoints: ["src/webview-svelte/main.ts"],
    bundle: true,
    metafile,
    format: "iife",
    minify: production,
    sourcemap: !production,
    sourcesContent: false,
    platform: "browser",
    conditions: ["svelte", "browser"],
    mainFields: ["svelte", "browser", "module", "main"],
    outfile: "media/webview.js",
    logLevel: "silent",
    plugins: [
      sveltePlugin({
        compilerOptions: {
          css: "external",
          generate: "client",
          dev: !production,
        },
      }),
    ],
  });

  if (watch) {
    await ctx.watch();
    await svelteCtx.watch();
    console.log("👀 Watching for changes...");
  } else {
    const hostResult = await ctx.rebuild();
    const webviewResult = await svelteCtx.rebuild();
    if (metafile) {
      await fs.mkdir(".test-out/graphs", { recursive: true });
      await fs.writeFile(
        ".test-out/graphs/host.json",
        JSON.stringify(hostResult.metafile),
      );
      await fs.writeFile(
        ".test-out/graphs/webview.json",
        JSON.stringify(webviewResult.metafile),
      );
    }
    await ctx.dispose();
    await svelteCtx.dispose();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
