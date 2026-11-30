import { afterEach, describe, expect, it } from "vitest";
import * as fs from "node:fs/promises";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ReviewOperationEnvelope } from "../../../src/shared/review";
import type { ReviewMutationContext } from "../../../src/store/ReviewStore";
import {
  addOperation,
  context,
  document,
  faultFilesystem,
  fixture,
  operationId,
  sessionId,
  value,
  type Fixture,
} from "../../fixtures/comments-store";

const fixtures: Fixture[] = [];
const setup = async (
  seed = document(),
  filesystem?: ReturnType<typeof faultFilesystem>,
) => {
  const f = await fixture(seed, filesystem);
  fixtures.push(f);
  return f;
};
afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((f) => f.cleanup()));
});

describe("real filesystem persistence and recovery boundaries", () => {
  it("gives queued retained uncertainty precedence over a previously captured invalid envelope", async () => {
    let armed = false;
    let failed = false;
    const filesystem = faultFilesystem((method, _path, target) => {
      if (
        armed &&
        !failed &&
        method === "rename" &&
        target?.includes(`${sessionId}.json`)
      ) {
        failed = true;
        return true;
      }
      return false;
    });
    const f = await setup(document(), filesystem);
    value(await f.store.load("repo"));
    armed = true;
    const first = f.apply(addOperation, 0, 1);
    const next = f.store.apply({} as ReviewOperationEnvelope, context([]));
    const uncertain = await first;
    expect(uncertain).toMatchObject({
      ok: false,
      error: { messageKey: "store.commitUncertain" },
    });
    await expect(next).resolves.toEqual(uncertain);
  });

  it.each([
    "missingAuthor",
    "invalidContext",
    "throwingContext",
    "invalidBatch",
    "invalidEnvelope",
  ] as const)(
    "retains dominant commit uncertainty for a further %s mutation",
    async (kind) => {
      let armed = false;
      let failed = false;
      const filesystem = faultFilesystem((method, _path, target) => {
        if (
          armed &&
          !failed &&
          method === "rename" &&
          target?.includes(`${sessionId}.json`)
        ) {
          failed = true;
          return true;
        }
        return false;
      });
      const f = await setup(document(), filesystem);
      value(await f.store.load("repo"));
      armed = true;
      const uncertain = await f.apply(addOperation, 0, 1);
      expect(uncertain).toMatchObject({
        ok: false,
        error: {
          messageKey: "store.commitUncertain",
          details: {
            outcome: "unknown",
            lastAcceptedRevision: 0,
            candidateRevision: 1,
          },
        },
      });
      const active = await f.bytes();
      const recovery = await fs.readFile(f.recovery());
      const nextContext: ReviewMutationContext =
        kind === "missingAuthor"
          ? context([])
          : kind === "invalidContext"
            ? (null as unknown as ReviewMutationContext)
            : kind === "throwingContext"
              ? ({
                  authors: {
                    get: () => {
                      throw new Error("Trusted context capture diagnostic");
                    },
                  },
                } as unknown as ReviewMutationContext)
              : context([operationId(2)]);
      const envelope = {
        sessionId,
        operationId: operationId(2),
        expectedRevision: 0,
        operation: addOperation,
      };
      const pending =
        kind === "invalidBatch"
          ? f.store.applyBatch(
              { sessionId, expectedRevision: 0, operations: [] },
              nextContext,
            )
          : f.store.apply(
              kind === "invalidEnvelope"
                ? ({} as ReviewOperationEnvelope)
                : envelope,
              nextContext,
            );
      await expect(pending).resolves.toEqual(uncertain);
      expect(await f.bytes()).toEqual(active);
      expect(await fs.readFile(f.recovery())).toEqual(recovery);
    },
  );

  it("recovers its own partially written initial lock token after EIO without manual lock deletion", async () => {
    let armed = false;
    let partial = false;
    let failed = false;
    const filesystem = {
      ...fs,
      open: new Proxy(fs.open, {
        async apply(target, thisArg, args: Parameters<typeof fs.open>) {
          const handle = (await Reflect.apply(
            target,
            thisArg,
            args,
          )) as fs.FileHandle;
          return new Proxy(handle, {
            get(object, property) {
              if (
                property === "write" &&
                String(args[0]).endsWith("review.lock")
              )
                return async (
                  buffer: Uint8Array,
                  offset: number,
                  length: number,
                  position: number | null,
                ) => {
                  if (armed && !failed) {
                    if (!partial) {
                      partial = true;
                      return object.write(buffer, offset, 1, position);
                    }
                    failed = true;
                    throw Object.assign(
                      new Error("Injected partial lock write failure"),
                      { code: "EIO" },
                    );
                  }
                  return object.write(buffer, offset, length, position);
                };
              const member: unknown = Reflect.get(object, property, object);
              return typeof member === "function"
                ? member.bind(object)
                : member;
            },
          });
        },
      }),
    };
    const f = await setup(document(), filesystem);
    value(await f.store.load("repo"));
    const before = await f.bytes();
    armed = true;
    expect(await f.apply(addOperation, 0, 1)).toMatchObject({
      ok: false,
      error: { code: "ioFailure" },
    });
    expect(partial && failed).toBe(true);
    expect(await f.bytes()).toEqual(before);
    expect(await fs.readFile(f.recovery())).toEqual(before);
    expect(value(await f.store.load("repo")).revision).toBe(0);
    expect(value(await f.apply(addOperation, 0, 1)).revision).toBe(1);
  });

  it("preserves an external recovery-file edit made during candidate staging before final preflight", async () => {
    let armed = false;
    let changed = false;
    let recoveryPath = "";
    const external = Buffer.from(
      JSON.stringify(document({ title: "External recovery bytes" })) + "\n \n",
    );
    const filesystem = faultFilesystem((method, path) => {
      if (
        armed &&
        !changed &&
        method === "open" &&
        path.startsWith(`${recoveryPath}.`) &&
        path.endsWith(".tmp")
      ) {
        changed = true;
        writeFileSync(recoveryPath, external);
      }
      return false;
    });
    const f = await setup(document(), filesystem);
    recoveryPath = f.recovery();
    value(await f.store.load("repo"));
    const before = await f.bytes();
    const events: unknown[] = [];
    f.store.subscribe((s) => events.push(s));
    armed = true;
    expect(await f.apply(addOperation, 0, 1)).toMatchObject({ ok: false });
    expect(changed).toBe(true);
    expect(await f.bytes()).toEqual(before);
    expect(await fs.readFile(recoveryPath)).toEqual(external);
    expect(value(await f.store.getSnapshot(sessionId)).revision).toBe(0);
    expect(events).toEqual([]);
  });

  it("does not overwrite third-party bytes while reconciling a retained candidate", async () => {
    let armed = false;
    let failed = false;
    const filesystem = faultFilesystem((method, _path, target) => {
      if (
        armed &&
        !failed &&
        method === "rename" &&
        target?.includes(`${sessionId}.json`)
      ) {
        failed = true;
        return true;
      }
      return false;
    });
    const f = await setup(document(), filesystem);
    value(await f.store.load("repo"));
    armed = true;
    expect(await f.apply(addOperation, 0, 1)).toMatchObject({
      ok: false,
      error: { messageKey: "store.commitUncertain" },
    });
    const thirdPartyBytes = Buffer.from(
      JSON.stringify(document({ title: "Third party exact bytes" })) + "\n  ",
    );
    await fs.writeFile(f.active, thirdPartyBytes);
    const priorRecovery = await fs.readFile(f.recovery());
    expect(await f.store.load("repo")).toMatchObject({
      ok: false,
      error: { messageKey: "store.commitUncertain" },
    });
    expect(await f.bytes()).toEqual(thirdPartyBytes);
    expect(await fs.readFile(f.recovery())).toEqual(priorRecovery);
  });

  it("reconciles a retained same-process candidate only after verified recovery and then replays the original receipt", async () => {
    let armed = false;
    let failed = false;
    const filesystem = faultFilesystem((method, _path, target) => {
      if (
        armed &&
        !failed &&
        method === "rename" &&
        target?.includes(`${sessionId}.json`)
      ) {
        failed = true;
        return true;
      }
      return false;
    });
    const f = await setup(document(), filesystem);
    value(await f.store.load("repo"));
    armed = true;
    expect(await f.apply(addOperation, 0, 1)).toMatchObject({
      ok: false,
      error: { messageKey: "store.commitUncertain" },
    });
    const reconciled = value(await f.store.load("repo"));
    expect(reconciled.revision).toBe(1);
    expect(reconciled.session.threads[0]?.comments[0]?.body).toBe("Root");
    expect(await fs.readFile(f.recovery())).toEqual(await f.bytes());
    const before = await f.bytes();
    const replay = value(await f.apply(addOperation, 0, 1));
    expect(replay.replayed).toBe(true);
    expect(replay.receipts[0]?.appliedAtRevision).toBe(1);
    expect(await f.bytes()).toEqual(before);
  });

  it.each(["read", "unlink"])(
    "never reports an untouched failure when post-commit lock %s fails",
    async (stage) => {
      let armed = false;
      let activeReplaced = false;
      let cleanupFailed = false;
      const filesystem = faultFilesystem((method, path, target) => {
        if (armed && method === "rename" && target?.endsWith("review.json"))
          activeReplaced = true;
        if (
          armed &&
          activeReplaced &&
          !cleanupFailed &&
          path.endsWith("review.lock") &&
          method === stage
        ) {
          cleanupFailed = true;
          return true;
        }
        return false;
      });
      const f = await setup(document(), filesystem);
      value(await f.store.load("repo"));
      const events: unknown[] = [];
      f.store.subscribe((s) => events.push(s));
      armed = true;
      const result = await f.apply(addOperation, 0, 1);
      expect(cleanupFailed).toBe(true);
      expect((await f.disk()).revision).toBe(1);
      expect(await fs.readFile(f.recovery())).toEqual(await f.bytes());
      if (result.ok) {
        expect(result.value.revision).toBe(1);
        expect(value(await f.store.getSnapshot(sessionId)).revision).toBe(1);
        expect(events).toHaveLength(1);
      } else {
        expect(result.error).toMatchObject({
          code: "ioFailure",
          messageKey: "store.commitUncertain",
          details: { lastAcceptedRevision: 0, candidateRevision: 1 },
        });
        expect(result.error.details).not.toHaveProperty("currentRevision");
        expect(await f.store.getSnapshot(sessionId)).toMatchObject({
          ok: false,
          error: { messageKey: "store.commitUncertain" },
        });
        expect(events).toEqual([]);
      }
    },
  );

  it.each([
    ["corrupt JSON", "{not json", "corruptStore"],
    [
      "future schema",
      '{"schemaVersion":3,"privateFutureData":"preserve"}',
      "unsupportedSchema",
    ],
  ])(
    "preserves exact %s bytes instead of falling back to recovery",
    async (_label, bytes, code) => {
      const f = await setup();
      await fs.writeFile(f.active, bytes!);
      const recovery = await fs.readFile(f.recovery());
      const result = await f.store.load("repo");
      expect(result).toMatchObject({ ok: false, error: { code } });
      expect(await f.bytes()).toEqual(Buffer.from(bytes!));
      expect(await fs.readFile(f.recovery())).toEqual(recovery);
      expect(await f.store.getSnapshot(sessionId)).toMatchObject({ ok: false });
    },
  );

  it("preserves nonempty proposals and rejects generic mutation before bridge ingestion exists", async () => {
    const f = await setup(
      document({
        submissions: [
          {
            operationId: operationId(1),
            sessionId,
            baseRevision: 0,
            clientId: "tool",
            operation: {
              type: "thread.setStatus",
              threadId: "missing",
              status: "resolved",
            },
          },
        ],
      }),
    );
    const before = await f.bytes();
    expect(await f.store.load("repo")).toMatchObject({
      ok: false,
      error: { code: "notAllowed" },
    });
    expect(await f.apply(addOperation, 0, 2)).toMatchObject({ ok: false });
    expect(await f.bytes()).toEqual(before);
  });

  it.each(["write", "sync", "close"])(
    "a candidate %s failure preserves old accepted memory, active/recovery bytes and events",
    async (stage) => {
      let armed = false;
      let injected = false;
      const candidates = new Set<string>();
      const filesystem = faultFilesystem((method, path, flags) => {
        if (
          method === "open" &&
          flags === "wx" &&
          !path.endsWith("review.lock")
        )
          candidates.add(path);
        if (!armed || injected || method !== stage || !candidates.has(path))
          return false;
        injected = true;
        return true;
      });
      const f = await setup(document(), filesystem);
      const accepted = value(await f.store.load("repo"));
      const before = await f.bytes();
      const recovery = await fs.readFile(f.recovery());
      const sentinel = join(f.directory, "unrelated.tmp");
      await fs.writeFile(sentinel, "user bytes");
      const events: unknown[] = [];
      f.store.subscribe((s) => events.push(s));
      armed = true;
      const rejected = await f.apply(addOperation, 0, 1);
      expect(injected).toBe(true);
      expect(rejected).toMatchObject({
        ok: false,
        error: { code: "ioFailure", details: { currentRevision: 0 } },
      });
      expect(value(await f.store.getSnapshot(sessionId))).toEqual(accepted);
      expect(await f.bytes()).toEqual(before);
      expect(await fs.readFile(f.recovery())).toEqual(recovery);
      expect(await fs.readFile(sentinel, "utf8")).toBe("user bytes");
      const activeTemps = (await fs.readdir(f.directory)).filter(
        (name) => name.endsWith(".tmp") && name !== "unrelated.tmp",
      );
      const recoveryTemps = (
        await fs.readdir(join(f.directory, "recovery"))
      ).filter((name) => name.endsWith(".tmp"));
      expect(activeTemps).toEqual([]);
      expect(recoveryTemps).toEqual([]);
      expect(events).toEqual([]);
      armed = false;
      expect(value(await f.apply(addOperation, 0, 1)).revision).toBe(1);
    },
  );

  it("recovery replacement failure after active rename blocks acknowledgement and does not guess after restart", async () => {
    let armed = false;
    let rejectedRecovery = false;
    const filesystem = faultFilesystem((method, _path, target) => {
      if (
        armed &&
        !rejectedRecovery &&
        method === "rename" &&
        target?.includes(`${sessionId}.json`)
      ) {
        rejectedRecovery = true;
        return true;
      }
      return false;
    });
    const f = await setup(document(), filesystem);
    value(await f.store.load("repo"));
    const previousRecovery = await fs.readFile(f.recovery());
    const events: unknown[] = [];
    f.store.subscribe((s) => events.push(s));
    armed = true;
    const result = await f.apply(addOperation, 0, 1);
    expect(rejectedRecovery).toBe(true);
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "ioFailure",
        messageKey: "store.commitUncertain",
        retryable: false,
        details: {
          outcome: "unknown",
          sessionId,
          lastAcceptedRevision: 0,
          candidateRevision: 1,
        },
      },
    });
    if (!result.ok)
      expect(result.error.details).not.toHaveProperty("currentRevision");
    const candidateBytes = await f.bytes();
    expect(candidateBytes).not.toEqual(previousRecovery);
    expect(await fs.readFile(f.recovery())).toEqual(previousRecovery);
    expect(await f.store.getSnapshot(sessionId)).toMatchObject({
      ok: false,
      error: { messageKey: "store.commitUncertain" },
    });
    expect(await f.apply(addOperation, 0, 2)).toMatchObject({
      ok: false,
      error: { messageKey: "store.commitUncertain" },
    });
    expect(events).toEqual([]);
    const restarted = f.createStore();
    expect(await restarted.load("repo")).toMatchObject({ ok: false });
    expect(await f.bytes()).toEqual(candidateBytes);
    expect(await fs.readFile(f.recovery())).toEqual(previousRecovery);
  });

  it("does not remove an existing cooperative lock or overwrite its data", async () => {
    const f = await setup();
    value(await f.store.load("repo"));
    const lock = join(f.directory, "review.lock");
    await fs.writeFile(lock, "another-live-owner");
    const before = await f.bytes();
    expect(await f.apply(addOperation, 0, 1)).toMatchObject({ ok: false });
    expect(await fs.readFile(lock, "utf8")).toBe("another-live-owner");
    expect(await f.bytes()).toEqual(before);
    expect(value(await f.store.getSnapshot(sessionId)).revision).toBe(0);
  });

  it("does not acknowledge when reopened candidate verification fails after replacements", async () => {
    let armed = false;
    let activeReplaced = false;
    let verificationFailed = false;
    const filesystem = faultFilesystem((method, path, target) => {
      if (armed && method === "rename" && target?.endsWith("review.json"))
        activeReplaced = true;
      if (
        armed &&
        activeReplaced &&
        !verificationFailed &&
        path.endsWith("review.json") &&
        (method === "read" || method === "readFile")
      ) {
        verificationFailed = true;
        return true;
      }
      return false;
    });
    const f = await setup(document(), filesystem);
    value(await f.store.load("repo"));
    const events: unknown[] = [];
    f.store.subscribe((s) => events.push(s));
    armed = true;
    const result = await f.apply(addOperation, 0, 1);
    expect(verificationFailed).toBe(true);
    expect(result).toMatchObject({
      ok: false,
      error: {
        messageKey: "store.commitUncertain",
        details: { lastAcceptedRevision: 0, candidateRevision: 1 },
      },
    });
    expect(await f.store.getSnapshot(sessionId)).toMatchObject({
      ok: false,
      error: { messageKey: "store.commitUncertain" },
    });
    expect(events).toEqual([]);
    expect((await f.disk()).revision).toBe(1);
  });

  it("rejects a competing loaded store until explicit reload and rebase", async () => {
    const f = await setup();
    const other = f.createStore();
    value(await f.store.load("repo"));
    value(await other.load("repo"));
    value(await f.apply(addOperation, 0, 1));
    const before = await f.bytes();
    const result = await other.apply(
      {
        sessionId,
        operationId: operationId(2),
        expectedRevision: 0,
        operation: addOperation,
      },
      context([operationId(2)]),
    );
    expect(result).toMatchObject({
      ok: false,
      error: { code: "revisionConflict" },
    });
    expect(await f.bytes()).toEqual(before);
    value(await other.load("repo"));
    const rebased = value(
      await other.apply(
        {
          sessionId,
          operationId: operationId(2),
          expectedRevision: 1,
          operation: addOperation,
        },
        context([operationId(2)]),
      ),
    );
    expect(rebased.revision).toBe(2);
    expect(rebased.session.threads).toHaveLength(2);
  });

  it("detects external exact-byte edits immediately before saving and retains accepted state", async () => {
    const f = await setup();
    const accepted = value(await f.store.load("repo"));
    const edited = Buffer.from((await f.bytes()).toString("utf8") + " \n");
    await fs.writeFile(f.active, edited);
    const events: unknown[] = [];
    f.store.subscribe((s) => events.push(s));
    expect(await f.apply(addOperation, 0, 1)).toMatchObject({ ok: false });
    expect(await f.bytes()).toEqual(edited);
    expect(value(await f.store.getSnapshot(sessionId))).toEqual(accepted);
    expect(events).toEqual([]);
  });

  it("fails closed for a mismatched active/recovery pair without overwriting either", async () => {
    const f = await setup();
    const recovery = await fs.readFile(f.recovery());
    await fs.writeFile(
      f.active,
      JSON.stringify(document({ title: "External revision" })),
    );
    const active = await f.bytes();
    expect(await f.store.load("repo")).toMatchObject({ ok: false });
    expect(await f.bytes()).toEqual(active);
    expect(await fs.readFile(f.recovery())).toEqual(recovery);
  });
});
