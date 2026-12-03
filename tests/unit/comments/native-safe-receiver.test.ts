import { describe, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

type ReceiverCase = "valid" | "plain" | "legacy" | "proxy";
interface ChildExit {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
}

const root = fileURLToPath(new URL("../../../", import.meta.url));
const executable = fileURLToPath(
  new URL("../../fixtures/native-safe-receiver.cjs", import.meta.url),
);
const contents = Buffer.from("Native receiver fixture\n");
const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const record = (input: unknown): input is Record<string, unknown> =>
  input !== null && typeof input === "object" && !Array.isArray(input);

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
      ...(await fs.readdir(headers))
        .filter((name) => name.endsWith(".h"))
        .map((name) => join(headers, name)),
    ];
    const [binaryStat, compiledStat, inputStats] = await Promise.all([
      fs.lstat(binary),
      fs.lstat(compiled),
      Promise.all(inputs.map((path) => fs.stat(path))),
    ]);
    if (
      ![binaryStat, compiledStat, ...inputStats].every((stat) =>
        stat.isFile(),
      ) ||
      compiledStat.mtimeMs <
        Math.max(...inputStats.map((stat) => stat.mtimeMs)) ||
      binaryStat.mtimeMs < compiledStat.mtimeMs
    )
      throw new Error(
        "Native build is stale or is not a regular-file artifact",
      );
    const [binaryBytes, compiledBytes, sourceBytes] = await Promise.all([
      fs.readFile(binary),
      fs.readFile(compiled),
      fs.readFile(source),
    ]);
    if (binaryBytes.length === 0 || !binaryBytes.equals(compiledBytes))
      throw new Error("Native prebuild does not match the local build output");
    return { binarySha: digest(binaryBytes), sourceSha: digest(sourceBytes) };
  } catch (error) {
    throw new Error(`[SETUP, not behavioral RED] ${String(error)}`);
  }
}

async function bounded<T>(
  pending: Promise<T>,
  milliseconds: number,
  diagnostic: () => string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      pending,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(diagnostic())), milliseconds);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function runReceiver(receiver: ReceiverCase) {
  const build = await actualBuild();
  const directory = await fs.mkdtemp(
    join(tmpdir(), "selfreview-native-receiver-"),
  );
  let child: ChildProcess | undefined;
  let exit: Promise<ChildExit> | undefined;
  let closed = false;
  try {
    const file = join(directory, "fixture.json");
    await fs.writeFile(file, contents, { flag: "wx" });
    const directoryStat = await fs.stat(directory, { bigint: true });
    const fileStat = await fs.stat(file, { bigint: true });
    const running = spawn(
      process.execPath,
      [executable, directory, receiver, build.binarySha, build.sourceSha],
      { cwd: directory, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    child = running;
    exit = new Promise<ChildExit>((resolve) => {
      running.once("close", (code, signal) => {
        closed = true;
        resolve({ code, signal });
      });
    });
    let stdout = "";
    let stderr = "";
    let overflow = false;
    let launchError: Error | undefined;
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
    const diagnostic = () =>
      `case=${receiver}; binary=${build.binarySha}; source=${build.sourceSha}; stdout=${stdout}; stderr=${stderr}`;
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
      marker = JSON.parse(lines[0] ?? "") as unknown;
    } catch {
      throw new Error(`[SETUP: no valid case marker] ${diagnostic()}`);
    }
    if (record(marker) && marker.kind === "setupFailure")
      throw new Error(`[SETUP, not behavioral RED] ${diagnostic()}`);
    expect(marker, `[SETUP: case marker] ${diagnostic()}`).toEqual({
      kind: "case",
      case: receiver,
      ...build,
    });
    console.info(
      JSON.stringify({
        kind: "nativeReceiverArtifact",
        case: receiver,
        phase: "case-marker-verified",
        ...build,
      }),
    );
    expect(overflow, diagnostic()).toBe(false);
    if (status.code !== 0 || status.signal !== null)
      throw new Error(
        `[BEHAVIORAL: child failed after case marker, exit=${status.code}/${status.signal}] ${diagnostic()}`,
      );
    expect(
      lines,
      `[PROTOCOL: exactly one result] ${diagnostic()}`,
    ).toHaveLength(2);
    let result: unknown;
    try {
      result = JSON.parse(lines[1]!) as unknown;
    } catch {
      throw new Error(`[PROTOCOL: invalid result JSON] ${diagnostic()}`);
    }
    if (!record(result))
      throw new Error(`[PROTOCOL: malformed result] ${diagnostic()}`);
    expect(result.kind, diagnostic()).toBe("result");
    expect(result.case, diagnostic()).toBe(receiver);
    expect(await fs.readdir(directory)).toEqual(["fixture.json"]);
    expect(await fs.readFile(file)).toEqual(contents);
    return {
      result,
      directoryIdentity: {
        dev: directoryStat.dev.toString(),
        ino: directoryStat.ino.toString(),
      },
      fileIdentity: {
        dev: fileStat.dev.toString(),
        ino: fileStat.ino.toString(),
      },
    };
  } finally {
    if (child && exit && !closed) {
      if (child.exitCode === null && child.signalCode === null)
        child.kill("SIGKILL");
      await bounded(
        exit,
        500,
        () => `[CLEANUP: own child did not close; retaining ${directory}]`,
      );
    }
    await fs.rm(directory, {
      recursive: true,
      force: true,
      maxRetries: 2,
      retryDelay: 25,
    });
  }
}

describe("actual native identity receiver boundary in isolated processes", () => {
  it("keeps exact valid and closed diagnostic identities and legacy cleanup open/close", async () => {
    const { result, directoryIdentity, fileIdentity } =
      await runReceiver("valid");
    expect(result).toEqual({
      kind: "result",
      case: "valid",
      outcome: "valid",
      directory: directoryIdentity,
      file: fileIdentity,
      readIdentity: fileIdentity,
      closedDirectory: directoryIdentity,
      closedFile: fileIdentity,
      bytes: contents.toString("hex"),
      cleanup: "opened-closed-reopened-closed",
    });
  });

  it.each(["plain", "legacy", "proxy"] as const)(
    "rejects a borrowed native identity getter on a %s receiver without unsafe reads",
    async (receiver) => {
      const { result } = await runReceiver(receiver);
      expect(result.outcome, `[BEHAVIORAL ${receiver}]`).toBe("threw");
      expect(Object.keys(result).sort()).toEqual([
        "case",
        "error",
        "kind",
        "outcome",
      ]);
      const error = result.error;
      if (!record(error)) throw new Error("Malformed native rejection result");
      expect(typeof error.name).toBe("string");
      expect(typeof error.typeError).toBe("boolean");
      const typeError =
        error.typeError === true &&
        (error.applied === undefined || error.applied === false) &&
        (error.mayHaveApplied === undefined || error.mayHaveApplied === false);
      const invalidReceiver =
        error.code === "EINVAL" &&
        typeof error.operation === "string" &&
        error.operation.length > 0 &&
        error.applied === false &&
        error.mayHaveApplied === false;
      expect(typeError || invalidReceiver, JSON.stringify(error)).toBe(true);
    },
  );
});
