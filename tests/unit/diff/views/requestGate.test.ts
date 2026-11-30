import { expect, it } from "vitest";
import { createFileRequestGate } from "../../../../src/webview-svelte/diff/requestGate";
import type {
  FileRequest,
  LoadState,
} from "../../../../src/webview-svelte/diff/types";
import type { DiffFileModel } from "../../../../src/shared/diff";
import type { FileId, SnapshotId } from "../../../../src/shared/git";
import { model } from "../../../fixtures/diff/views/models";
const request: FileRequest = {
  snapshotId: "views-snapshot" as SnapshotId,
  fileId: "views-file" as FileId,
};
function failure(retryable: boolean): LoadState<DiffFileModel> {
  return {
    status: "error",
    error: { code: "ioFailure", messageKey: "diff.loadError", retryable },
  };
}
it("shares a single pending claim across repeated tree reveals and card observer delivery", () => {
  const gate = createFileRequestGate();
  expect(gate.claim("repo/snapshot", request, undefined)).toBe(true);
  expect(gate.claim("repo/snapshot", request, undefined)).toBe(false);
  expect(gate.claim("repo/snapshot", request, { status: "notLoaded" })).toBe(
    false,
  );
});
it("allows one retry per distinct retryable error object", () => {
  const gate = createFileRequestGate();
  const first = failure(true);
  const second = failure(true);
  expect(gate.claim("doc", request, first)).toBe(true);
  expect(gate.claim("doc", request, first)).toBe(false);
  expect(gate.claim("doc", request, second)).toBe(true);
  expect(gate.claim("doc", request, second)).toBe(false);
});
it("suppresses loading ready and nonretryable error states", () => {
  const gate = createFileRequestGate();
  expect(gate.claim("doc", request, { status: "loading" })).toBe(false);
  expect(gate.claim("doc", request, { status: "ready", value: model })).toBe(
    false,
  );
  expect(gate.claim("doc", request, failure(false))).toBe(false);
});
it("isolates files and resets pending claims on document identity change", () => {
  const gate = createFileRequestGate();
  const other = { ...request, fileId: "second-file" as FileId };
  expect(gate.claim("repo1/snapshot", request, undefined)).toBe(true);
  expect(gate.claim("repo1/snapshot", other, undefined)).toBe(true);
  expect(gate.claim("repo1/snapshot", other, undefined)).toBe(false);
  expect(gate.claim("repo2/snapshot", request, undefined)).toBe(true);
  expect(gate.claim("repo2/snapshot", request, undefined)).toBe(false);
  expect(gate.claim("repo1/snapshot", request, undefined)).toBe(true);
});
