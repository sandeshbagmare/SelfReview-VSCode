import { afterEach, expect, it } from "vitest";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner, type GitRunner } from "../../../src/git/runner";
import { err } from "../../../src/shared/result";
import { createScopeFixture, value } from "../../fixtures/git-scopes";
import type { FileId, HunkId, SnapshotId } from "../../../src/shared/git";

const roots: string[] = [];
const exitedHelperRoots = new Set<string>();
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, {
      recursive: true,
      force: true,
      maxRetries: exitedHelperRoots.delete(root) ? 3 : 0,
      retryDelay: 50,
    });
});

it("denies registration by default before executing any Git process", async () => {
  let executions = 0;
  const runner: GitRunner = {
    run: async () => {
      executions++;
      throw new Error("untrusted Git execution");
    },
  };
  const service = new GitServiceImpl({ runner });
  expect(
    await service.discoverRepositories(["file:///untrusted"]),
  ).toMatchObject({ ok: false, error: { code: "notAllowed" } });
  expect(executions).toBe(0);
});

it("rechecks host trust before a registered repository can capture native content", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  let trusted = true;
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => trusted,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  trusted = false;
  expect(
    await service.getDiff(repository!.id, { kind: "working" }),
  ).toMatchObject({ ok: false, error: { code: "notAllowed" } });
});

it("preserves actionable Git unavailability instead of returning an empty discovered set", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const unavailable = err({
    code: "gitUnavailable",
    messageKey: "git.unavailable",
    retryable: true,
  });
  const runner: GitRunner = { run: async () => unavailable };
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner,
  });
  expect(await service.discoverRepositories([fixture.uri])).toEqual(
    unavailable,
  );
});

it("classifies an actually unavailable Git executable separately from a missing workspace", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const env = { ...fixture.env };
  for (const key of Object.keys(env))
    if (key.toUpperCase() === "PATH") delete env[key];
  env.PATH = fixture.root;
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env }),
  });
  const result = await service.discoverRepositories([fixture.uri]);
  expect(result).toMatchObject({
    ok: false,
    error: { code: "gitUnavailable" },
  });
  expect(JSON.stringify(result)).not.toContain(fixture.root);
});

it("classifies a nonexistent owned workspace as filesystem unavailability", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const result = await service.discoverRepositories([
    pathToFileURL(join(fixture.root, "missing-workspace")).href,
  ]);
  expect(result).toMatchObject({ ok: false });
  if (!result.ok)
    expect(["notFound", "ioFailure"]).toContain(result.error.code);
  expect(JSON.stringify(result)).not.toContain(fixture.root);
});

it("propagates pre-cancellation through real discovery and Git runner reads", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const controller = new AbortController();
  controller.abort();
  const runner = new ProcessGitRunner({ env: fixture.env });
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner,
  });
  expect(
    await runner.run({
      cwd: fixture.repo,
      command: "rev-parse",
      args: ["--git-dir"],
      signal: controller.signal,
    }),
  ).toMatchObject({ ok: false, error: { code: "cancelled" } });
  expect(
    await service.discoverRepositories([fixture.uri], {
      signal: controller.signal,
    }),
  ).toMatchObject({ ok: false, error: { code: "cancelled" } });
});

it("cancels an in-flight capture without discarding a previously retained snapshot", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("retained.txt", "keep\n");
  const real = new ProcessGitRunner({ env: fixture.env });
  let blockNext = false;
  let started!: () => void;
  const blocked = new Promise<void>((resolve) => {
    started = resolve;
  });
  const runner: GitRunner = {
    run: async (request) => {
      if (!blockNext) return real.run(request);
      started();
      return new Promise((resolve) => {
        const cancel = () =>
          resolve(
            err({
              code: "cancelled",
              messageKey: "git.cancelled",
              retryable: true,
            }),
          );
        if (request.signal?.aborted) cancel();
        else request.signal?.addEventListener("abort", cancel, { once: true });
      });
    },
  };
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner,
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const retained = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  blockNext = true;
  const controller = new AbortController();
  const pending = service.getDiff(
    repository!.id,
    { kind: "working" },
    { signal: controller.signal },
  );
  await blocked;
  controller.abort();
  expect(await pending).toMatchObject({
    ok: false,
    error: { code: "cancelled" },
  });
  expect(
    value(
      await service.getFileContent(
        retained.snapshotId,
        retained.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("keep\n");
});

it("bounds real Git output without returning successful truncated object data", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("large.txt", "x".repeat(4096));
  await fixture.commit();
  const oid = await fixture.git(["rev-parse", "HEAD:large.txt"]);
  const runner = new ProcessGitRunner({ env: fixture.env, maxOutputBytes: 64 });
  expect(
    await runner.run({
      cwd: fixture.repo,
      command: "cat-file",
      args: ["blob", oid],
    }),
  ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
});

it("keeps every deferred mutation explicitly unavailable without executing Git", async () => {
  let executions = 0;
  const runner: GitRunner = {
    run: async () => {
      executions++;
      throw new Error("unimplemented mutation executed Git");
    },
  };
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner,
  });
  const snapshotId = "snapshot" as SnapshotId;
  const fileId = "file" as FileId;
  const hunkId = "hunk" as HunkId;
  for (const result of [
    await service.stageFiles(snapshotId, [fileId]),
    await service.unstageFiles(snapshotId, [fileId]),
    await service.planPatch(
      snapshotId,
      { fileId, hunkId, firstChange: 0, lastChange: 0 },
      "stage",
    ),
    await service.applyPatch("plan"),
    await service.discardHunk(snapshotId, fileId, hunkId, {
      token: "receipt",
      repositoryId: "repository" as never,
      snapshotId,
      operation: "discardHunk",
      targetId: hunkId,
      expiresAt: "2099-01-01T00:00:00Z",
    }),
  ])
    expect(result).toMatchObject({ ok: false, error: { code: "notAllowed" } });
  expect(executions).toBe(0);
});

it("does not let ambient Git index redirection select a different repository's index", async () => {
  const first = await createScopeFixture();
  roots.push(first.root);
  await first.write("first.txt", "first\n");
  await first.commit();
  const second = await createScopeFixture();
  roots.push(second.root);
  await second.write("second.txt", "second\n");
  await second.commit();
  const runner = new ProcessGitRunner({
    env: {
      ...first.env,
      GIT_INDEX_FILE: `${second.repo}/.git/index`,
      GIT_DIR: `${second.repo}/.git`,
      GIT_WORK_TREE: second.repo,
    },
  });
  const result = value(
    await runner.run({
      cwd: first.repo,
      command: "ls-files",
      args: ["--stage", "-z"],
    }),
  );
  expect(Buffer.from(result.stdout).toString("utf8")).toContain(
    "first.txt\u0000",
  );
  expect(Buffer.from(result.stdout).toString("utf8")).not.toContain(
    "second.txt",
  );
});

it("enforces a finite total process deadline and returns a typed retryable failure", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const runner = new ProcessGitRunner({ env: fixture.env, timeoutMs: 1 });
  const result = await runner.run({
    cwd: fixture.repo,
    command: "rev-parse",
    args: ["--git-dir"],
  });
  expect(result).toMatchObject({
    ok: false,
    error: { code: "gitFailure", retryable: true },
  });
  if (!result.ok)
    expect(JSON.stringify(result.error)).not.toContain(fixture.root);
});

async function slowNativeFilter() {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const helper = join(fixture.root, "slow-clean.cjs");
  const marker = join(fixture.root, "started.txt");
  await writeFile(
    helper,
    `const fs = require('node:fs');\nprocess.stdout.on('error', () => {});\nprocess.stderr.on('error', () => {});\nprocess.on('exit', () => fs.writeFileSync(process.argv[2] + '.done', 'done'));\nfs.writeFileSync(process.argv[2] + '.pid', String(process.pid));\nfs.writeFileSync(process.argv[2], 'started');\nconst heartbeat = setInterval(() => process.stderr.write('heartbeat\\n'), 20);\nprocess.stdin.resume();\nsetTimeout(() => { clearInterval(heartbeat); process.stdout.write('filtered\\n'); }, 1200);\n`,
  );
  const quote = (path: string) => JSON.stringify(path.replaceAll("\\", "/"));
  await fixture.git([
    "config",
    "filter.slow.clean",
    `${quote(process.execPath)} ${quote(helper)} ${quote(marker)}`,
  ]);
  await fixture.git(["config", "filter.slow.required", "true"]);
  await fixture.write(".gitattributes", "slow.txt filter=slow\n");
  return { fixture, marker };
}

async function verifyOwnedHelperExit(marker: string, root: string) {
  const pid = Number(await readFile(marker + ".pid", "utf8"));
  expect(Number.isSafeInteger(pid) && pid > 0).toBe(true);
  await expect
    .poll(
      () => {
        try {
          // Signal zero only probes this fixture-owned PID; it never kills it.
          process.kill(pid, 0);
          return false;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ESRCH") return true;
          throw error;
        }
      },
      { timeout: 2500 },
    )
    .toBe(true);
  exitedHelperRoots.add(root);
}

it("cancels a real active native Git read after startup without publishing partial output", async () => {
  const { fixture, marker } = await slowNativeFilter();
  const runner = new ProcessGitRunner({ env: fixture.env });
  const controller = new AbortController();
  const pending = runner.run({
    cwd: fixture.repo,
    command: "hash-object",
    args: ["--path=slow.txt", "--stdin"],
    input: Buffer.from("raw\n"),
    signal: controller.signal,
  });
  await expect
    .poll(async () => readFile(marker, "utf8").catch(() => ""), {
      timeout: 2500,
    })
    .toBe("started");
  try {
    const start = performance.now();
    controller.abort();
    expect(await pending).toMatchObject({
      ok: false,
      error: { code: "cancelled" },
    });
    expect(performance.now() - start).toBeLessThan(1000);
  } finally {
    await expect
      .poll(async () => readFile(marker + ".done", "utf8").catch(() => ""), {
        timeout: 2500,
      })
      .toBe("done");
    await verifyOwnedHelperExit(marker, fixture.root);
  }
});

it("uses a total deadline even while a native helper produces continuing output", async () => {
  const { fixture, marker } = await slowNativeFilter();
  const runner = new ProcessGitRunner({ env: fixture.env, timeoutMs: 500 });
  const start = performance.now();
  const result = await runner.run({
    cwd: fixture.repo,
    command: "hash-object",
    args: ["--path=slow.txt", "--stdin"],
    input: Buffer.from("raw\n"),
  });
  try {
    expect(result).toMatchObject({
      ok: false,
      error: { code: "gitFailure", messageKey: "git.timeout" },
    });
    expect(performance.now() - start).toBeLessThan(1000);
  } finally {
    if (await readFile(marker, "utf8").catch(() => "")) {
      await expect
        .poll(async () => readFile(marker + ".done", "utf8").catch(() => ""), {
          timeout: 2500,
        })
        .toBe("done");
      await verifyOwnedHelperExit(marker, fixture.root);
    }
  }
});

it("settles every parallel read before returning a peer's discovery failure", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const real = new ProcessGitRunner({ env: fixture.env });
  const peers: Promise<unknown>[] = [];
  let pending = 0;
  const runner: GitRunner = {
    run: (request) => {
      if (
        request.command === "rev-parse" &&
        request.args?.includes("HEAD^{commit}")
      )
        return Promise.resolve(
          err({
            code: "gitFailure",
            messageKey: "git.injectedPeerFailure",
            retryable: true,
          }),
        );
      if (
        request.command !== "symbolic-ref" &&
        request.command !== "for-each-ref"
      )
        return real.run(request);
      pending++;
      const work = new Promise<void>((resolve) => setTimeout(resolve, 80))
        .then(() => real.run(request))
        .finally(() => {
          pending--;
        });
      peers.push(work);
      return work;
    },
  };
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner,
  });
  try {
    expect(await service.discoverRepositories([fixture.uri])).toMatchObject({
      ok: false,
      error: { code: "gitFailure" },
    });
    expect(pending).toBe(0);
  } finally {
    await Promise.allSettled(peers);
  }
});

it("returns a queued caller's cancellation before a prior capture is released", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("queued.txt", "before\n");
  await fixture.commit();
  await fixture.write("queued.txt", "after\n");
  const real = new ProcessGitRunner({ env: fixture.env });
  let entered = false;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const runner: GitRunner = {
    run: async (request) => {
      if (!entered && request.command === "write-tree") {
        entered = true;
        await gate;
      }
      return real.run(request);
    },
  };
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner,
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const first = service.getDiff(repository!.id, { kind: "working" });
  let second: ReturnType<GitServiceImpl["getDiff"]> | undefined;
  try {
    await expect.poll(() => entered, { timeout: 2500 }).toBe(true);
    const controller = new AbortController();
    second = service.getDiff(
      repository!.id,
      { kind: "working" },
      { signal: controller.signal },
    );
    const start = performance.now();
    controller.abort();
    const bounded = await Promise.race([
      second,
      new Promise<undefined>((resolve) => setTimeout(resolve, 500)),
    ]);
    expect(bounded).toMatchObject({ ok: false, error: { code: "cancelled" } });
    expect(performance.now() - start).toBeLessThan(500);
  } finally {
    release();
    await Promise.allSettled([first, ...(second ? [second] : [])]);
  }
}, 15_000);
