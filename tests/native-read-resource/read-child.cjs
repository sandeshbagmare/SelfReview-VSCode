const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const io = require("node:fs");
const fs = require("node:fs/promises");
const path = require("node:path");

const [phase, bundle, root, receiptPath] = process.argv.slice(2);
const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
const scalarIdentity = ({ dev, ino }) => ({
  dev: String(dev),
  ino: String(ino),
});

async function main() {
  assert(["positive", "tiny"].includes(phase));
  assert.equal(process.env.SELFREVIEW_RESOURCE_PHASE, phase);
  const { openNativeSafeDirectory, NativeSafeWriteError } = require(bundle);
  const length = phase === "positive" ? 8192 : 1024;
  const cap = phase === "positive" ? 8192 : 16777216;
  const expected = Buffer.alloc(length, 0x52);
  const leaf = "neutral-read.bin";
  const filename = path.join(root, leaf);
  await fs.writeFile(filename, expected, { flag: "wx", mode: 0o600 });
  const before = await fs.lstat(filename, { bigint: true });
  const rootInfo = await fs.lstat(root, { bigint: true });
  assert(before.isFile() && !before.isSymbolicLink());
  assert(rootInfo.isDirectory() && !rootInfo.isSymbolicLink());
  const scopePath = process.env.SELFREVIEW_RESOURCE_SCOPE;
  assert.deepEqual(io.readFileSync(scopePath), Buffer.from([0]));
  const scope = io.openSync(scopePath, "r+");
  const idle = Buffer.from([0]);
  const reading = Buffer.from([1]);
  const setActive = (value) =>
    assert.equal(io.writeSync(scope, value ? reading : idle, 0, 1, 0), 1);
  let directory;
  let read;
  let fileClosedVerified = false;
  let directoryClosedVerified = false;
  try {
    directory = await openNativeSafeDirectory(root, rootInfo);
    assert.deepEqual(
      scalarIdentity(directory.identity),
      scalarIdentity(rootInfo),
    );
    const loadedModule = io.realpathSync(
      process.env.SELFREVIEW_RESOURCE_MODULE,
    );
    assert.deepEqual(
      Object.keys(require.cache)
        .filter((name) => name.endsWith("store_cleanup.node"))
        .map((name) => io.realpathSync(name)),
      [loadedModule],
      "The traced module must be the actual loaded addon",
    );
    try {
      setActive(true);
      read = await directory.readNoFollow(leaf, cap);
    } finally {
      setActive(false);
    }
    assert.deepEqual(read.bytes, expected);
    assert.deepEqual(scalarIdentity(read.identity), scalarIdentity(before));
    assert.deepEqual(
      scalarIdentity(read.file.identity),
      scalarIdentity(before),
    );
    await read.file.close();
    await assert.rejects(
      read.file.read(cap),
      (error) =>
        error instanceof NativeSafeWriteError && error.code === "EBADF",
    );
    fileClosedVerified = true;
    await directory.close();
    await assert.rejects(
      directory.entries(1),
      (error) =>
        error instanceof NativeSafeWriteError && error.code === "EBADF",
    );
    directoryClosedVerified = true;
    const after = await fs.lstat(filename, { bigint: true });
    assert.deepEqual(scalarIdentity(after), scalarIdentity(before));
    assert.deepEqual(await fs.readFile(filename), expected);
    return {
      status: "READ_VERIFIED",
      phase,
      runtime: {
        node: process.version,
        modules: process.versions.modules,
        platform: process.platform,
        arch: process.arch,
      },
      loadedModule,
      binarySha256: hash(io.readFileSync(loadedModule)),
      operation: "readNoFollow",
      cap,
      returnedBytes: read.bytes.length,
      sha256: hash(read.bytes),
      identity: scalarIdentity(read.identity),
      rootIdentity: scalarIdentity(directory.identity),
      fileClosedVerified,
      directoryClosedVerified,
      rootRetained: root,
    };
  } finally {
    try {
      setActive(false);
      const closes = await Promise.allSettled([
        read && !fileClosedVerified ? read.file.close() : undefined,
        directory && !directoryClosedVerified ? directory.close() : undefined,
      ]);
      const failed = closes.filter((close) => close.status === "rejected");
      if (failed.length)
        throw new AggregateError(
          failed.map((close) => close.reason),
          "Native closure failed",
        );
    } finally {
      io.closeSync(scope);
    }
  }
}

main()
  .then(
    async (receipt) => {
      await fs.writeFile(receiptPath, JSON.stringify(receipt, null, 2) + "\n", {
        flag: "wx",
      });
    },
    async (error) => {
      await fs.writeFile(
        receiptPath,
        JSON.stringify(
          {
            status: "SETUP_FAILURE",
            phase,
            rootRetained: root,
            error: { name: error.name, message: error.message },
          },
          null,
          2,
        ) + "\n",
        { flag: "wx" },
      );
      process.exitCode = 2;
    },
  )
  .catch((error) => {
    console.error(`SETUP: child receipt failure: ${error.message}`);
    process.exitCode = 2;
  });
