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
      result: { ok: true, value: { protocolVersion: 1, capabilities: [] } },
    });
    expect(await result).toEqual({
      ok: true,
      value: { protocolVersion: 1, capabilities: [] },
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
