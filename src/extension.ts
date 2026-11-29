import * as vscode from "vscode";
import { ReviewPanel } from "./panel/ReviewPanel";

export function activate(context: vscode.ExtensionContext) {
  // Register the main command to open the review panel
  const openCommand = vscode.commands.registerCommand("selfreview.open", () => {
    ReviewPanel.createOrShow(context);
  });

  context.subscriptions.push(openCommand);
}

export function deactivate() {}
