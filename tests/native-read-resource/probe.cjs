const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "../..");
const evidence = path.join(root, ".test-out/native-read-resource");
const baseline = "cb8af4b023c8d4d0437c675d518bffa3218725c7";
const source = "native/store-cleanup/store_cleanup.cc";
const nativeFile = path.join(
  root,
  "native/prebuilds/linux-x64/store_cleanup.node",
);
const digest = (bytes) =>
  crypto.createHash("sha256").update(bytes).digest("hex");
const fileHash = (name) => digest(fs.readFileSync(name));
const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const json = (name, value) =>
  fs.writeFileSync(
    path.join(evidence, name),
    JSON.stringify(value, null, 2) + "\n",
    { flag: "wx" },
  );
const load = (name) =>
  JSON.parse(fs.readFileSync(path.join(evidence, name), "utf8"));
const bounds = Object.freeze({
  positiveBytes: 8192,
  positiveCap: 8192,
  tinyBytes: 1024,
  tinyCap: 16777216,
  largestNativeMalloc: 4096,
});

function inputs() {
  const names = execFileSync("git", ["ls-files", "-z"], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean)
    .sort();
  return Object.fromEntries(
    names.map((name) => [name, fileHash(path.join(root, name))]),
  );
}

function pins() {
  const nativeBytes = fs.readFileSync(path.join(root, source));
  assert.equal(
    digest(Buffer.from(nativeBytes.toString("utf8").replace(/\r\n/g, "\n"))),
    "29efd26c1bcd593d46a1f1468fd3e32c29aa092a7ff00f6341ace0b98c05c933",
  );
  for (const [name, expected] of Object.entries({
    "src/store/nativeSafeWrites.ts":
      "8984b5ec5e780ec27b83b4c477b74901af7cb5f0f056ba3e5228a7dafcfd53e1",
    "scripts/build-store-cleanup.mjs":
      "319537509b2d1c899545500bc892221e23457372c4ef7284b1daa31fccc2ac30",
    "package-lock.json":
      "c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993",
  }))
    assert.equal(
      fileHash(path.join(root, name)),
      expected,
      `Frozen input changed: ${name}`,
    );
  return {
    rawSourceSha256: digest(nativeBytes),
    lfSourceSha256:
      "29efd26c1bcd593d46a1f1468fd3e32c29aa092a7ff00f6341ace0b98c05c933",
    windowsRawSourceSha256:
      "f94bc1449fcc3076109efe1d12f16da5744ffc05d39a403bc50a4e2f2d5c2fd6",
  };
}

function prepare() {
  assert.equal(process.version, "v24.22.3");
  assert.equal(process.platform, "linux");
  assert.equal(process.arch, "x64");
  assert.equal(
    git("branch", "--show-current"),
    "feature/T-029-tiny-read-20261205",
  );
  if (process.env.GITHUB_SHA)
    assert.equal(git("rev-parse", "HEAD"), process.env.GITHUB_SHA);
  execFileSync("git", ["merge-base", "--is-ancestor", baseline, "HEAD"], {
    cwd: root,
  });
  const changes = execFileSync(
    "git",
    ["diff", "--name-status", "--no-renames", "-z", baseline, "HEAD"],
    { cwd: root, encoding: "utf8" },
  )
    .split("\0")
    .filter(Boolean);
  const allowedChanges = new Map([
    ["native/store-cleanup/store_cleanup.cc", "M"],
    ["tests/native-read-resource/probe.cjs", "M"],
    [".github/workflows/native-read-resource.yml", "M"],
    ["docs/reports/T-029-read-resource-test-packet-20261205.md", "M"],
    ["docs/reports/T-029-tiny-read-allocation-20261205.md", "A"],
  ]);
  for (let index = 0; index < changes.length; index += 2) {
    assert.equal(
      changes[index],
      allowedChanges.get(changes[index + 1]),
      "Unexpected candidate path/status",
    );
  }
  assert.equal(
    git("diff", "--name-only", "HEAD"),
    "",
    "Tracked working inputs differ from HEAD",
  );
  const glibc = process.report.getReport().header.glibcVersionRuntime;
  assert(glibc, "glibc Linux is required");
  const npm = execFileSync("npm", ["--version"], { encoding: "utf8" }).trim();
  assert.equal(npm, "11.20.0");
  json("inputs-before.json", inputs());
  json("prepare.json", {
    kind: "tinyReadCandidateNativeResource",
    baseline,
    commit: git("rev-parse", "HEAD"),
    tree: git("rev-parse", "HEAD^{tree}"),
    runtime: {
      node: process.version,
      modules: process.versions.modules,
      platform: process.platform,
      arch: process.arch,
      glibc,
      npm,
    },
    native: pins(),
    bounds,
    lockSha256: fileHash(path.join(root, "package-lock.json")),
    workflow: {
      run: process.env.GITHUB_RUN_ID ?? null,
      attempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
      sha: process.env.GITHUB_SHA ?? null,
    },
  });
}

function trace(raw, phase) {
  assert(
    raw.endsWith("\n") && Buffer.byteLength(raw) < 8 * 1024 * 1024,
    "Truncated/oversized trace",
  );
  const rows = raw
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.deepEqual(rows.shift(), { phase, ready: 1 });
  assert.deepEqual(rows.pop(), { phase, done: 1 });
  assert(rows.length > 0, "No actual native allocation was observed");
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ["bytes", "phase"]);
    assert.equal(row.phase, phase);
    assert(Number.isSafeInteger(row.bytes) && row.bytes >= 0);
  }
  return {
    observedNativeMallocs: rows.length,
    largestNativeMalloc: Math.max(...rows.map((row) => row.bytes)),
  };
}

function selfcheck() {
  const valid =
    '{"phase":"positive","ready":1}\n{"phase":"positive","bytes":8193}\n{"phase":"positive","done":1}\n';
  assert.deepEqual(trace(valid, "positive"), {
    observedNativeMallocs: 1,
    largestNativeMalloc: 8193,
  });
  for (const invalid of [
    "",
    valid.slice(0, -1),
    valid.replace('"positive","bytes"', '"tiny","bytes"'),
    valid.replace('"bytes":8193', '"bytes":-1'),
  ])
    assert.throws(() => trace(invalid, "positive"));
  json("harness-selfcheck.json", {
    parserChecks: "passed",
    nativeCallsMadeBySelfcheck: 0,
    syntheticParserFixturesOnly: true,
    rawMeasuredTracesTouched: false,
  });
}

function phaseRead(phase, bundle, interposer) {
  const retainedRoot = fs.mkdtempSync(path.join(evidence, `${phase}-root-`));
  const traceFile = path.join(evidence, `${phase}.trace.jsonl`);
  const receiptPath = path.join(evidence, `${phase}-read.json`);
  const scopeFile = path.join(evidence, `${phase}.scope`);
  fs.writeFileSync(scopeFile, Buffer.from([0]), { flag: "wx", mode: 0o600 });
  const child = spawnSync(
    process.execPath,
    [
      path.join(__dirname, "read-child.cjs"),
      phase,
      bundle,
      retainedRoot,
      receiptPath,
    ],
    {
      cwd: root,
      encoding: "utf8",
      timeout: 30000,
      maxBuffer: 4 * 1024 * 1024,
      env: {
        ...process.env,
        LD_PRELOAD: interposer,
        SELFREVIEW_RESOURCE_SCOPE: scopeFile,
        SELFREVIEW_RESOURCE_PHASE: phase,
        SELFREVIEW_RESOURCE_TRACE: traceFile,
        SELFREVIEW_RESOURCE_MODULE: fs.realpathSync(nativeFile),
      },
    },
  );
  fs.writeFileSync(
    path.join(evidence, `${phase}.stdout.log`),
    child.stdout ?? "",
    { flag: "wx" },
  );
  fs.writeFileSync(
    path.join(evidence, `${phase}.stderr.log`),
    child.stderr ?? "",
    { flag: "wx" },
  );
  json(`${phase}-process.json`, {
    status: child.status,
    signal: child.signal,
    error: child.error
      ? { code: child.error.code, message: child.error.message }
      : null,
    rootRetained: retainedRoot,
  });
  assert(
    !child.error && child.signal === null && child.status === 0,
    `${phase}: child/loader/read/trace failure is SETUP, not resource RED`,
  );
  assert.equal(child.stderr, "", "Unexpected child diagnostics are SETUP");
  assert.deepEqual(
    fs.readFileSync(scopeFile),
    Buffer.from([0]),
    "Read scope was not closed",
  );
  const read = load(`${phase}-read.json`);
  const expectedBytes = phase === "positive" ? 8192 : 1024;
  assert.equal(read.status, "READ_VERIFIED");
  assert.equal(read.phase, phase);
  assert.deepEqual(read.runtime, {
    node: process.version,
    modules: process.versions.modules,
    platform: process.platform,
    arch: process.arch,
  });
  assert.equal(read.loadedModule, fs.realpathSync(nativeFile));
  assert.equal(read.binarySha256, fileHash(nativeFile));
  assert.equal(read.operation, "readNoFollow");
  assert.equal(read.cap, phase === "positive" ? 8192 : 16777216);
  assert.equal(read.returnedBytes, expectedBytes);
  assert.equal(read.sha256, digest(Buffer.alloc(expectedBytes, 0x52)));
  assert.equal(read.fileClosedVerified, true);
  assert.equal(read.directoryClosedVerified, true);
  const metrics = trace(fs.readFileSync(traceFile, "utf8"), phase);
  const receipt = {
    ...metrics,
    traceSha256: fileHash(traceFile),
    readReceiptSha256: fileHash(receiptPath),
    read,
  };
  json(`${phase}-trace-receipt.json`, receipt);
  return receipt;
}

async function run() {
  const prepared = load("prepare.json");
  assert.equal(process.version, prepared.runtime.node);
  assert.equal(process.versions.modules, prepared.runtime.modules);
  assert.equal(process.platform, prepared.runtime.platform);
  assert.equal(process.arch, prepared.runtime.arch);
  assert.equal(
    process.report.getReport().header.glibcVersionRuntime,
    prepared.runtime.glibc,
  );
  assert.equal(prepared.commit, git("rev-parse", "HEAD"));
  assert.deepEqual(prepared.native, pins());
  assert.deepEqual(prepared.bounds, bounds);
  assert.deepEqual(load("inputs-before.json"), inputs());
  assert(
    !process.env.LD_PRELOAD,
    "Parent must not inherit unrelated instrumentation",
  );
  selfcheck();
  const interposer = fs.realpathSync(path.join(evidence, "allocator-trace.so"));
  const binary = fs.readFileSync(nativeFile);
  assert.equal(binary.subarray(0, 4).toString("hex"), "7f454c46");
  assert.equal(
    digest(binary),
    fileHash(
      path.join(root, "native/store-cleanup/build/Release/store_cleanup.node"),
    ),
  );
  const buildLogs = Object.fromEntries(
    ["toolchain.log", "native-build.log", "interposer-build.log"].map(
      (name) => [name, fileHash(path.join(evidence, name))],
    ),
  );
  json("build-receipt.json", {
    source: pins(),
    binarySha256: digest(binary),
    compilerOutputMatchesPackagedBinary: true,
    nativeCommand: "npm run build:native",
    interposerSha256: fileHash(interposer),
    buildLogs,
    lockSha256: prepared.lockSha256,
    commit: prepared.commit,
    tree: prepared.tree,
  });
  const bundle = path.join(evidence, "native-wrapper.cjs");
  assert(!fs.existsSync(bundle), "Refuse to overwrite a prior wrapper bundle");
  require(path.join(root, "node_modules/esbuild")).buildSync({
    stdin: {
      contents:
        'export { openNativeSafeDirectory, NativeSafeWriteError } from "./src/store/nativeSafeWrites";',
      resolveDir: root,
      loader: "ts",
    },
    outfile: bundle,
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node24",
    define: { __dirname: JSON.stringify(path.join(root, "src/store")) },
  });
  const positive = phaseRead("positive", bundle, interposer);
  assert(
    positive.largestNativeMalloc >= bounds.positiveBytes,
    "SETUP: positive control did not trace the actual >=8192-byte allocation",
  );
  json("positive-control.json", { status: "PASS", ...positive });
  const tiny = phaseRead("tiny", bundle, interposer);
  const after = inputs();
  json("inputs-after.json", after);
  assert.deepEqual(
    after,
    load("inputs-before.json"),
    "Input drift invalidates resource evidence",
  );
  const passed = tiny.largestNativeMalloc <= bounds.largestNativeMalloc;
  json("result.json", {
    status: passed ? "RESOURCE_PASS" : "RESOURCE_RED",
    positiveControl: "PASS",
    bounds,
    positive,
    tiny,
    inputsUnchanged: true,
    commit: prepared.commit,
    tree: prepared.tree,
    binarySha256: digest(binary),
    bundleSha256: fileHash(bundle),
    productAccepted: false,
    releaseApproved: false,
  });
  // Both physical read/closure receipts and raw traces exist before this sole resource assertion.
  assert(
    tiny.largestNativeMalloc <= 4096,
    `[RESOURCE RED] largest actual addon-stack malloc was ${tiny.largestNativeMalloc} bytes; fixed bound is 4096`,
  );
}

fs.mkdirSync(evidence, { recursive: true });
const mode = process.argv[2];
Promise.resolve()
  .then(() => {
    assert(["prepare", "run"].includes(mode));
    return mode === "prepare" ? prepare() : run();
  })
  .catch((error) => {
    if (
      error.code === "ERR_ASSERTION" &&
      error.message.startsWith("[RESOURCE RED]")
    ) {
      console.error(error.message);
      process.exitCode = 1;
      return;
    }
    const failure = {
      status: "SETUP_FAILURE",
      mode,
      error: { name: error.name, message: error.message },
      resourceRedClaimed: false,
    };
    try {
      json("setup-failure.json", failure);
    } catch {
      /* Existing evidence is never overwritten. */
    }
    console.error(`SETUP, not resource RED: ${error.message}`);
    process.exitCode = 2;
  });
