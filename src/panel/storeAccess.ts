import {
  StorePersistenceError,
  type StoreFileSystem,
} from "../store/persistence";

/** Creates the private filesystem boundary for one host-selected worktree. */
export function createStoreAccess(
  repositoryRoot: string,
  filesystem: StoreFileSystem,
  allowed: () => boolean,
): StoreFileSystem {
  void repositoryRoot;
  void filesystem;
  void allowed;
  const unavailable = async (): Promise<never> => {
    throw new StorePersistenceError({
      code: "notAllowed",
      messageKey: "review.contextChanged",
      retryable: false,
    });
  };
  return {
    open: unavailable,
    mkdir: unavailable,
    rename: unavailable,
    unlink: unavailable,
    lstat: unavailable,
  };
}
