import type { DiffFileModel } from "../../shared/diff";
import type { ReviewError } from "../../shared/result";
import type { FileRequest, LoadState } from "./types";

/** Coalesce UI request intent while the owner publishes file load state. */
export function createFileRequestGate(): {
  claim(
    documentIdentity: string,
    request: FileRequest,
    state: LoadState<DiffFileModel> | undefined,
  ): boolean;
} {
  let currentDocument: string | undefined;
  const pending = new Map<string, true | ReviewError>();
  return {
    claim(documentIdentity, request, state) {
      if (currentDocument !== documentIdentity) {
        currentDocument = documentIdentity;
        pending.clear();
      }
      const key = JSON.stringify([request.snapshotId, request.fileId]);
      if (state?.status === "ready") {
        pending.delete(key);
        return false;
      }
      if (state?.status === "loading") return false;
      if (state?.status === "error") {
        if (!state.error.retryable || pending.get(key) === state.error)
          return false;
        pending.set(key, state.error);
        return true;
      }
      if (pending.has(key)) return false;
      pending.set(key, true);
      return true;
    },
  };
}
