import { constants, type BigIntStats } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  StorePersistenceError,
  type StoreFileSystem,
} from "../store/persistence";
import { isUuid } from "../store/operations/canonical";

interface Identity {
  readonly dev: bigint;
  readonly ino: bigint;
}

interface ParentIdentity {
  readonly path: string;
  readonly identity: Identity;
}

const denied = (): never => {
  throw new StorePersistenceError({
    code: "notAllowed",
    messageKey: "review.contextChanged",
    retryable: false,
  });
};

function readOnly(flags: string | number): boolean {
  if (flags === "r") return true;
  if (flags === "wx") return false;
  if (typeof flags !== "number" || !Number.isSafeInteger(flags) || flags < 0)
    return denied();
  const access = constants.O_WRONLY | constants.O_RDWR;
  const creation = constants.O_CREAT | constants.O_EXCL;
  const mutations = creation | constants.O_TRUNC | constants.O_APPEND;
  const supported = access | mutations | (constants.O_NOFOLLOW ?? 0);
  if (flags > supported || (flags & ~supported) !== 0) return denied();
  if ((flags & (access | mutations)) === 0) return true;
  if (
    (flags & creation) === creation &&
    ((flags & access) === constants.O_WRONLY ||
      (flags & access) === constants.O_RDWR) &&
    (flags & (constants.O_TRUNC | constants.O_APPEND)) === 0
  )
    return false;
  return denied();
}

const matches = (info: BigIntStats, identity: Identity): boolean =>
  info.isFile() &&
  !info.isSymbolicLink() &&
  info.dev === identity.dev &&
  info.ino === identity.ino;
const sameIdentity = (left: Identity, right: Identity): boolean =>
  left.dev === right.dev && left.ino === right.ino;
const missing = (error: unknown): boolean =>
  error !== null &&
  typeof error === "object" &&
  "code" in error &&
  error.code === "ENOENT";

/** Creates the private filesystem boundary for one host-selected worktree. */
export function createStoreAccess(
  repositoryRoot: string,
  filesystem: StoreFileSystem,
  allowed: () => boolean,
): StoreFileSystem {
  const repository = resolve(repositoryRoot);
  const directory = resolve(repository, ".selfreview");
  const owned = new Map<string, Identity>();
  const ownedParents = new Map<string, readonly ParentIdentity[]>();
  const authorize = () => {
    if (!allowed()) denied();
  };
  const scoped = (value: unknown): string => {
    if (typeof value !== "string" || !isAbsolute(value) || value.includes("\0"))
      return denied();
    const path = resolve(value);
    const subpath = relative(directory, path);
    if (
      subpath === ".." ||
      subpath.startsWith(`..${sep}`) ||
      isAbsolute(subpath)
    )
      return denied();
    return path;
  };
  const cleanupPath = (path: string): boolean => {
    const parts = relative(directory, path).split(sep);
    if (parts.length === 1 && parts[0] === "review.lock") return true;
    const name = parts.pop()?.split(".");
    if (!name || name.length !== 4 || !isUuid(name[2])) return false;
    const active = parts.length === 0 && name[0] === "review";
    const session =
      parts.length === 1 &&
      (parts[0] === "sessions" || parts[0] === "recovery") &&
      isUuid(name[0]);
    return (
      (active || session) &&
      name[1] === "json" &&
      (name[3] === "tmp" ||
        (parts[0] === "recovery" && name[3] === "reconcile"))
    );
  };
  const parentPaths = (path: string): string[] => {
    const parent = dirname(path);
    const subpath = relative(repository, parent);
    if (
      subpath === ".." ||
      subpath.startsWith(`..${sep}`) ||
      isAbsolute(subpath)
    )
      return denied();
    const paths = [repository];
    if (subpath && subpath !== ".")
      for (const part of subpath.split(sep)) {
        if (!part || part === "." || part === "..") return denied();
        paths.push(join(paths[paths.length - 1]!, part));
      }
    return paths;
  };
  const checkParents = async (
    path: string,
    expected?: readonly ParentIdentity[],
  ): Promise<readonly ParentIdentity[]> => {
    const paths = parentPaths(path);
    if (expected && expected.length !== paths.length) return denied();
    const result: ParentIdentity[] = [];
    for (const [index, parent] of paths.entries()) {
      const info = (await filesystem.lstat(parent, {
        bigint: true,
      })) as BigIntStats;
      const identity = { dev: info.dev, ino: info.ino };
      if (
        !info.isDirectory() ||
        info.isSymbolicLink() ||
        (expected &&
          (expected[index]?.path !== parent ||
            !sameIdentity(expected[index]!.identity, identity)))
      )
        return denied();
      result.push({ path: parent, identity });
    }
    return result;
  };
  const checkExistingPath = async (path: string): Promise<void> => {
    // Path-based checks still race with replacement before native open/mkdir.
    for (const parent of parentPaths(path)) {
      let info: BigIntStats;
      try {
        info = (await filesystem.lstat(parent, {
          bigint: true,
        })) as BigIntStats;
      } catch (error) {
        if (missing(error)) return;
        throw error;
      }
      if (!info.isDirectory() || info.isSymbolicLink()) return denied();
    }
    try {
      const info = (await filesystem.lstat(path, {
        bigint: true,
      })) as BigIntStats;
      if (info.isSymbolicLink()) return denied();
    } catch (error) {
      if (!missing(error)) throw error;
    }
  };
  const ancestor = (path: string): boolean => {
    for (const candidate of owned.keys()) {
      let parent = dirname(candidate);
      while (true) {
        if (path === parent) return true;
        if (parent === dirname(directory)) break;
        parent = dirname(parent);
      }
    }
    return false;
  };
  const retire = (path: string, identity: Identity) => {
    if (owned.get(path) === identity) {
      owned.delete(path);
      ownedParents.delete(path);
    }
  };
  const verifyParents = async (
    path: string,
    identity: Identity,
    parents: readonly ParentIdentity[],
  ): Promise<void> => {
    try {
      await checkParents(path, parents);
    } catch (error) {
      retire(path, identity);
      throw error;
    }
    if (owned.get(path) !== identity || ownedParents.get(path) !== parents) {
      retire(path, identity);
      denied();
    }
  };
  const verify = async (path: string, identity: Identity): Promise<void> => {
    if (owned.get(path) !== identity) return denied();
    const parents = ownedParents.get(path);
    if (!parents) return denied();
    await verifyParents(path, identity, parents);
    let info: BigIntStats;
    try {
      info = await filesystem.lstat(path, { bigint: true });
    } catch (error) {
      if (missing(error)) retire(path, identity);
      throw error;
    }
    if (owned.get(path) !== identity || !matches(info, identity)) {
      retire(path, identity);
      denied();
    }
    await verifyParents(path, identity, parents);
  };
  const verifyDestinationParents = async (
    path: string,
    sourceParents: readonly ParentIdentity[],
    expected?: readonly ParentIdentity[],
  ): Promise<readonly ParentIdentity[]> => {
    const source = new Map(
      sourceParents.map((parent) => [parent.path, parent.identity] as const),
    );
    if (!source.has(repository) || !source.has(directory)) return denied();
    const parents = await checkParents(path, expected);
    for (const parent of parents) {
      const original = source.get(parent.path);
      if (original && !sameIdentity(original, parent.identity)) return denied();
    }
    return parents;
  };
  const guarded = (
    handle: FileHandle,
    path: string,
    identity?: Identity,
  ): FileHandle =>
    // The facade has no native descriptors, symbols or receiver-returning fallbacks.
    new Proxy({} as FileHandle, {
      get(_target, property) {
        const member: unknown = Reflect.get(handle, property, handle);
        if (typeof member !== "function") return undefined;
        return async (...parameters: unknown[]) => {
          if (property === "read" || property === "stat") {
            if (!allowed() && (!identity || owned.get(path) !== identity))
              return denied();
          } else if (property === "write" || property === "sync") authorize();
          else if (property !== "close") return denied();
          return Reflect.apply(
            member as (...values: unknown[]) => unknown,
            handle,
            parameters,
          );
        };
      },
    });

  return {
    open: async (value, flags: string | number = "r", mode) => {
      const path = scoped(value);
      const reading = readOnly(flags);
      let identity = reading ? owned.get(path) : undefined;
      if (reading && identity) await verify(path, identity);
      if (reading && !identity) authorize();
      if (!reading) authorize();
      await checkExistingPath(path);
      if (identity) await verify(path, identity);
      else authorize();
      let parents: readonly ParentIdentity[] | undefined;
      if (!reading && cleanupPath(path)) parents = await checkParents(path);
      if (!reading || !identity || owned.get(path) !== identity) authorize();
      const handle = await filesystem.open(path, flags, mode);
      try {
        if (!reading && cleanupPath(path)) {
          // An admitted exclusive open may settle after revocation; acquire its cleanup proof.
          const info = await handle.stat({ bigint: true });
          if (!info.isFile() || info.ino === 0n)
            throw new StorePersistenceError({
              code: "ioFailure",
              messageKey: "store.ioFailure",
              retryable: true,
            });
          identity = { dev: info.dev, ino: info.ino };
          if (!parents) return denied();
          await checkParents(path, parents);
          const pathInfo = (await filesystem.lstat(path, {
            bigint: true,
          })) as BigIntStats;
          if (!matches(pathInfo, identity)) return denied();
          await checkParents(path, parents);
          owned.set(path, identity);
          ownedParents.set(path, parents);
        } else if (identity) {
          if (owned.get(path) !== identity) return denied();
          const info = await handle.stat({ bigint: true });
          if (!matches(info, identity) || owned.get(path) !== identity) {
            retire(path, identity);
            return denied();
          }
          const parents = ownedParents.get(path);
          if (!parents) return denied();
          await verifyParents(path, identity, parents);
        }
        return guarded(handle, path, identity);
      } catch (error) {
        await handle.close();
        throw error;
      }
    },
    mkdir: new Proxy(filesystem.mkdir, {
      async apply(
        target,
        _receiver,
        parameters: Parameters<StoreFileSystem["mkdir"]>,
      ) {
        const path = scoped(parameters[0]);
        authorize();
        await checkExistingPath(path);
        authorize();
        return Reflect.apply(target, filesystem, [
          path,
          ...parameters.slice(1),
        ]) as ReturnType<StoreFileSystem["mkdir"]>;
      },
    }),
    rename: async (source, target) => {
      const path = scoped(source);
      const destination = scoped(target);
      authorize();
      const identity = owned.get(path);
      if (!identity) return denied();
      await verify(path, identity);
      const parents = ownedParents.get(path);
      if (!parents) return denied();
      const destinationParents = await verifyDestinationParents(
        destination,
        parents,
      );
      await verify(path, identity);
      await verifyDestinationParents(destination, parents, destinationParents);
      authorize();
      if (owned.get(path) !== identity) return denied();
      // Path operations remain racy after the final file/directory identity checks.
      retire(path, identity);
      owned.delete(destination);
      ownedParents.delete(destination);
      // A rejected rename can have taken effect; never restore source ownership.
      await filesystem.rename(path, destination);
    },
    unlink: async (value) => {
      const path = scoped(value);
      const identity = owned.get(path);
      if (!identity) {
        authorize();
        // Preserve native ENOENT for persistence's post-rename cleanup, never guess it.
        await filesystem.lstat(path);
        return denied();
      }
      await verify(path, identity);
      if (owned.get(path) !== identity) return denied();
      const parents = ownedParents.get(path);
      retire(path, identity);
      const parent = parents?.find(
        (candidate) => candidate.path === dirname(path),
      );
      const openDirectoryHandle = filesystem.openDirectoryHandle;
      if (!parent || !openDirectoryHandle) return denied();
      const directory = await openDirectoryHandle(parent.path, parent.identity);
      if (!directory) return denied();
      try {
        if (
          !(await directory.unlink(
            path.slice(parent.path.length + 1),
            identity,
          ))
        )
          return denied();
      } finally {
        await directory.close();
      }
    },
    lstat: new Proxy(filesystem.lstat, {
      async apply(
        target,
        _receiver,
        parameters: Parameters<StoreFileSystem["lstat"]>,
      ) {
        const path = scoped(parameters[0]);
        const identity = owned.get(path);
        const cleanupAncestor = !allowed() && !identity && ancestor(path);
        if (!allowed() && !identity && !cleanupAncestor) return denied();
        const exact =
          identity || cleanupAncestor
            ? ((await filesystem.lstat(path, { bigint: true })) as BigIntStats)
            : undefined;
        const info = (await Reflect.apply(target, filesystem, [
          path,
          ...parameters.slice(1),
        ])) as Awaited<ReturnType<StoreFileSystem["lstat"]>>;
        if (identity) {
          if (!exact || !matches(exact, identity)) {
            retire(path, identity);
            return denied();
          }
          const parents = ownedParents.get(path);
          if (!parents) return denied();
          await verifyParents(path, identity, parents);
        } else if (cleanupAncestor) {
          const parent = [...ownedParents.values()]
            .flat()
            .find((candidate) => candidate.path === path);
          if (
            !parent ||
            !exact?.isDirectory() ||
            exact.isSymbolicLink() ||
            !sameIdentity(parent.identity, {
              dev: exact.dev,
              ino: exact.ino,
            })
          )
            return denied();
        }
        if (
          !allowed() &&
          !identity &&
          (!info.isDirectory() || info.isSymbolicLink())
        )
          return denied();
        return info;
      },
    }),
  };
}
