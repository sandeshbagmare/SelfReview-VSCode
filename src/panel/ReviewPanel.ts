import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import { dispatchRequest } from "../commands/dispatch";
import { strings } from "../shared/i18n";
import { ok } from "../shared/result";
import { renderWebviewHtml } from "./html";

/** Owns the webview lifecycle; all incoming operations cross the dispatcher. */
export class ReviewPanel {
  private static currentPanel: ReviewPanel | undefined;
  private readonly disposables: vscode.Disposable[] = [];
  private disposed = false;

  public static async createOrShow(
    context: vscode.ExtensionContext,
  ): Promise<void> {
    if (!vscode.workspace.isTrusted) {
      await vscode.window.showWarningMessage(
        strings["protocol.workspaceUntrusted"],
      );
      return;
    }
    if (ReviewPanel.currentPanel) {
      ReviewPanel.currentPanel.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "selfReview",
      strings["app.title"],
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(context.extensionUri, "media"),
        ],
      },
    );
    const review = new ReviewPanel(panel, context.extensionUri);
    ReviewPanel.currentPanel = review;
    context.subscriptions.push(review);
  }

  private constructor(
    private readonly panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
  ) {
    const webview = panel.webview;
    this.disposables.push(panel.onDidDispose(() => this.dispose()));
    this.disposables.push(
      webview.onDidReceiveMessage(async (input: unknown) => {
        const response = await dispatchRequest(input, {
          trusted: vscode.workspace.isTrusted,
          readOnly: false,
          bootstrap: async () =>
            ok({
              protocolVersion: 1,
              capabilities: [],
              locale: vscode.env.language,
              strings,
              repositories: [],
              activeSession: null,
              diffState: "unavailable",
            }),
        });
        if (response && !this.disposed) await webview.postMessage(response);
      }),
    );
    webview.html = renderWebviewHtml({
      scriptUri: webview
        .asWebviewUri(vscode.Uri.joinPath(extensionUri, "media", "webview.js"))
        .toString(),
      styleUri: webview
        .asWebviewUri(vscode.Uri.joinPath(extensionUri, "media", "webview.css"))
        .toString(),
      cspSource: webview.cspSource,
      nonce: randomBytes(24).toString("base64"),
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (ReviewPanel.currentPanel === this) ReviewPanel.currentPanel = undefined;
    for (const disposable of this.disposables.splice(0)) disposable.dispose();
    this.panel.dispose();
  }
}
