import { mkdir, copyFile } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const nativeRoot = join(root, "native", "store-cleanup");
const output = join(
  root,
  "native",
  "prebuilds",
  `${process.platform}-${process.arch}`,
  "store_cleanup.node",
);
const nodeGyp = join(root, "node_modules", "node-gyp", "bin", "node-gyp.js");

await new Promise((resolve, reject) => {
  const child = spawn(
    process.execPath,
    [nodeGyp, "rebuild", "--directory", nativeRoot],
    { cwd: root, stdio: "inherit", shell: false },
  );
  child.once("error", reject);
  child.once("exit", (code, signal) => {
    if (code === 0) resolve();
    else reject(new Error(`native build failed: ${code ?? signal}`));
  });
});

await mkdir(join(output, ".."), { recursive: true });
await copyFile(
  join(nativeRoot, "build", "Release", "store_cleanup.node"),
  output,
);
console.log(`native cleanup built: ${output}`);
