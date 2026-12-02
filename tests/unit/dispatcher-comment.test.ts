import { expect, it, vi } from "vitest";
import { dispatchRequest } from "../../src/commands/dispatch";
import { ok } from "../../src/shared/result";
import type { ReviewOperationEnvelope } from "../../src/shared/review";

it("forwards a validated comment mutation to the host controller", async () => {
  const envelope: ReviewOperationEnvelope = {
    operationId: "operation-1",
    sessionId: "session-1",
    expectedRevision: 0,
    operation: {
      type: "thread.add",
      anchor: {
        kind: "range",
        path: "src/example.ts",
        side: "new",
        startLine: 1,
        endLine: 1,
        snapshotId: "snapshot-1",
        contextHash: "untrusted-client-value",
        mapping: "unmapped",
      },
      severity: "minor",
      tags: [],
      body: "Please keep this check.",
    },
  };
  const applyReview = vi.fn(async () => ok({ saved: true }));
  const context: Parameters<typeof dispatchRequest>[1] & {
    applyReview: typeof applyReview;
  } = {
    trusted: true,
    readOnly: false,
    bootstrap: async () => ok({}),
    applyReview,
  };

  const response = await dispatchRequest(
    {
      protocolVersion: 1,
      requestId: "request-1",
      type: "review.apply",
      payload: envelope,
    },
    context,
  );

  expect(applyReview).toHaveBeenCalledWith(envelope);
  expect(response?.result).toEqual({ ok: true, value: { saved: true } });
});
