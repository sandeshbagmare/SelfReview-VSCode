const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const { join } = require("node:path");

const handles = [];
const receiverCase = process.argv[3];
let phase = "setup";
const digest = (path) =>
  createHash("sha256").update(fs.readFileSync(path)).digest("hex");

function emit(message) {
  // The case marker must reach the pipe before a native crash can interrupt us.
  const bytes = Buffer.from(`${JSON.stringify(message)}\n`);
  let offset = 0;
  while (offset < bytes.length) {
    const written = fs.writeSync(1, bytes, offset, bytes.length - offset);
    if (written === 0) throw new Error("Could not write receiver case record");
    offset += written;
  }
}

function identity(value) {
  assert.equal(typeof value?.dev, "bigint", "native dev must be bigint");
  assert.equal(typeof value?.ino, "bigint", "native ino must be bigint");
  return { dev: value.dev.toString(), ino: value.ino.toString() };
}

function closeAll() {
  let failure;
  while (handles.length) {
    try {
      handles.pop().close();
    } catch (error) {
      failure ??= error;
    }
  }
  if (failure) throw failure;
}

try {
  assert.ok(["valid", "plain", "legacy", "proxy"].includes(receiverCase));
  const directory = process.argv[2];
  assert.equal(fs.realpathSync(directory), fs.realpathSync(process.cwd()));
  const root = join(__dirname, "..", "..");
  const binary = join(
    root,
    "native",
    "prebuilds",
    `${process.platform}-${process.arch}`,
    "store_cleanup.node",
  );
  const binarySha = digest(binary);
  const sourceSha = digest(
    join(root, "native", "store-cleanup", "store_cleanup.cc"),
  );
  assert.equal(binarySha, process.argv[4], "prebuild changed before loading");
  assert.equal(sourceSha, process.argv[5], "source changed before loading");
  const binding = require(binary);
  assert.equal(
    typeof binding.openSafeDirectory,
    "function",
    "missing safe export",
  );
  assert.equal(
    typeof binding.openDirectory,
    "function",
    "missing cleanup export",
  );
  const expected = fs.statSync(directory, { bigint: true });
  const safe = binding.openSafeDirectory(directory, expected.dev, expected.ino);
  handles.push(safe);
  assert.equal(typeof safe.close, "function", "missing safe close");
  assert.equal(typeof safe.readNoFollow, "function", "missing safe read");
  const legacy = binding.openDirectory(directory, expected.dev, expected.ino);
  assert.ok(legacy, "legacy open did not retain the fixture directory");
  handles.push(legacy);
  assert.equal(typeof legacy.close, "function", "missing legacy close");
  assert.equal(typeof legacy.unlink, "function", "missing legacy unlink");
  const read = safe.readNoFollow("fixture.json", 64);
  handles.push(read.file);
  assert.equal(typeof read.file.close, "function", "missing safe file close");
  const getter = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(safe),
    "identity",
  )?.get;
  assert.equal(typeof getter, "function", "missing native identity getter");

  emit({ kind: "case", case: receiverCase, binarySha, sourceSha });
  phase = "behavior";
  let result;
  if (receiverCase === "valid") {
    const directoryIdentity = identity(Reflect.apply(getter, safe, []));
    const fileIdentity = identity(Reflect.apply(getter, read.file, []));
    const readIdentity = identity(read.identity);
    assert.ok(Buffer.isBuffer(read.bytes), "native read must return a Buffer");
    read.file.close();
    safe.close();
    legacy.close();
    const reopened = binding.openDirectory(
      directory,
      expected.dev,
      expected.ino,
    );
    assert.ok(reopened, "legacy directory must reopen after close");
    handles.push(reopened);
    reopened.close();
    result = {
      outcome: "valid",
      directory: directoryIdentity,
      file: fileIdentity,
      readIdentity,
      closedDirectory: identity(Reflect.apply(getter, safe, [])),
      closedFile: identity(Reflect.apply(getter, read.file, [])),
      bytes: read.bytes.toString("hex"),
      cleanup: "opened-closed-reopened-closed",
    };
  } else {
    const receiver =
      receiverCase === "plain"
        ? {}
        : receiverCase === "legacy"
          ? legacy
          : new Proxy(legacy, {});
    try {
      Reflect.apply(getter, receiver, []);
      result = { outcome: "returned" };
    } catch (error) {
      result = {
        outcome: "threw",
        error: {
          name: error?.name,
          typeError: error instanceof TypeError,
          code: error?.code,
          operation: error?.operation,
          applied: error?.applied,
          mayHaveApplied: error?.mayHaveApplied,
        },
      };
    }
  }
  closeAll();
  emit({ kind: "result", case: receiverCase, ...result });
} catch (error) {
  let message = String(error);
  try {
    closeAll();
  } catch (closeError) {
    message += `; close failure: ${String(closeError)}`;
  }
  emit({
    kind: phase === "setup" ? "setupFailure" : "failure",
    case: receiverCase,
    message: message.slice(0, 2000),
  });
  process.exitCode = phase === "setup" ? 2 : 1;
}
