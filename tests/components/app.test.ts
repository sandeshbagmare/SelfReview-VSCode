import { afterEach, expect, it, vi } from "vitest";
import {
  bootstrap,
  document as diffDocument,
} from "../fixtures/integration/bootstrap";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  document.body.replaceChildren();
});

it("renders the actual app entry and retries a failed host connection", async () => {
  document.body.innerHTML = '<div id="root"></div>';
  let attempts = 0;
  vi.stubGlobal("acquireVsCodeApi", () => ({
    postMessage: (message: { requestId: string; type: string }) => {
      const ok = ++attempts > 1;
      queueMicrotask(() =>
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              protocolVersion: 1,
              type: "response",
              requestId: message.requestId,
              result: ok
                ? {
                    ok: true,
                    value:
                      message.type === "bootstrap"
                        ? bootstrap()
                        : diffDocument(),
                  }
                : {
                    ok: false,
                    error: {
                      code: "ioFailure",
                      messageKey: "git.unavailable",
                      retryable: true,
                    },
                  },
            },
          }),
        ),
      );
    },
  }));
  await import("../../src/webview-svelte/main");
  await expect
    .poll(() => document.querySelector('[role="alert"]')?.textContent?.trim())
    .toMatch(/^Could not connect to the review workspace\./);
  const retry = document.querySelector("button");
  expect(retry).not.toBeNull();
  retry?.click();
  await expect.poll(() => document.querySelector('[role="alert"]')).toBeNull();
  await expect
    .poll(() => document.querySelector("main")?.getAttribute("aria-busy"))
    .toBe("false");
  expect(document.querySelector("h1")?.textContent).toBe("SelfReview");
  expect(attempts).toBe(3);
});
