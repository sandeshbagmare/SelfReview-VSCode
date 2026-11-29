import { describe, expect, it } from "vitest";
import { dispatchRequest } from "../../src/commands/dispatch";
import { renderWebviewHtml } from "../../src/panel/html";

const request = {
  protocolVersion: 1,
  requestId: "r1",
  type: "bootstrap",
  payload: {},
};
const bootstrap = async () => ({
  ok: true as const,
  value: { capabilities: [], protocolVersion: 1 as const },
});

describe("host dispatch boundary", () => {
  it("responds to a valid bootstrap using the same request identity", async () => {
    expect(
      await dispatchRequest(request, {
        trusted: true,
        readOnly: false,
        bootstrap,
      }),
    ).toMatchObject({
      protocolVersion: 1,
      type: "response",
      requestId: "r1",
      result: { ok: true, value: { capabilities: [] } },
    });
  });
  it("rejects an untrusted workspace before starting host initialization", async () => {
    let initialized = false;
    const result = await dispatchRequest(request, {
      trusted: false,
      readOnly: false,
      bootstrap: async () => {
        initialized = true;
        return bootstrap();
      },
    });
    expect(initialized).toBe(false);
    expect(result).toMatchObject({
      result: { ok: false, error: { code: "notAllowed" } },
    });
  });
  it("denies mutation routes in read-only transports", async () => {
    const result = await dispatchRequest(
      {
        ...request,
        type: "git.stageFiles",
        payload: { snapshotId: "s1", fileIds: ["f1"] },
      },
      { trusted: true, readOnly: true, bootstrap },
    );
    expect(result).toMatchObject({
      result: { ok: false, error: { messageKey: "protocol.readOnly" } },
    });
  });
  it("returns structured validation errors when a request ID can be recovered", async () => {
    const result = await dispatchRequest(
      { ...request, payload: { runCommand: "bad" } },
      { trusted: true, readOnly: false, bootstrap },
    );
    expect(result).toMatchObject({
      requestId: "r1",
      result: { ok: false, error: { code: "invalidInput" } },
    });
  });
  it("does not echo malformed identities or internal failure content", async () => {
    expect(
      await dispatchRequest(
        { ...request, requestId: {} },
        { trusted: true, readOnly: false, bootstrap },
      ),
    ).toBeNull();
    const result = await dispatchRequest(request, {
      trusted: true,
      readOnly: false,
      bootstrap: async () => {
        throw new Error("private-token-value");
      },
    });
    expect(result).toMatchObject({
      result: { ok: false, error: { code: "ioFailure" } },
    });
    expect(JSON.stringify(result)).not.toContain("private-token-value");
  });
});

describe("webview security policy", () => {
  it("loads only local styles and nonce-authorized scripts", () => {
    const html = renderWebviewHtml({
      scriptUri: "vscode-resource:/media/webview.js",
      styleUri: "vscode-resource:/media/webview.css",
      cspSource: "vscode-resource:",
      nonce: "testnonce",
    });
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("script-src 'nonce-testnonce'");
    expect(html).toContain("style-src vscode-resource:");
    expect(html).not.toMatch(/unsafe-inline|unsafe-eval|https?:/);
    expect(html).toContain('nonce="testnonce"');
    expect(html).toContain('href="vscode-resource:/media/webview.css"');
  });
});

it("keeps malformed JSON enum failures inside the host response boundary", async () => {
  const result = dispatchRequest(
    { ...request, type: "viewer.open", payload: { mode: { toString: null } } },
    { trusted: true, readOnly: false, bootstrap },
  );
  await expect(result).resolves.toMatchObject({
    requestId: "r1",
    result: { ok: false, error: { code: "invalidInput" } },
  });
});

it("contains an unreadable request identity inside the dispatch boundary", async () => {
  const input = Object.defineProperty({}, "requestId", {
    get: () => {
      throw new Error("Unreadable input");
    },
  });
  await expect(
    dispatchRequest(input, { trusted: true, readOnly: false, bootstrap }),
  ).resolves.toBeNull();
});
