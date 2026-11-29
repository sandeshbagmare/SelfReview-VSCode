import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  document.body.replaceChildren();
});

it("renders the actual app entry and retries a failed host connection", async () => {
  document.body.innerHTML = '<div id="root"></div>';
  let attempts = 0;
  vi.stubGlobal("acquireVsCodeApi", () => ({
    postMessage: (message: { requestId: string }) => {
      const ok = ++attempts > 1;
      queueMicrotask(() =>
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              protocolVersion: 1,
              type: "response",
              requestId: message.requestId,
              result: ok
                ? { ok: true, value: { capabilities: [] } }
                : { ok: false, error: { code: "ioFailure" } },
            },
          }),
        ),
      );
    },
  }));
  await import("../../src/webview-svelte/main");
  await expect
    .poll(() => document.querySelector('[role="status"]')?.textContent?.trim())
    .toMatch(/^Could not connect to the review workspace\./);
  const retry = document.querySelector("button");
  expect(retry).not.toBeNull();
  retry?.click();
  await expect
    .poll(() => document.querySelector('[role="status"]')?.textContent?.trim())
    .toBe("Review workspace connected.");
  expect(document.querySelector("main")?.getAttribute("aria-busy")).toBe(
    "false",
  );
  expect(document.body.textContent).toContain(
    "Diff and comment tools are being integrated",
  );
  expect(attempts).toBe(2);
});
