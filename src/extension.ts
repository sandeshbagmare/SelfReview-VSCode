import * as vscode from "vscode";
import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { GitServiceImpl } from "./git/GitServiceImpl";
import { ReviewPanel } from "./panel/ReviewPanel";
import { ReviewController } from "./panel/reviewController";
import { strings } from "./shared/i18n";
import { ReviewStoreImpl } from "./store/ReviewStoreImpl";
import { isUuid } from "./store/operations/canonical";

/** Registers one extension-owned controller and the existing review command. */
export async function activate(
  context: vscode.ExtensionContext,
): Promise<void> {
  const authorKey = "selfreview.localAuthorId";
  let authorId = context.globalState.get<string>(authorKey);
  if (!isUuid(authorId)) {
    authorId = randomUUID();
    await context.globalState.update(authorKey, authorId);
  }
  const localAuthorId = authorId;
  const controller = new ReviewController({
    git: new GitServiceImpl({
      isWorkspaceTrusted: () => vscode.workspace.isTrusted,
    }),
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
    createStore: (options) => new ReviewStoreImpl(options),
    isTrusted: () => vscode.workspace.isTrusted,
    isReadOnly: () => vscode.workspace.fs.isWritableFileSystem("file") !== true,
    locale: vscode.env.language,
    clock: () => new Date().toISOString(),
    createId: randomUUID,
    getLocalAuthor: () => ({
      id: localAuthorId,
      displayName: strings["review.you"],
      kind: "user",
    }),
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
