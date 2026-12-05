const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const { join } = require("node:path");

const handles = [];
const name = process.argv[3];
let phase = "setup";
let build;
const track = (handle) => {
  handles.push(handle);
  return handle;
};
const statIdentity = (path) => {
  const { dev, ino } = fs.statSync(path, { bigint: true });
  return { dev, ino };
};
const digest = (path) =>
  createHash("sha256").update(fs.readFileSync(path)).digest("hex");

function emit(message) {
  const bytes = Buffer.from(`${JSON.stringify(message)}\n`);
  let offset = 0;
  while (offset < bytes.length) {
    const written = fs.writeSync(1, bytes, offset, bytes.length - offset);
    if (!written) throw new Error("Could not write native case record");
    offset += written;
  }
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

// Failed create/move syscalls retain conservative uncertainty, even on EEXIST.
function nativeError(action, operation, code, mayHaveApplied = false) {
  let observed;
  assert.throws(action, (error) => {
    assert.equal(error.code, code);
    assert.equal(error.operation, operation);
    assert.equal(error.applied, false);
    assert.equal(error.mayHaveApplied, mayHaveApplied);
    observed = error;
    return true;
  });
  return observed;
}

function readAt(directory, leaf, path, bytes) {
  const result = directory.readNoFollow(leaf, 64);
  track(result.file);
  assert.deepEqual(result.identity, statIdentity(path));
  assert.deepEqual(result.file.identity, statIdentity(path));
  assert.ok(Buffer.isBuffer(result.bytes));
  assert.deepEqual(result.bytes, Buffer.from(bytes));
  return result.file;
}

function openChild(parent, leaf, path) {
  const expected = statIdentity(path);
  const child = track(parent.openChild(leaf, expected.dev, expected.ino));
  assert.deepEqual(child.identity, expected);
  return child;
}

function fixtureChange(action) {
  phase = "fixture";
  const result = action();
  phase = "behavior";
  return result;
}

function depthTenReadLineage(safe, work, substitute) {
  const route = Array.from(
    { length: 10 },
    (_, index) => `d-${String(index + 1).padStart(2, "0")}`,
  );
  let directory = safe;
  let path = work;
  for (const leaf of route) {
    path = join(path, leaf);
    directory = openChild(directory, leaf, path);
  }
  const filePath = join(path, "retained.bin");
  const originalFile = statIdentity(filePath);
  const retained = readAt(
    directory,
    "retained.bin",
    filePath,
    "Depth-ten original\n",
  );
  if (substitute) {
    const ancestor = join(work, ...route.slice(0, 5));
    const detached = join(work, "detached-d-05");
    const replacement = join(work, "replacement-d-05");
    const originalAncestor = statIdentity(ancestor);
    fixtureChange(() => {
      assert.equal(fs.existsSync(detached), false);
      assert.equal(fs.existsSync(replacement), false);
      try {
        fs.renameSync(ancestor, detached);
      } catch (error) {
        throw new Error(
          `[LINEAGE ACTOR: initial rename] code=${String(error?.code)}; ${String(error)}`,
        );
      }
      fs.mkdirSync(join(ancestor, ...route.slice(5)), { recursive: true });
      fs.writeFileSync(
        join(ancestor, "sentinel.bin"),
        "Replacement ancestor\n",
        { flag: "wx" },
      );
      fs.writeFileSync(
        join(ancestor, ...route.slice(5), "retained.bin"),
        "Replacement leaf\n",
        { flag: "wx" },
      );
      assert.deepEqual(statIdentity(detached), originalAncestor);
      assert.notDeepEqual(statIdentity(ancestor), originalAncestor);
      assert.deepEqual(
        statIdentity(join(detached, ...route.slice(5), "retained.bin")),
        originalFile,
      );
    });
    nativeError(
      () => track(directory.readNoFollow("retained.bin", 64).file),
      "readNoFollow",
      "ESTALE",
    );
    nativeError(() => retained.read(64), "read", "ESTALE");
    fixtureChange(() => {
      assert.equal(fs.existsSync(replacement), false);
      fs.renameSync(ancestor, replacement);
      fs.renameSync(detached, ancestor);
      assert.deepEqual(statIdentity(ancestor), originalAncestor);
      assert.equal(fs.existsSync(detached), false);
    });
  }
  readAt(directory, "retained.bin", filePath, "Depth-ten original\n");
  // Native reads have no Store uncertainty latch; restoration is not Store recovery.
  assert.deepEqual(retained.read(64), {
    identity: originalFile,
    bytes: Buffer.from("Depth-ten original\n"),
  });
}

const operations = {
  "exclusive-io"(safe, work) {
    const path = join(work, "owned.bin");
    const file = track(safe.createExclusive("owned.bin"));
    assert.deepEqual(file.identity, statIdentity(path));
    file.writeAll(Buffer.from("Owned payload\n"));
    file.append(Buffer.from("Tail\n"));
    nativeError(
      () => file.writeAll(Buffer.from("forbidden")),
      "writeAll",
      "EPERM",
    );
    assert.deepEqual(file.read(64), {
      identity: statIdentity(path),
      bytes: Buffer.from("Owned payload\nTail\n"),
    });
    file.sync();
    file.close();
    safe.syncNamespace();
    const reopened = readAt(safe, "owned.bin", path, "Owned payload\nTail\n");
    reopened.sync();
    nativeError(
      () => reopened.writeAll(Buffer.from("forbidden")),
      "writeAll",
      "EPERM",
    );
    nativeError(
      () => reopened.append(Buffer.from("forbidden")),
      "append",
      "EPERM",
    );
    nativeError(() => reopened.read(1), "read", "EFBIG");
    assert.deepEqual(reopened.read(64), {
      identity: statIdentity(path),
      bytes: Buffer.from("Owned payload\nTail\n"),
    });
  },

  "collisions-move"(safe, work) {
    const from = openChild(safe, "from", join(work, "from"));
    const to = openChild(safe, "to", join(work, "to"));
    const sourcePath = join(work, "from", "source.bin");
    const winnerPath = join(work, "to", "winner.bin");
    const source = statIdentity(sourcePath);
    const winner = statIdentity(winnerPath);
    nativeError(
      () => track(to.createExclusive("winner.bin")),
      "createExclusive",
      "EEXIST",
      true,
    );
    const collision = nativeError(
      () => from.moveNoReplace("source.bin", to, "winner.bin"),
      "moveNoReplace",
      "EEXIST",
      true,
    );
    assert.deepEqual(collision.sourceIdentity, source);
    assert.deepEqual(statIdentity(sourcePath), source);
    assert.deepEqual(statIdentity(winnerPath), winner);
    assert.equal(fs.readFileSync(sourcePath, "utf8"), "Move source\n");
    assert.equal(fs.readFileSync(winnerPath, "utf8"), "Destination winner\n");
    assert.deepEqual(from.moveNoReplace("source.bin", to, "moved.bin"), source);
    assert.equal(fs.existsSync(sourcePath), false);
    assert.deepEqual(statIdentity(join(work, "to", "moved.bin")), source);
    from.syncNamespace();
    to.syncNamespace();
    readAt(
      to,
      "moved.bin",
      join(work, "to", "moved.bin"),
      "Move source\n",
    ).sync();
    assert.deepEqual(from.entries(4), []);
    assert.deepEqual(to.entries(4).sort(), ["moved.bin", "winner.bin"]);
  },

  "observed-directories"(safe, work) {
    const observedPath = join(work, "observed");
    const observed = openChild(safe, "observed", observedPath);
    const created = track(safe.createChild("created"));
    assert.deepEqual(created.identity, statIdentity(join(work, "created")));
    safe.syncNamespace();
    created.syncNamespace();
    readAt(
      observed,
      "note.bin",
      join(observedPath, "note.bin"),
      "Observed contents\n",
    ).sync();
    const expected = statIdentity(observedPath);
    nativeError(
      () =>
        track(
          safe.openChild(
            "observed",
            expected.dev,
            expected.ino === 1n ? 2n : 1n,
          ),
        ),
      "openChild",
      "ESTALE",
    );
    nativeError(
      () => track(safe.createChild("observed")),
      "createChild",
      "EEXIST",
      true,
    );
    assert.deepEqual(safe.entries(4).sort(), [
      "control.bin",
      "created",
      "observed",
    ]);
    nativeError(() => safe.entries(1), "entries", "E2BIG");
    created.close();
    nativeError(
      () => track(created.createExclusive("forbidden.bin")),
      "createExclusive",
      "EBADF",
    );
    safe.close();
    nativeError(() => observed.entries(4), "entries", "EBADF");
  },

  "invalid-leaves"(safe) {
    const names = [
      "",
      ".",
      "..",
      "../outside.bin",
      "..\\outside.bin",
      "control.bin:stream",
      "bad\0leaf",
      "CON.txt",
      "trailing.",
      "a".repeat(256),
      "\ud800",
    ];
    const { dev, ino } = safe.identity;
    for (const leaf of names) {
      nativeError(
        () => track(safe.createExclusive(leaf)),
        "createExclusive",
        "EINVAL",
      );
      nativeError(() => track(safe.createChild(leaf)), "createChild", "EINVAL");
      nativeError(
        () => track(safe.openChild(leaf, dev, ino)),
        "openChild",
        "EINVAL",
      );
      nativeError(
        () => track(safe.readNoFollow(leaf, 64).file),
        "readNoFollow",
        "EINVAL",
      );
      nativeError(
        () => safe.moveNoReplace(leaf, safe, "unused.bin"),
        "moveNoReplace",
        "EINVAL",
      );
      nativeError(
        () => safe.moveNoReplace("source.bin", safe, leaf),
        "moveNoReplace",
        "EINVAL",
      );
    }
  },

  authority(safe, work, _fixture, legacy) {
    nativeError(() => safe.read(64), "read", "EBADF");
    for (const target of [{}, legacy, new Proxy(legacy, {})])
      nativeError(
        () => safe.moveNoReplace("source.bin", target, "destination.bin"),
        "moveNoReplace",
        "EINVAL",
      );
    const file = readAt(
      safe,
      "control.bin",
      join(work, "control.bin"),
      "Native operations control\n",
    );
    nativeError(
      () => safe.moveNoReplace("source.bin", file, "destination.bin"),
      "moveNoReplace",
      "EBADF",
    );
    nativeError(
      () => safe.moveNoReplace("source.bin", safe, "source.bin"),
      "moveNoReplace",
      "EINVAL",
    );
  },

  "parent-replacement"(safe, work, fixture) {
    const branch = openChild(safe, "branch", join(work, "branch"));
    const retained = readAt(
      branch,
      "retained.bin",
      join(work, "branch", "retained.bin"),
      "Retained original\n",
    );
    const captured = join(fixture, "captured");
    fixtureChange(() => {
      fs.renameSync(work, captured);
      fs.mkdirSync(work);
      fs.writeFileSync(join(work, "replacement.bin"), "Replacement root\n", {
        flag: "wx",
      });
    });
    const file = track(safe.createExclusive("confined.bin"));
    file.writeAll(Buffer.from("Confined write\n"));
    safe.syncNamespace();
    file.sync();
    assert.deepEqual(safe.identity, statIdentity(captured));
    assert.deepEqual(
      file.identity,
      statIdentity(join(captured, "confined.bin")),
    );
    assert.equal(fs.existsSync(join(work, "confined.bin")), false);
    assert.deepEqual(branch.entries(4), ["retained.bin"]);
    fixtureChange(() => {
      fs.renameSync(join(captured, "branch"), join(captured, "detached"));
      fs.mkdirSync(join(captured, "branch"));
      fs.writeFileSync(
        join(captured, "branch", "sentinel.bin"),
        "Replacement branch\n",
        { flag: "wx" },
      );
    });
    nativeError(
      () => track(branch.createExclusive("forbidden.bin")),
      "createExclusive",
      "ESTALE",
    );
    nativeError(() => branch.syncNamespace(), "syncNamespace", "ESTALE");
    nativeError(
      () => retained.append(Buffer.from("forbidden")),
      "append",
      "ESTALE",
    );
    nativeError(
      () => safe.moveNoReplace("source.bin", branch, "redirected.bin"),
      "moveNoReplace",
      "ESTALE",
    );
    assert.equal(
      fs.readFileSync(join(captured, "detached", "retained.bin"), "utf8"),
      "Retained original\n",
    );
    assert.equal(
      fs.readFileSync(join(captured, "branch", "sentinel.bin"), "utf8"),
      "Replacement branch\n",
    );
  },

  "read-lineage-depth10-benign"(safe, work) {
    depthTenReadLineage(safe, work, false);
  },

  "read-lineage-depth10-substitution"(safe, work) {
    depthTenReadLineage(safe, work, true);
  },
};

try {
  assert.ok(Object.hasOwn(operations, name), "unknown operation case");
  const fixture = process.argv[2];
  assert.equal(fs.realpathSync(fixture), fs.realpathSync(process.cwd()));
  const work = join(fixture, "work");
  const root = join(__dirname, "..", "..");
  const binary = join(
    root,
    "native",
    "prebuilds",
    `${process.platform}-${process.arch}`,
    "store_cleanup.node",
  );
  const source = join(root, "native", "store-cleanup", "store_cleanup.cc");
  const compiled = join(
    root,
    "native",
    "store-cleanup",
    "build",
    "Release",
    "store_cleanup.node",
  );
  build = { binarySha: digest(binary), sourceSha: digest(source) };
  assert.equal(build.binarySha, process.argv[4], "packaged addon changed");
  assert.equal(build.sourceSha, process.argv[5], "native source changed");
  assert.equal(digest(compiled), build.binarySha, "compiler output differs");
  const binding = require(binary);
  assert.equal(
    typeof binding.openSafeDirectory,
    "function",
    "missing safe export",
  );
  assert.equal(
    typeof binding.openDirectory,
    "function",
    "missing legacy export",
  );
  const expected = statIdentity(work);
  const safe = track(
    binding.openSafeDirectory(work, expected.dev, expected.ino),
  );
  assert.deepEqual(safe.identity, expected);
  for (const method of [
    "openChild",
    "createChild",
    "createExclusive",
    "readNoFollow",
    "moveNoReplace",
    "entries",
    "syncNamespace",
    "read",
    "writeAll",
    "append",
    "sync",
    "close",
  ])
    assert.equal(
      typeof safe[method],
      "function",
      `missing native method: ${method}`,
    );
  assert.equal(
    typeof Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(safe),
      "identity",
    )?.get,
    "function",
    "missing prototype getter",
  );
  const legacy = track(binding.openDirectory(work, expected.dev, expected.ino));
  assert.ok(legacy, "legacy open control failed");
  assert.equal(typeof legacy.close, "function", "missing legacy close");
  const control = readAt(
    safe,
    "control.bin",
    join(work, "control.bin"),
    "Native operations control\n",
  );
  for (const method of ["read", "sync", "close", "writeAll", "append"])
    assert.equal(
      typeof control[method],
      "function",
      `missing native file method: ${method}`,
    );
  control.close();
  emit({ kind: "case", case: name, ...build });
  phase = "behavior";
  operations[name](safe, work, fixture, legacy);
  closeAll();
  emit({ kind: "result", case: name, outcome: "verified", ...build });
} catch (error) {
  const failedPhase = phase;
  let message = String(error);
  try {
    closeAll();
  } catch (closeError) {
    message += `; close failure: ${String(closeError)}`;
  }
  emit({
    kind: failedPhase === "setup" ? "setupFailure" : "failure",
    case: name,
    phase: failedPhase,
    ...build,
    message: message.slice(0, 4000),
  });
  process.exitCode = failedPhase === "setup" ? 2 : 1;
}
