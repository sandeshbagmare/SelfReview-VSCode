const fs = require("node:fs/promises");
const path = require("node:path");
const { gzipSync } = require("node:zlib");

async function main() {
  const host = await fs.readFile(path.join("out", "extension.js"));
  const script = await fs.readFile(path.join("media", "webview.js"));
  const styles = await fs.readFile(path.join("media", "webview.css"));
  const webviewBytes = gzipSync(script).length + gzipSync(styles).length;
  if (host.length > 2 * 1024 * 1024)
    throw new Error("Host bundle exceeds 2 MiB");
  if (webviewBytes > 500 * 1024)
    throw new Error("Webview scripts and styles exceed 500 KiB gzip");
  console.log(
    JSON.stringify({ hostBytes: host.length, webviewGzipBytes: webviewBytes }),
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
