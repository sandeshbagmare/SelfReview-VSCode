import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExtensionContext } from "vscode";
import { activate, deactivate } from "../../src/extension";

const state = vi.hoisted(() => ({
  trusted: true,
  warnings: [] as string[],
  responses: [] as unknown[],
  command: undefined as undefined | (() => void),
  receive: undefined as undefined | ((input: unknown) => Promise<void>),
  panels: [] as {
    html: string;
    revealed: number;
    closed: boolean;
    dispose(): void;
  }[],
}));
vi.mock("vscode", () => ({
  workspace: {
    get isTrusted() {
      return state.trusted;
    },
    workspaceFolders: [],
    fs: { isWritableFileSystem: () => true },
    onDidChangeWorkspaceFolders: () => ({ dispose() {} }),
  },
  env: { language: "en" },
  ViewColumn: { Active: 1 },
  Uri: {
    joinPath: (base: { toString(): string }, ...parts: string[]) => ({
      toString: () => base.toString() + "/" + parts.join("/"),
    }),
  },
  commands: {
    registerCommand: (name: string, command: () => void) => {
      if (name !== "selfreview.open") throw Error("Unexpected command");
      state.command = command;
      return { dispose() {} };
    },
  },
  window: {
    showWarningMessage: async (message: string) => {
      state.warnings.push(message);
    },
    showQuickPick: async () => undefined,
    createWebviewPanel: () => {
      let onDispose = () => {};
      const panel = {
        html: "",
        revealed: 0,
        closed: false,
        reveal() {
          this.revealed++;
        },
        dispose() {
          if (!this.closed) {
            this.closed = true;
            onDispose();
          }
        },
        onDidDispose: (callback: () => void) => {
          onDispose = callback;
          return { dispose() {} };
        },
        webview: {
          cspSource: "vscode-webview:",
          asWebviewUri: (uri: unknown) => uri,
          onDidReceiveMessage: (callback: typeof state.receive) => {
            state.receive = callback;
            return { dispose() {} };
          },
          postMessage: async (message: unknown) => {
            state.responses.push(message);
            return true;
          },
          set html(value: string) {
            panel.html = value;
          },
        },
      };
      state.panels.push(panel);
      return panel;
    },
  },
}));
const context = () =>
  ({
    extensionUri: { toString: () => "test://extension" },
    subscriptions: [],
    globalState: {
      get: () => undefined,
      update: async () => undefined,
    },
  }) as unknown as ExtensionContext;
afterEach(() => {
  for (const panel of state.panels) panel.dispose();
  state.panels.length = 0;
  state.responses.length = 0;
  state.warnings.length = 0;
  state.trusted = true;
  state.receive = undefined;
  state.command = undefined;
});

describe("actual host boundary with an isolated platform double", () => {
  it("keeps untrusted workspaces from opening an executable review", async () => {
    state.trusted = false;
    await activate(context());
    state.command?.();
    await Promise.resolve();
    expect(state.panels).toHaveLength(0);
    expect(state.warnings).toHaveLength(1);
  });
  it("responds through dispatch and reuses its existing panel", async () => {
    const ctx = context();
    await activate(ctx);
    state.command?.();
    expect(state.panels).toHaveLength(1);
    expect(state.panels[0].html).toContain("Content-Security-Policy");
    await state.receive?.({
      protocolVersion: 1,
      requestId: "host-1",
      type: "bootstrap",
      payload: {},
    });
    expect(state.responses).toMatchObject([
      {
        requestId: "host-1",
        result: {
          ok: true,
          value: {
            capabilities: [],
            repositories: [],
            activeSession: null,
            diffState: "noRepository",
          },
        },
      },
    ]);
    state.command?.();
    expect(state.panels).toHaveLength(1);
    expect(state.panels[0].revealed).toBe(1);
    await state.receive?.(null);
    expect(state.responses).toHaveLength(1);
    deactivate();
  });
  it("disposes once and suppresses a response after its panel closes", async () => {
    const ctx = context();
    await activate(ctx);
    state.command?.();
    const pending = state.receive?.({
      protocolVersion: 1,
      requestId: "closing",
      type: "bootstrap",
      payload: {},
    });
    const panelSubscription = ctx.subscriptions.at(-1) as {
      dispose(): void;
    };
    panelSubscription.dispose();
    panelSubscription.dispose();
    await pending;
    expect(state.panels[0].closed).toBe(true);
    expect(state.responses).toEqual([]);
    state.command?.();
    expect(state.panels).toHaveLength(2);
    expect(state.panels[1].closed).toBe(false);
  });
});
