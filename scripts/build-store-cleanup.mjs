import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const nativeRoot = join(root, "native", "store-cleanup");
const nodeGypInstall = join(
  root,
  "node_modules",
  "node-gyp",
  "lib",
  "install.js",
);
const output = join(
  root,
  "native",
  "prebuilds",
  `${process.platform}-${process.arch}`,
  "store_cleanup.node",
);
const nodeGyp = join(root, "node_modules", "node-gyp", "bin", "node-gyp.js");

const legacyTarPipeline = `            await pipeline(
              res.body,
              // content checksum
              new ShaSum((_, checksum) => {
                const filename = path.basename(release.tarballUrl).trim()
                contentShasums[filename] = checksum
                log.verbose('content checksum', filename, checksum)
              }),
              tar.extract({
                strip: 1,
                cwd: tarExtractDir,
                filter: isValid,
                onwarn
              })
            )`;
const streamTarPipeline = `            const input = new Transform({
              transform (chunk, _encoding, callback) {
                callback(null, chunk)
              }
            })
            const extraction = tar.extract({
              input,
              strip: 1,
              cwd: tarExtractDir,
              filter: isValid,
              onwarn
            })
            await pipeline(
              res.body,
              // content checksum
              new ShaSum((_, checksum) => {
                const filename = path.basename(release.tarballUrl).trim()
                contentShasums[filename] = checksum
                log.verbose('content checksum', filename, checksum)
              }),
              input
            )
            await extraction`;

const nodeGypSource = await readFile(nodeGypInstall, "utf8");
if (nodeGypSource.includes(legacyTarPipeline)) {
  await writeFile(
    nodeGypInstall,
    nodeGypSource.replace(legacyTarPipeline, streamTarPipeline),
    "utf8",
  );
} else if (!nodeGypSource.includes("const extraction = tar.extract({")) {
  throw new Error("unsupported node-gyp install pipeline");
}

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
