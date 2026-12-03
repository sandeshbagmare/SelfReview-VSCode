import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import type { Result } from "../../../src/shared/result";
import type {
  ReviewOperationResult,
  ReviewSnapshot,
} from "../../../src/store/ReviewStore";
import {
  addOperation,
  document,
  fixture,
  operationId,
  sessionId,
  value,
  type Fixture,
} from "../../fixtures/comments-store";

interface Message {
  readonly kind: string;
  readonly result: Result<ReviewOperationResult & ReviewSnapshot>;
  readonly error?: string;
}
const fixtures: Fixture[] = [];
const children: ChildProcess[] = [];
let directory = "";
let executable = "";
beforeAll(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), "selfreview-comment-child-"));
  executable = join(directory, "store-child.cjs");
  const entry = fileURLToPath(
    new URL("../../fixtures/comments-store-process.ts", import.meta.url),
  );
  // Exact local reads avoid native resolver ancestor enumeration on restricted Windows hosts.
  const bundled = await build({
    stdin: {
      contents: await fs.readFile(entry, "utf8"),
      loader: "ts",
      resolveDir: dirname(entry),
    },
    tsconfigRaw: {},
    write: false,
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    logLevel: "silent",
    plugins: [
      {
        name: "fixture-local-typescript",
        setup(builder) {
          builder.onResolve({ filter: /.*/ }, (args) =>
            args.path.startsWith("node:")
              ? { path: args.path, external: true }
              : {
                  path: resolve(args.resolveDir, `${args.path}.ts`),
                  namespace: "fixture",
                },
          );
          builder.onLoad(
            { filter: /.*/, namespace: "fixture" },
            async (args) => ({
              contents: await fs.readFile(args.path, "utf8"),
              loader: "ts",
              resolveDir: dirname(args.path),
            }),
          );
        },
      },
    ],
  });
  await fs.writeFile(executable, bundled.outputFiles[0]!.contents);
});
afterEach(async () => {
  await Promise.all(
    children.splice(0).map(async (child) => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const exited = once(child, "exit");
      child.kill("SIGKILL");
      await exited;
    }),
  );
  await Promise.all(fixtures.splice(0).map((f) => f.cleanup()));
});
afterAll(async () => {
  if (directory) await fs.rm(directory, { recursive: true, force: true });
});
const setup = async () => {
  const f = await fixture();
  fixtures.push(f);
  return f;
};

async function retainsExactBytes(root: string, expected: Buffer) {
  const pending = [root];
  let entriesRead = 0;
  while (pending.length) {
    const directory = pending.pop()!;
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      if (++entriesRead > 64)
        throw new Error("Unexpected file count in the isolated Store fixture");
      if (entry.isSymbolicLink()) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) pending.push(path);
      else if (entry.isFile() && (await fs.readFile(path)).equals(expected))
        return true;
    }
  }
  return false;
}

function start(
  f: Fixture,
  stage:
    "none" | "beforeLock" | "beforeActive" | "afterActive" | "beforeRecovery",
  n: number,
  body = "Child root",
) {
  const child = fork(
    executable,
    [
      JSON.stringify({
        root: f.root,
        stage,
        operationId: operationId(n),
        body,
      }),
    ],
    { execPath: process.execPath, stdio: ["ignore", "pipe", "pipe", "ipc"] },
  );
  children.push(child);
  const queued: Message[] = [];
  const waiting: {
    kind: string;
    resolve: (message: Message) => void;
    reject: (error: Error) => void;
  }[] = [];
  let stderr = "";
  child.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString("utf8");
  });
  child.on("message", (input: unknown) => {
    const message = input as Message;
    if (message.kind === "error") {
      for (const pending of waiting.splice(0))
        pending.reject(new Error(message.error));
      return;
    }
    const index = waiting.findIndex((pending) => pending.kind === message.kind);
    if (index < 0) queued.push(message);
    else waiting.splice(index, 1)[0]!.resolve(message);
  });
  child.on("error", (error) => {
    for (const pending of waiting.splice(0)) pending.reject(error);
  });
  child.on("exit", (code, signal) => {
    for (const pending of waiting.splice(0))
      pending.reject(new Error(`Child exit ${code}/${signal}: ${stderr}`));
  });
  return {
    child,
    next: (kind: string) => {
      const index = queued.findIndex((message) => message.kind === kind);
      if (index >= 0) return Promise.resolve(queued.splice(index, 1)[0]!);
      return new Promise<Message>((resolve, reject) =>
        waiting.push({ kind, resolve, reject }),
      );
    },
    send: (message: string) => child.send(message),
    terminate: async () => {
      const exited = once(child, "exit");
      child.kill("SIGKILL");
      await exited;
    },
  };
}

describe("real process interruption and writer boundaries", () => {
  it("preserves an external edit in the final save window and refuses to acknowledge the stale operation", async () => {
    const f = await setup();
    const previousRecovery = await fs.readFile(f.recovery());
    const worker = start(f, "beforeActive", 1);
    value((await worker.next("ready")).result);
    worker.send("apply");
    await worker.next("barrier");
    const external = Buffer.from(
      JSON.stringify(document({ title: "Late external editor" })) + "\n \n",
    );
    await fs.writeFile(f.active, external);
    worker.send("resume");
    const result = (await worker.next("result")).result;
    expect(await f.bytes()).toEqual(external);
    expect(result).toMatchObject({
      ok: false,
      error: { code: "revisionConflict" },
    });
    expect(await fs.readFile(f.recovery())).toEqual(previousRecovery);
  });

  it("preserves an external recovery edit in the final recovery window without acknowledging a partial commit", async () => {
    const f = await setup();
    const worker = start(f, "beforeRecovery", 1);
    value((await worker.next("ready")).result);
    worker.send("apply");
    await worker.next("barrier");
    const candidate = await f.bytes();
    expect((await f.disk()).revision).toBe(1);
    const external = Buffer.from(
      JSON.stringify(document({ title: "Late external recovery editor" })) +
        "\n \n",
    );
    await fs.writeFile(f.recovery(), external);
    worker.send("resume");
    const result = (await worker.next("result")).result;
    expect(await fs.readFile(f.recovery())).toEqual(external);
    expect(await f.bytes()).toEqual(candidate);
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "ioFailure",
        messageKey: "store.commitUncertain",
        retryable: false,
      },
    });
  });

  it("preserves an external writer's open active inode by refusing before mutation or retaining its pre-acknowledgement bytes", async () => {
    const f = await setup();
    const externalHandle = await fs.open(f.active, "r+");
    try {
      const before = await f.bytes();
      const previousRecovery = await fs.readFile(f.recovery());
      const external = Buffer.from(
        JSON.stringify(document({ title: "Late descriptor editor" })) + "\n \n",
      );
      const writeExternal = async () => {
        await externalHandle.truncate(0);
        await externalHandle.writeFile(external);
        await externalHandle.sync();
      };
      const worker = start(f, "beforeRecovery", 1);
      value((await worker.next("ready")).result);
      worker.send("apply");
      const resultPromise = worker.next("result");
      const first = await Promise.race([worker.next("barrier"), resultPromise]);
      if (first.kind === "result") {
        expect(first.result).toMatchObject({
          ok: false,
          error: { code: "ioFailure" },
        });
        expect(await f.bytes()).toEqual(before);
        expect(await fs.readFile(f.recovery())).toEqual(previousRecovery);
        await writeExternal();
        expect(await f.bytes()).toEqual(external);
        return;
      }
      expect(first.kind).toBe("barrier");
      const candidate = await f.bytes();
      expect((await f.disk()).revision).toBe(1);
      await writeExternal();
      worker.send("resume");
      const result = (await resultPromise).result;
      expect(await f.bytes()).toEqual(candidate);
      expect(await retainsExactBytes(f.directory, external)).toBe(true);
      expect(result).toMatchObject({
        ok: false,
        error: {
          code: "ioFailure",
          messageKey: "store.commitUncertain",
          retryable: false,
        },
      });
    } finally {
      await externalHandle.close();
    }
  });

  it("keeps old active/recovery bytes when the owner dies before its first active rename", async () => {
    const f = await setup();
    const before = await f.bytes();
    const worker = start(f, "beforeActive", 1);
    value((await worker.next("ready")).result);
    worker.send("apply");
    await worker.next("barrier");
    expect(await f.bytes()).toEqual(before);
    await worker.terminate();
    expect(await fs.readFile(f.recovery())).toEqual(before);
    const lock = join(f.directory, "review.lock");
    const abandonedLock = await fs.readFile(lock);
    expect(await f.createStore().load("repo")).toMatchObject({
      ok: false,
      error: { code: "revisionConflict" },
    });
    expect(await fs.readFile(lock)).toEqual(abandonedLock);
    // The fixture operator knows this child is terminated; production must never guess lock staleness.
    await fs.unlink(lock);
    const reopened = value(await f.createStore().load("repo"));
    expect(reopened.revision).toBe(0);
    expect(reopened.session.threads).toEqual([]);
    expect(await f.bytes()).toEqual(before);
  });

  it("preserves unequal valid active/recovery documents after death in the rename gap and requires recovery", async () => {
    const f = await setup();
    const old = await f.bytes();
    const worker = start(f, "afterActive", 1);
    value((await worker.next("ready")).result);
    worker.send("apply");
    await worker.next("barrier");
    await worker.terminate();
    const candidate = await f.bytes();
    expect((await f.disk()).revision).toBe(1);
    expect(candidate).not.toEqual(old);
    expect(await fs.readFile(f.recovery())).toEqual(old);
    await fs.unlink(join(f.directory, "review.lock"));
    const reopened = f.createStore();
    expect(await reopened.load("repo")).toMatchObject({
      ok: false,
      error: { code: "corruptStore" },
    });
    expect(await reopened.getSnapshot(sessionId)).toMatchObject({ ok: false });
    expect(await f.bytes()).toEqual(candidate);
    expect(await fs.readFile(f.recovery())).toEqual(old);
  });

  it("allows only one of two independently loaded processes to commit revision zero", async () => {
    const f = await setup();
    const first = start(f, "none", 1, "First process");
    value((await first.next("ready")).result);
    const second = start(f, "none", 2, "Second process");
    value((await second.next("ready")).result);
    first.send("apply");
    second.send("apply");
    const results = [
      (await first.next("result")).result,
      (await second.next("result")).result,
    ];
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({
      ok: false,
      error: { code: "revisionConflict" },
    });
    expect((await f.disk()).revision).toBe(1);
    expect((await f.disk()).threads).toHaveLength(1);
    const store = f.createStore();
    expect(value(await store.load("repo")).revision).toBe(1);
    const rebased = value(
      await store.apply(
        {
          sessionId,
          expectedRevision: 1,
          operationId: operationId(3),
          operation: addOperation,
        },
        {
          authors: new Map([
            [
              operationId(3),
              { id: "user", displayName: "Rebased reviewer", kind: "user" },
            ],
          ]),
        },
      ),
    );
    expect(rebased.revision).toBe(2);
    expect(rebased.session.threads).toHaveLength(2);
  });

  it("preserves a noncooperating editor's exact bytes when they change after capture but before the final save check", async () => {
    const f = await setup();
    const worker = start(f, "beforeLock", 1);
    value((await worker.next("ready")).result);
    worker.send("apply");
    await worker.next("barrier");
    const external = Buffer.from(
      JSON.stringify(document({ title: "External editor" })) + "\n \n",
    );
    await fs.writeFile(f.active, external);
    worker.send("resume");
    expect((await worker.next("result")).result).toMatchObject({
      ok: false,
      error: { code: "revisionConflict" },
    });
    expect(await f.bytes()).toEqual(external);
    expect(JSON.parse(await fs.readFile(f.recovery(), "utf8"))).toEqual(
      document(),
    );
  });
});
