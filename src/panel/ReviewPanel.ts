import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import { dispatchRequest } from "../commands/dispatch";
import { strings } from "../shared/i18n";
import type { ReviewController } from "./reviewController";
import { renderWebviewHtml } from "./html";

/** Owns the webview lifecycle; all incoming operations cross the dispatcher. */
export class ReviewPanel {
  private static currentPanel: ReviewPanel | undefined;
  private readonly disposables: vscode.Disposable[] = [];
  private disposed = false;

  public static async createOrShow(
    context: vscode.ExtensionContext,
    controller: ReviewController,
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
    const review = new ReviewPanel(panel, context.extensionUri, controller);
    ReviewPanel.currentPanel = review;
    context.subscriptions.push(review);
  }

  private constructor(
    private readonly panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    private readonly controller: ReviewController,
  ) {
    const webview = panel.webview;
    this.disposables.push(panel.onDidDispose(() => this.dispose()));
    this.disposables.push(
      webview.onDidReceiveMessage(async (input: unknown) => {
        const response = await dispatchRequest(input, {
          get trusted() {
            return vscode.workspace.isTrusted;
          },
          get readOnly() {
            return vscode.workspace.fs.isWritableFileSystem("file") !== true;
          },
          bootstrap: () => controller.bootstrap(),
          getReview: (sessionId) => controller.getReview(sessionId),
          getDiff: (repositoryId, scope) =>
            controller.getDiff(repositoryId, scope),
          getPatch: (snapshotId, fileId) =>
            controller.getPatch(snapshotId, fileId),
          applyReview: (envelope) => controller.applyReview(envelope),
          onUnexpectedFailure: () =>
            console.error(strings["protocol.unexpectedFailure"]),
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
    this.controller.invalidate();
    if (ReviewPanel.currentPanel === this) ReviewPanel.currentPanel = undefined;
    for (const disposable of this.disposables.splice(0)) disposable.dispose();
    this.panel.dispose();
  }
}
