import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RepositoryId } from "../../src/shared/git";
import type { Result } from "../../src/shared/result";
import type {
  ReviewAuthor,
  ReviewDocument,
  ReviewOperation,
} from "../../src/shared/review";
import { ReviewStoreImpl } from "../../src/store/ReviewStoreImpl";
import type { StoreFileSystem } from "../../src/store/persistence";

export const sessionId = "10000000-0000-4000-8000-000000000001";
export const secondSessionId = "10000000-0000-4000-8000-000000000002";
export const initialTime = "2026-11-30T00:00:00.000Z";
export const laterTime = "2026-11-30T00:01:00.000Z";
export const author: ReviewAuthor = {
  id: "local:one",
  displayName: "Reviewer",
  kind: "user",
};
export const agent: ReviewAuthor = {
  id: "agent:tool",
  displayName: "Tool",
  kind: "agent",
};
export const operationId = (n: number): string =>
  `20000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
export const addOperation: ReviewOperation = {
  type: "thread.add",
  anchor: { kind: "review" },
  severity: "minor",
  tags: [],
  body: "Root",
};
export const document = (
  overrides: Partial<ReviewDocument> = {},
): ReviewDocument => ({
  schemaVersion: 2,
  id: sessionId,
  revision: 0,
  repositoryId: "repo",
  title: "Review",
  scope: { kind: "working" },
  description: {
    repositoryId: "repo" as RepositoryId,
    localMarkdown: "",
    syncState: "unpaired",
  },
  threads: [],
  activity: [],
  createdAt: initialTime,
  updatedAt: initialTime,
  submissions: [],
  ...overrides,
});
export function value<T>(result: Result<T>): T {
  if (!result.ok)
    throw new Error(
      `Expected success, received ${JSON.stringify(result.error)}`,
    );
  return result.value;
}
export function context(
  ids: readonly string[],
  resolvedAuthor: ReviewAuthor = author,
) {
  return { authors: new Map(ids.map((id) => [id, resolvedAuthor])) };
}
export async function fixture(
  seed: ReviewDocument | null = document(),
  filesystem?: StoreFileSystem,
) {
  const root = await fs.mkdtemp(join(tmpdir(), "selfreview-comments-"));
  const directory = join(root, ".selfreview");
  const active = join(directory, "review.json");
  const legacy = join(directory, "comments.json");
  const recovery = (id = sessionId) =>
    join(directory, "recovery", `${id}.json`);
  if (seed) {
    await fs.mkdir(join(directory, "recovery"), { recursive: true });
    const bytes = JSON.stringify(seed, null, 2) + "\n";
    await fs.writeFile(active, bytes);
    await fs.writeFile(recovery(seed.id), bytes);
  }
  let sequence = 100;
  let now = initialTime;
  const createStore = (injected = filesystem) =>
    new ReviewStoreImpl({
      repositoryRoot: root,
      repositoryId: "repo",
      clock: () => now,
      createId: () =>
        `30000000-0000-4000-8000-${(sequence++).toString(16).padStart(12, "0")}`,
      ...(injected ? { filesystem: injected } : {}),
    });
  const store = createStore();
  return {
    root,
    directory,
    active,
    legacy,
    recovery,
    store,
    createStore,
    setTime: (time: string) => {
      now = time;
    },
    cleanup: () => fs.rm(root, { recursive: true, force: true }),
    bytes: () => fs.readFile(active),
    disk: async () =>
      JSON.parse(await fs.readFile(active, "utf8")) as ReviewDocument,
    apply: (
      operation: ReviewOperation,
      revision: number,
      n: number,
      resolvedAuthor = author,
    ) =>
      store.apply(
        {
          sessionId,
          operationId: operationId(n),
          expectedRevision: revision,
          operation,
        },
        context([operationId(n)], resolvedAuthor),
      ),
  };
}
export type Fixture = Awaited<ReturnType<typeof fixture>>;

/** Preserve real filesystem effects; fail only the selected boundary operation. */
export function faultFilesystem(
  reject: (method: string, path: string, target?: string) => boolean,
): StoreFileSystem {
  return {
    mkdir: fs.mkdir,
    unlink: async (path) => {
      if (reject("unlink", String(path)))
        throw Object.assign(new Error("Injected unlink failure"), {
          code: "EIO",
        });
      await fs.unlink(path);
    },
    lstat: fs.lstat,
    rename: async (source, target) => {
      if (reject("rename", String(source), String(target)))
        throw Object.assign(new Error("Injected rename failure"), {
          code: "EIO",
        });
      await fs.rename(source, target);
    },
    open: new Proxy(fs.open, {
      async apply(target, thisArg, args: Parameters<typeof fs.open>) {
        const path = String(args[0]);
        if (reject("open", path, String(args[1])))
          throw Object.assign(new Error("Injected open failure"), {
            code: "EIO",
          });
        const handle = (await Reflect.apply(
          target,
          thisArg,
          args,
        )) as fs.FileHandle;
        return new Proxy(handle, {
          get(object, property) {
            const member: unknown = Reflect.get(object, property, object);
            if (typeof member !== "function") return member;
            return async (...parameters: unknown[]) => {
              const method =
                property === "writeFile" ? "write" : String(property);
              if (reject(method, path)) {
                if (method === "close") await object.close();
                throw Object.assign(new Error(`Injected ${method} failure`), {
                  code: "EIO",
                });
              }
              return Reflect.apply(
                member as (...values: unknown[]) => unknown,
                object,
                parameters,
              );
            };
          },
        });
      },
    }),
  };
}
