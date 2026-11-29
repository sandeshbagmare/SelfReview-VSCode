const esbuild = require("esbuild");
const sveltePlugin = require("esbuild-svelte");

const production = process.argv.includes("--production");
const watch = process.argv.includes("--watch");

async function main() {
  const ctx = await esbuild.context({
    entryPoints: ["src/extension.ts"],
    bundle: true,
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
    await ctx.rebuild();
    await svelteCtx.rebuild();
    await ctx.dispose();
    await svelteCtx.dispose();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
