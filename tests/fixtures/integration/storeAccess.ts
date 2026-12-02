import * as fs from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { StoreFileSystem } from "../../../src/store/persistence";
import { openDirectoryHandle } from "../../../src/store/nativeCleanup";

export interface NativeEffect {
  readonly method: string;
  readonly path: string;
  readonly authorized: boolean;
  readonly target?: string;
  readonly flags?: string | number;
}

export interface NativeScript {
  before?: (effect: NativeEffect) => void | Promise<void>;
  after?: (effect: NativeEffect, result: unknown) => void | Promise<void>;
  maxWrite?: number;
  directoryReadFile?: string;
}

/** Keeps native effects and receiver binding; only the selected I/O boundary is deferred or failed. */
export function nativeBoundary(
  root: string,
  allowed: () => boolean,
  nativeHandles = false,
) {
  const effects: NativeEffect[] = [];
  const rawHandles: fs.FileHandle[] = [];
  const script: NativeScript = {};
  const run = async <T>(
    effect: Omit<NativeEffect, "authorized">,
    action: () => Promise<T>,
  ): Promise<T> => {
    const invocation = { ...effect, authorized: allowed() };
    effects.push(invocation);
    await script.before?.(invocation);
    const result = await action();
    await script.after?.(invocation, result);
    return result;
  };
  const filesystem: StoreFileSystem = {
    mkdir: new Proxy(fs.mkdir, {
      apply(target, receiver, args: Parameters<typeof fs.mkdir>) {
        return run(
          { method: "mkdir", path: String(args[0]) },
          () =>
            Reflect.apply(target, receiver, args) as ReturnType<
              typeof fs.mkdir
            >,
        );
      },
    }),
    lstat: new Proxy(fs.lstat, {
      apply(target, receiver, args: Parameters<typeof fs.lstat>) {
        return run(
          { method: "lstat", path: String(args[0]) },
          () =>
            Reflect.apply(target, receiver, args) as ReturnType<
              typeof fs.lstat
            >,
        );
      },
    }),
    rename: (source, target) =>
      run(
        { method: "rename", path: String(source), target: String(target) },
        () => fs.rename(source, target),
      ),
    unlink: (path) =>
      run({ method: "unlink", path: String(path) }, () => fs.unlink(path)),
    open: new Proxy(fs.open, {
      async apply(target, receiver, args: Parameters<typeof fs.open>) {
        const path = String(args[0]);
        const flags = args[1];
        const handle = await run({ method: "open", path, flags }, async () => {
          const directory =
            path === join(root, ".selfreview") ||
            path === join(root, ".selfreview", "recovery");
          const parameters = [...args];
          if (directory && flags === "r" && script.directoryReadFile)
            parameters[0] = script.directoryReadFile;
          const opened = (await Reflect.apply(
            target,
            receiver,
            parameters,
          )) as fs.FileHandle;
          rawHandles.push(opened);
          return opened;
        });
        if (nativeHandles) return handle;
        return new Proxy(handle, {
          get(object, property) {
            const member: unknown = Reflect.get(object, property, object);
            if (typeof member !== "function") return member;
            return (...parameters: unknown[]) => {
              if (
                property === "write" &&
                script.maxWrite !== undefined &&
                typeof parameters[2] === "number"
              )
                parameters[2] = Math.min(parameters[2], script.maxWrite);
              return run({ method: String(property), path }, async () =>
                Reflect.apply(
                  member as (...values: unknown[]) => unknown,
                  object,
                  parameters,
                ),
              );
            };
          },
        });
      },
    }),
    openDirectoryHandle: async (path, identity) => {
      const directory = await openDirectoryHandle(path, identity);
      if (!directory) return null;
      return {
        unlink: async (name, fileIdentity) =>
          run(
            { method: "unlink", path: join(dirname(path), basename(name)) },
            () => directory.unlink(name, fileIdentity),
          ),
        close: directory.close,
      };
    },
  };
  return {
    filesystem,
    effects,
    rawHandles,
    script,
    closeAll: async () => {
      await Promise.allSettled(rawHandles.map((handle) => handle.close()));
    },
  };
}

export function gate() {
  let signal!: () => void;
  let release!: () => void;
  const entered = new Promise<void>((resolve) => {
    signal = resolve;
  });
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    entered,
    release,
    hold: async () => {
      signal();
      await released;
    },
  };
}

export const nativeIoError = () =>
  Object.assign(new Error("Scripted native I/O failure"), { code: "EIO" });
