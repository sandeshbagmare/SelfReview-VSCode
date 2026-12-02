import {
  bootstrap,
  document as diffDocument,
  patch,
  repositoryId,
  snapshot,
  summary,
} from "../fixtures/integration/bootstrap";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("workspace transport", () => {
  it("reports an unavailable host without hanging", async () => {
    vi.stubGlobal("window", new EventTarget());
    const { connectWorkspace } =
      await import("../../src/webview-svelte/transport");
    expect(await connectWorkspace()).toMatchObject({
      ok: false,
      error: { code: "ioFailure" },
    });
  });
  it("matches a bootstrap response and ignores unrelated messages", async () => {
    const window = new EventTarget();
    vi.stubGlobal("window", window);
    let request: Record<string, unknown> = {};
    vi.stubGlobal("acquireVsCodeApi", () => ({
      postMessage: (value: Record<string, unknown>) => {
        request = value;
      },
    }));
    const { connectWorkspace } =
      await import("../../src/webview-svelte/transport");
    const result = connectWorkspace();
    const send = (data: unknown) => {
      const event = new Event("message");
      Object.defineProperty(event, "data", { value: data });
      window.dispatchEvent(event);
    };
    send({
      protocolVersion: 2,
      type: "response",
      requestId: request.requestId,
      result: { ok: true, value: "bad" },
    });
    send({
      protocolVersion: 1,
      type: "response",
      requestId: request.requestId,
      result: { ok: true, value: bootstrap() },
    });
    expect(await result).toEqual({
      ok: true,
      value: bootstrap(),
    });
  });
  it("reports send failures and clears its deadline", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("acquireVsCodeApi", () => ({
      postMessage: () => {
        throw new Error("Host disconnected");
      },
    }));
    const { connectWorkspace } =
      await import("../../src/webview-svelte/transport");
    expect(await connectWorkspace()).toMatchObject({
      ok: false,
      error: { code: "ioFailure" },
    });
    expect(vi.getTimerCount()).toBe(0);
  });
  it("bounds a missing response to ten seconds", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("acquireVsCodeApi", () => ({ postMessage: () => {} }));
    const { connectWorkspace } =
      await import("../../src/webview-svelte/transport");
    const result = connectWorkspace();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toMatchObject({
      ok: false,
      error: { code: "ioFailure" },
    });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("restricted correlated transport", () => {
  function host() {
    const target = new EventTarget();
    const sent: Record<string, unknown>[] = [];
    const add = vi.spyOn(target, "addEventListener");
    const remove = vi.spyOn(target, "removeEventListener");
    return {
      target,
      sent,
      add,
      remove,
      options: {
        target,
        postMessage: (value: unknown) =>
          sent.push(value as Record<string, unknown>),
      },
      send(
        request: Record<string, unknown>,
        result: unknown,
        extra: Record<string, unknown> = {},
      ) {
        const event = new Event("message");
        Object.defineProperty(event, "data", {
          value: {
            protocolVersion: 1,
            type: "response",
            requestId: request.requestId,
            result,
            ...extra,
          },
        });
        target.dispatchEvent(event);
      },
    };
  }
  it("posts exact four-route payloads and correlates out-of-order results", async () => {
    vi.useFakeTimers();
    const h = host();
    const { createReviewTransport } =
      await import("../../src/webview-svelte/transport");
    const client = createReviewTransport(h.options);
    const abort = new AbortController();
    const pending = [
      client.connectWorkspace(abort.signal),
      client.getReview("session-saved", repositoryId, abort.signal),
      client.getDiff(repositoryId, { kind: "staged" }, abort.signal),
      client.getPatch(summary(), abort.signal),
    ];
    expect(h.sent.map((message) => [message.type, message.payload])).toEqual([
      ["bootstrap", {}],
      ["review.get", { sessionId: "session-saved" }],
      [
        "diff.get",
        { repositoryId: "repo-selected", scope: { kind: "staged" } },
      ],
      [
        "diff.patch",
        { snapshotId: "snapshot-selected", fileId: "file-selected" },
      ],
    ]);
    expect(new Set(h.sent.map((message) => message.requestId)).size).toBe(4);
    expect(JSON.stringify(h.sent)).not.toMatch(/signal|rootUri|gitDir|author/);
    h.send(h.sent[0]!, { ok: true, value: "wrong" }, { protocolVersion: 2 });
    h.send(
      h.sent[0]!,
      { ok: true, value: "wrong" },
      { requestId: "unrelated" },
    );
    h.send(h.sent[3]!, { ok: true, value: patch() });
    h.send(h.sent[1]!, { ok: true, value: snapshot() });
    h.send(h.sent[2]!, { ok: true, value: diffDocument({ kind: "staged" }) });
    h.send(h.sent[0]!, { ok: true, value: bootstrap() });
    expect(await Promise.all(pending)).toEqual([
      { ok: true, value: bootstrap() },
      { ok: true, value: snapshot() },
      { ok: true, value: diffDocument({ kind: "staged" }) },
      { ok: true, value: patch() },
    ]);
    expect(vi.getTimerCount()).toBe(0);
    client.dispose();
    expect(h.remove.mock.calls.length).toBe(h.add.mock.calls.length);
  });
  it("posts a validated review.apply envelope and checks the saved receipt", async () => {
    const h = host();
    const { createReviewTransport } =
      await import("../../src/webview-svelte/transport");
    const client = createReviewTransport(h.options);
    const envelope = {
      operationId: "operation-comment-1",
      sessionId: "session-saved",
      expectedRevision: 0,
      operation: {
        type: "thread.add" as const,
        anchor: {
          kind: "range" as const,
          path: "src/example.ts",
          side: "new" as const,
          startLine: 1,
          endLine: 1,
          snapshotId: "snapshot-selected",
          contextHash: "0".repeat(64),
          mapping: "unmapped" as const,
        },
        severity: "minor" as const,
        tags: [],
        body: "Please keep this validation.",
      },
    };
    const pending = client.applyReview(envelope, repositoryId);
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]?.type).toBe("review.apply");
    expect(h.sent[0]?.payload).toEqual(envelope);
    const initial = snapshot();
    const updated = {
      ...initial,
      revision: 1,
      session: { ...initial.session, revision: 1 },
      receipts: [
        {
          operationId: envelope.operationId,
          operationHash: "a".repeat(64),
          appliedAtRevision: 1,
          entityIds: ["thread-1", "comment-1"],
        },
      ],
      replayed: false,
    };
    h.send(h.sent[0]!, { ok: true, value: updated });
    expect(await pending).toEqual({ ok: true, value: updated });
    client.dispose();
  });
  it.each([
    { ok: true, value: "not-bootstrap" },
    { ok: true },
    {
      ok: false,
      error: { code: "invented", messageKey: "private", retryable: true },
    },
    {
      ok: false,
      error: { code: "ioFailure", messageKey: "private", retryable: "yes" },
    },
  ])("rejects matching invalid result %j", async (result) => {
    const h = host();
    const { createReviewTransport } =
      await import("../../src/webview-svelte/transport");
    const client = createReviewTransport(h.options);
    const pending = client.connectWorkspace();
    expect(h.sent).toHaveLength(1);
    h.send(h.sent[0]!, result);
    expect(await pending).toMatchObject({
      ok: false,
      error: { messageKey: "review.invalidResponse" },
    });
    client.dispose();
  });
  it("preserves controlled commit uncertainty without leaking private details", async () => {
    const h = host();
    const { createReviewTransport } =
      await import("../../src/webview-svelte/transport");
    const client = createReviewTransport(h.options);
    const pending = client.connectWorkspace();
    expect(h.sent).toHaveLength(1);
    h.send(h.sent[0]!, {
      ok: false,
      error: {
        code: "ioFailure",
        messageKey: "store.commitUncertain",
        retryable: true,
        details: {
          outcome: "unknown",
          lastAcceptedRevision: 7,
          stack: "PRIVATE_STACK",
          rootUri: "file:///private",
        },
      },
    });
    expect(await pending).toEqual({
      ok: false,
      error: {
        code: "ioFailure",
        messageKey: "store.commitUncertain",
        retryable: true,
        details: { outcome: "unknown", lastAcceptedRevision: 7 },
      },
    });
    client.dispose();
  });
  it("rejects snapshot and summary mismatches on their correlated routes", async () => {
    const h = host();
    const { createReviewTransport } =
      await import("../../src/webview-svelte/transport");
    const client = createReviewTransport(h.options);
    const pending = client.getPatch(summary());
    expect(h.sent).toHaveLength(1);
    h.send(h.sent[0]!, {
      ok: true,
      value: { ...patch(), fileId: "different" },
    });
    expect(await pending).toMatchObject({
      ok: false,
      error: { messageKey: "review.invalidResponse" },
    });
    client.dispose();
  });
  it("cleans deadlines/listeners for timeout abort send failure and dispose", async () => {
    vi.useFakeTimers();
    const { createReviewTransport } =
      await import("../../src/webview-svelte/transport");
    for (const cause of ["timeout", "abort", "send", "dispose"] as const) {
      const h = host();
      const signal = new AbortController();
      const client = createReviewTransport(
        cause === "send"
          ? {
              ...h.options,
              postMessage: () => {
                throw new Error("PRIVATE_SEND");
              },
            }
          : h.options,
      );
      const pending = client.connectWorkspace(signal.signal);
      if (cause === "timeout") await vi.advanceTimersByTimeAsync(10_000);
      if (cause === "abort") signal.abort();
      if (cause === "dispose") client.dispose();
      const result = await pending;
      expect(result.ok).toBe(false);
      expect(JSON.stringify(result)).not.toContain("PRIVATE_SEND");
      expect(vi.getTimerCount()).toBe(0);
      client.dispose();
      expect(h.remove.mock.calls.length).toBe(h.add.mock.calls.length);
    }
  });
  it("never sends already-aborted or disposed work", async () => {
    const h = host();
    const { createReviewTransport } =
      await import("../../src/webview-svelte/transport");
    const client = createReviewTransport(h.options);
    const signal = new AbortController();
    signal.abort();
    expect((await client.connectWorkspace(signal.signal)).ok).toBe(false);
    client.dispose();
    expect((await client.getPatch(summary())).ok).toBe(false);
    expect(h.sent).toEqual([]);
  });
});
