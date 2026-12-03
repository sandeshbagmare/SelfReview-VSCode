import { getNativeStoreBinding } from "./nativeSafeWrites";
import {
  StorePersistenceError,
  type StoreDirectoryHandle,
  type StoreIdentity,
} from "./persistence";

function nativeModule(): ReturnType<typeof getNativeStoreBinding> {
  try {
    return getNativeStoreBinding();
  } catch {
    throw new StorePersistenceError({
      code: "ioFailure",
      messageKey: "store.nativeCleanupUnavailable",
      retryable: true,
    });
  }
}

/** Opens the native retained directory capability used for safe cleanup. */
export async function openDirectoryHandle(
  path: string,
  identity: StoreIdentity,
): Promise<StoreDirectoryHandle | null> {
  const handle = nativeModule().openDirectory(path, identity.dev, identity.ino);
  if (!handle) return null;
  return {
    unlink: async (name, fileIdentity) =>
      handle.unlink(name, fileIdentity.dev, fileIdentity.ino),
    close: async () => {
      handle.close();
    },
  };
}
