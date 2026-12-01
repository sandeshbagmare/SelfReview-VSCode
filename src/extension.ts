import * as vscode from "vscode";
import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { GitServiceImpl } from "./git/GitServiceImpl";
import { ReviewPanel } from "./panel/ReviewPanel";
import { ReviewController } from "./panel/reviewController";
import { strings } from "./shared/i18n";

/** Registers one extension-owned controller and the existing review command. */
export function activate(context: vscode.ExtensionContext): void {
  const controller = new ReviewController({
    git: new GitServiceImpl({
      isWorkspaceTrusted: () => vscode.workspace.isTrusted,
    }),
    // Store creation stays disabled until the filesystem guard is independently accepted.
    workspaceUris: () =>
      vscode.workspace.workspaceFolders
        ?.filter((folder) => folder.uri.scheme === "file")
        .map((folder) => folder.uri.toString()) ?? [],
    chooseRepository: async (repositories) => {
      const selected = await vscode.window.showQuickPick(
        repositories.map((repository) => ({
          label: basename(fileURLToPath(repository.rootUri)) || repository.id,
          description: fileURLToPath(repository.rootUri),
          repositoryId: repository.id,
        })),
        { placeHolder: strings["review.chooseRepository"] },
      );
      return selected?.repositoryId;
    },
    isTrusted: () => vscode.workspace.isTrusted,
    isReadOnly: () => vscode.workspace.fs.isWritableFileSystem("file") !== true,
    locale: vscode.env.language,
    clock: () => new Date().toISOString(),
    createId: randomUUID,
    onUnexpectedFailure: () =>
      console.error(strings["protocol.unexpectedFailure"]),
  });
  const changed = vscode.workspace.onDidChangeWorkspaceFolders(() =>
    controller.invalidate(),
  );
  const openCommand = vscode.commands.registerCommand("selfreview.open", () =>
    ReviewPanel.createOrShow(context, controller),
  );
  context.subscriptions.push(controller, changed, openCommand);
}

export function deactivate(): void {}
