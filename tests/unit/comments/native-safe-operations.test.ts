import { describe, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const executable = fileURLToPath(
  new URL("../../fixtures/native-safe-operations.cjs", import.meta.url),
);
const cases = [
  "exclusive-io",
  "collisions-move",
  "observed-directories",
  "invalid-leaves",
  "authority",
  "parent-replacement",
  "read-lineage-depth10-benign",
  "read-lineage-depth10-substitution",
] as const;
type OperationCase = (typeof cases)[number];
type Files = Record<string, string>;
interface ChildExit {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
}
const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function initialFiles(name: OperationCase): Files {
  const files: Files = {
    "outside.bin": "Outside native root\n",
    "outside-dir/note.bin": "Outside directory\n",
    "work/control.bin": "Native operations control\n",
  };
  if (name === "collisions-move") {
    files["work/from/source.bin"] = "Move source\n";
    files["work/to/winner.bin"] = "Destination winner\n";
  }
  if (name === "observed-directories")
    files["work/observed/note.bin"] = "Observed contents\n";
  if (["invalid-leaves", "authority", "parent-replacement"].includes(name))
    files["work/source.bin"] = "Move source\n";
  if (name === "parent-replacement")
    files["work/branch/retained.bin"] = "Retained original\n";
  if (
    name === "read-lineage-depth10-benign" ||
    name === "read-lineage-depth10-substitution"
  ) {
    files["work/d-01/d-02/d-03/d-04/d-05/sentinel.bin"] = "Original ancestor\n";
    files[
      "work/d-01/d-02/d-03/d-04/d-05/d-06/d-07/d-08/d-09/d-10/retained.bin"
    ] = "Depth-ten original\n";
  }
  return files;
}

function expectedFiles(name: OperationCase): Files {
  const files = initialFiles(name);
  if (name === "exclusive-io")
    files["work/owned.bin"] = "Owned payload\nTail\n";
  if (name === "collisions-move") {
    delete files["work/from/source.bin"];
    files["work/to/moved.bin"] = "Move source\n";
  }
  if (name === "parent-replacement") {
    delete files["work/control.bin"];
    delete files["work/source.bin"];
    delete files["work/branch/retained.bin"];
    files["captured/control.bin"] = "Native operations control\n";
    files["captured/source.bin"] = "Move source\n";
    files["captured/detached/retained.bin"] = "Retained original\n";
    files["captured/confined.bin"] = "Confined write\n";
    files["captured/branch/sentinel.bin"] = "Replacement branch\n";
    files["work/replacement.bin"] = "Replacement root\n";
  }
  if (name === "read-lineage-depth10-substitution") {
    files["work/replacement-d-05/sentinel.bin"] = "Replacement ancestor\n";
    files["work/replacement-d-05/d-06/d-07/d-08/d-09/d-10/retained.bin"] =
      "Replacement leaf\n";
  }
  return files;
}

async function snapshot(directory: string) {
  const files: Files = {};
  const identities: Record<string, { dev: string; ino: string }> = {};
  const directories: string[] = [];
  async function visit(relative: string): Promise<void> {
    const path = join(directory, relative);
    const stat = await fs.lstat(path, { bigint: true });
    if (relative)
      identities[relative] = {
        dev: stat.dev.toString(),
        ino: stat.ino.toString(),
      };
    if (stat.isDirectory()) {
      if (relative) directories.push(relative);
      for (const name of (await fs.readdir(path)).sort())
        await visit(relative ? `${relative}/${name}` : name);
    } else {
      expect(stat.isFile(), `unexpected non-regular entry: ${relative}`).toBe(
        true,
      );
      files[relative] = (await fs.readFile(path)).toString("hex");
    }
  }
  await visit("");
  return { files, identities, directories: directories.sort() };
}

async function actualBuild() {
  try {
    const native = join(root, "native", "store-cleanup");
    const headers = join(root, "node_modules", "node-addon-api");
    const source = join(native, "store_cleanup.cc");
    const binary = join(
      root,
      "native",
      "prebuilds",
      `${process.platform}-${process.arch}`,
      "store_cleanup.node",
    );
    const compiled = join(native, "build", "Release", "store_cleanup.node");
    const inputs = [
      source,
      join(native, "binding.gyp"),
      join(root, "scripts", "build-store-cleanup.mjs"),
      join(headers, "package.json"),
      ...(await fs.readdir(headers))
        .filter((name) => name.endsWith(".h"))
        .map((name) => join(headers, name)),
    ];
    const [binaryStat, compiledStat, inputStats] = await Promise.all([
      fs.lstat(binary),
      fs.lstat(compiled),
      Promise.all(inputs.map((path) => fs.lstat(path))),
    ]);
    if (
      ![binaryStat, compiledStat, ...inputStats].every((stat) =>
        stat.isFile(),
      ) ||
      compiledStat.mtimeMs <
        Math.max(...inputStats.map((stat) => stat.mtimeMs)) ||
      binaryStat.mtimeMs < compiledStat.mtimeMs
    )
      throw new Error("Native build is stale or not a regular-file artifact");
    const [binaryBytes, compiledBytes, sourceBytes] = await Promise.all([
      fs.readFile(binary),
      fs.readFile(compiled),
      fs.readFile(source),
    ]);
    if (!binaryBytes.length || !binaryBytes.equals(compiledBytes))
      throw new Error("Packaged addon differs from compiler output");
    return { binarySha: digest(binaryBytes), sourceSha: digest(sourceBytes) };
  } catch (error) {
    throw new Error(`[SETUP, not behavioral RED] ${String(error)}`);
  }
}

async function bounded<T>(
  pending: Promise<T>,
  ms: number,
  message: () => string,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      pending,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(message())), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function runCase(name: OperationCase) {
  const artifacts = join(
    root,
    ".test-out",
    "diagnostics",
    "native-safe-operations",
  );
  await fs.mkdir(artifacts, { recursive: true });
  const directory = await fs.mkdtemp(join(artifacts, `${name}-`));
  const fixture = join(directory, "fixture");
  let child: ChildProcess | undefined;
  let exit: Promise<ChildExit> | undefined;
  let closed = false;
  let passed = false;
  let stdout = "";
  let stderr = "";
  let problem: unknown;
  const diagnostic = () =>
    `case=${name}; retained=${directory}; stdout=${stdout}; stderr=${stderr}`;
  try {
    await fs.writeFile(
      join(directory, "case.json"),
      JSON.stringify({ case: name }),
    );
    for (const [relative, bytes] of Object.entries(initialFiles(name))) {
      const path = join(fixture, relative);
      await fs.mkdir(dirname(path), { recursive: true });
      await fs.writeFile(path, bytes, { flag: "wx" });
    }
    const before = await snapshot(fixture);
    const build = await actualBuild();
    await fs.writeFile(
      join(directory, "case.json"),
      JSON.stringify({ case: name, ...build }),
    );
    const running = spawn(
      process.execPath,
      [executable, fixture, name, build.binarySha, build.sourceSha],
      { cwd: fixture, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    child = running;
    exit = new Promise<ChildExit>((resolve) => {
      running.once("close", (code, signal) => {
        closed = true;
        resolve({ code, signal });
      });
    });
    let launchError: Error | undefined;
    let overflow = false;
    running.once("error", (error) => {
      launchError = error;
    });
    running.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
      if (Buffer.byteLength(stdout) > 16_384) {
        overflow = true;
        stdout = stdout.slice(0, 8192);
        running.kill("SIGKILL");
      }
    });
    running.stderr?.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString("utf8")).slice(-8192);
    });
    const status = await bounded(
      exit,
      3000,
      () => `[CHILD TIMEOUT, never a pass] ${diagnostic()}`,
    );
    if (launchError)
      throw new Error(`[SETUP, not behavioral RED] ${String(launchError)}`);
    const lines = stdout.trimEnd().split("\n");
    let marker: unknown;
    try {
      marker = JSON.parse(lines[0] ?? "null") as unknown;
    } catch {
      throw new Error(
        `[SETUP: malformed case marker, not behavioral RED] ${diagnostic()}`,
      );
    }
    if (record(marker) && marker.kind === "setupFailure")
      throw new Error(`[SETUP, not behavioral RED] ${diagnostic()}`);
    expect(marker, `[SETUP: exact case marker] ${diagnostic()}`).toEqual({
      kind: "case",
      case: name,
      ...build,
    });
    console.info(
      JSON.stringify({
        kind: "nativeOperationArtifact",
        case: name,
        phase: "case-marker-verified",
        ...build,
      }),
    );
    expect(overflow, diagnostic()).toBe(false);
    expect(
      lines,
      `[PROTOCOL: exactly two lines; exit=${status.code}/${status.signal}] ${diagnostic()}`,
    ).toHaveLength(2);
    let result: unknown;
    try {
      result = JSON.parse(lines[1]!) as unknown;
    } catch {
      throw new Error(`[PROTOCOL: malformed result] ${diagnostic()}`);
    }
    if (
      name === "read-lineage-depth10-substitution" &&
      record(result) &&
      result.kind === "failure" &&
      result.phase === "fixture"
    ) {
      const actorState = await snapshot(fixture);
      await fs.writeFile(
        join(directory, "lineage-setup.json"),
        JSON.stringify({ before, after: actorState }),
      );
      if (
        typeof result.message === "string" &&
        result.message.startsWith("Error: [LINEAGE ACTOR: initial rename]")
      )
        expect(
          actorState,
          `[SETUP BLOCK: refused ancestor rename changed physical state] ${diagnostic()}`,
        ).toEqual(before);
      throw new Error(
        `[SETUP BLOCK: ancestor actor incomplete, not native RED/GREEN] ${diagnostic()}`,
      );
    }
    if (record(result) && result.kind === "failure") {
      const category =
        result.phase === "behavior"
          ? "BEHAVIORAL"
          : "FIXTURE, not native behavioral RED";
      throw new Error(`[${category}] ${diagnostic()}`);
    }
    expect(
      status,
      `[CHILD EXIT, never a pass on signal/nonzero] ${diagnostic()}`,
    ).toEqual({ code: 0, signal: null });
    expect(
      result,
      `[PROTOCOL: exact result correlation] ${diagnostic()}`,
    ).toEqual({ kind: "result", case: name, outcome: "verified", ...build });
    expect(
      await actualBuild(),
      "native artifacts changed during the case",
    ).toEqual(build);
    const after = await snapshot(fixture);
    expect(after.files).toEqual(
      Object.fromEntries(
        Object.entries(expectedFiles(name)).map(([path, bytes]) => [
          path,
          Buffer.from(bytes).toString("hex"),
        ]),
      ),
    );
    const directories =
      name === "parent-replacement"
        ? [
            "captured",
            "captured/branch",
            "captured/detached",
            "outside-dir",
            "work",
          ]
        : [
            ...before.directories,
            ...(name === "observed-directories" ? ["work/created"] : []),
            ...(name === "read-lineage-depth10-substitution"
              ? [
                  "work/replacement-d-05",
                  "work/replacement-d-05/d-06",
                  "work/replacement-d-05/d-06/d-07",
                  "work/replacement-d-05/d-06/d-07/d-08",
                  "work/replacement-d-05/d-06/d-07/d-08/d-09",
                  "work/replacement-d-05/d-06/d-07/d-08/d-09/d-10",
                ]
              : []),
          ];
    expect(after.directories).toEqual(directories.sort());
    for (const [path, identity] of Object.entries(before.identities)) {
      const finalPath =
        name === "parent-replacement" && path.startsWith("work")
          ? path.replace(
              /^work(?:\/branch)?/,
              path.startsWith("work/branch") ? "captured/detached" : "captured",
            )
          : name === "collisions-move" && path === "work/from/source.bin"
            ? "work/to/moved.bin"
            : path;
      expect(after.identities[finalPath], `retained identity: ${path}`).toEqual(
        identity,
      );
    }
    if (name === "read-lineage-depth10-substitution") {
      expect(after.identities["work/replacement-d-05"]).not.toEqual(
        before.identities["work/d-01/d-02/d-03/d-04/d-05"],
      );
      expect(
        after.identities[
          "work/replacement-d-05/d-06/d-07/d-08/d-09/d-10/retained.bin"
        ],
      ).not.toEqual(
        before.identities[
          "work/d-01/d-02/d-03/d-04/d-05/d-06/d-07/d-08/d-09/d-10/retained.bin"
        ],
      );
    }
    passed = true;
  } catch (error) {
    problem = error;
    throw error;
  } finally {
    try {
      if (child && exit && !closed) {
        if (child.exitCode === null && child.signalCode === null)
          child.kill("SIGKILL");
        await bounded(
          exit,
          500,
          () => `[CLEANUP: own child did not close] ${diagnostic()}`,
        );
      }
    } catch (error) {
      passed = false;
      const failure = new Error(
        `Owned-child cleanup failed; original=${String(problem)}; ${diagnostic()}`,
      );
      Object.defineProperty(failure, "cause", {
        value: error,
        configurable: true,
        writable: true,
      });
      throw failure;
    } finally {
      if (passed) await fs.rm(directory, { recursive: true, force: true });
      else {
        await fs.writeFile(join(directory, "stdout.log"), stdout);
        await fs.writeFile(join(directory, "stderr.log"), stderr);
        await fs.writeFile(
          join(directory, "failure.txt"),
          String(problem ?? "owned-child cleanup failure"),
        );
        console.error(`Native operation evidence retained: ${directory}`);
      }
    }
  }
}

describe("actual native safe-operation contracts in isolated processes", () => {
  it.each(cases)("%s", async (name) => {
    await runCase(name);
  });
});
