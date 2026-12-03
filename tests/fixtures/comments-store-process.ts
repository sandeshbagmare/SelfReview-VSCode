import * as fs from "node:fs/promises";
import { ReviewStoreImpl } from "../../src/store/ReviewStoreImpl";
import type { StoreFileSystem } from "../../src/store/persistence";

interface Configuration {
  readonly root: string;
  readonly stage:
    | "none"
    | "beforeLock"
    | "beforeActive"
    | "afterActive"
    | "beforeRecovery";
  readonly operationId: string;
  readonly body: string;
}
const configuration = JSON.parse(process.argv[2] ?? "null") as Configuration;
const sessionId = "10000000-0000-4000-8000-000000000001";
let armed = false;
let paused = false;
let resume: (() => void) | undefined;
let sequence = 1000;
const send = (message: object) =>
  new Promise<void>((resolve, reject) => {
    if (!process.send) {
      reject(new Error("Child requires IPC"));
      return;
    }
    process.send(message, (error) => (error ? reject(error) : resolve()));
  });
const barrier = async (stage: Configuration["stage"]) => {
  if (!armed || paused || configuration.stage !== stage) return;
  paused = true;
  const resumed = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await send({ kind: "barrier", stage });
  await resumed;
};
const filesystem: StoreFileSystem = {
  mkdir: fs.mkdir,
  lstat: fs.lstat,
  unlink: fs.unlink,
  open: new Proxy(fs.open, {
    async apply(target, thisArg, args: Parameters<typeof fs.open>) {
      if (String(args[0]).endsWith("review.lock") && args[1] === "wx")
        await barrier("beforeLock");
      return Reflect.apply(target, thisArg, args) as ReturnType<typeof fs.open>;
    },
  }),
  rename: async (source, target) => {
    if (String(target).endsWith("review.json")) await barrier("beforeActive");
    if (String(target).includes("recovery")) await barrier("beforeRecovery");
    await fs.rename(source, target);
    if (String(target).endsWith("review.json")) await barrier("afterActive");
  },
};
const store = new ReviewStoreImpl({
  repositoryRoot: configuration.root,
  repositoryId: "repo",
  filesystem,
  clock: () => "2026-11-30T00:00:00.000Z",
  createId: () =>
    `50000000-0000-4000-8000-${(sequence++).toString(16).padStart(12, "0")}`,
});
process.on("message", (message: unknown) => {
  if (message === "resume") {
    resume?.();
    return;
  }
  if (message === "apply") {
    armed = true;
    void store
      .apply(
        {
          sessionId,
          operationId: configuration.operationId,
          expectedRevision: 0,
          operation: {
            type: "thread.add",
            anchor: { kind: "review" },
            severity: "minor",
            tags: [],
            body: configuration.body,
          },
        },
        {
          authors: new Map([
            [
              configuration.operationId,
              {
                id: "process:user",
                displayName: "Process reviewer",
                kind: "user",
              },
            ],
          ]),
        },
      )
      .then((result) => send({ kind: "result", result }))
      .catch((error: unknown) => send({ kind: "error", error: String(error) }));
  }
});
void store
  .load("repo")
  .then((result) => send({ kind: "ready", result }))
  .catch((error: unknown) => send({ kind: "error", error: String(error) }));
