import * as vscode from "vscode";
import * as assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { runGitScopeChecks } from "./git-scopes";
import { runCommentStoreLifecycle } from "./comment-store";

async function waitFor<T>(
  read: () => T | undefined,
  label: string,
): Promise<T> {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const value = read();
    if (value !== undefined) return value;
    await new Promise((done) => setTimeout(done, 50));
  }
  throw new Error("Timed out observing " + label);
}

/** The real VS Code extension-test protocol invokes this exported entry. */
export async function run(): Promise<void> {
  const output = process.env.SELFREVIEW_INTEGRATION_RESULT;
  const fixture = process.env.SELFREVIEW_FIXTURE;
  const control = process.env.SELFREVIEW_INTEGRATION_CONTROL;
  assert.ok(
    output && fixture && control,
    "Isolated integration paths must be supplied",
  );
  const checks: string[] = [];
  const result: Record<string, unknown> = {
    mechanism: "native-extensionTestsPath-protocol",
    vscode: vscode.version,
    extensionHostNode: process.version,
    checks,
    status: "failed",
  };
  try {
    await writeFile(
      output + ".ready.json",
      JSON.stringify({
        trusted: vscode.workspace.isTrusted,
        vscode: vscode.version,
      }),
    );
    const deadline = Date.now() + 90000;
    let validated = false;
    while (Date.now() < deadline && !validated) {
      try {
        validated =
          JSON.parse(await readFile(control, "utf8")).launchValidated === true;
      } catch {}
      if (!validated) await new Promise((done) => setTimeout(done, 50));
    }
    assert.equal(
      validated,
      true,
      "Launcher must validate actual sandbox and profile before tests proceed",
    );
    const folders = vscode.workspace.workspaceFolders;
    assert.ok(folders && folders.length === 1);
    const normalize = (value: string) =>
      process.platform === "win32"
        ? resolve(value).toLowerCase()
        : resolve(value);
    assert.equal(normalize(folders[0].uri.fsPath), normalize(fixture));
    checks.push("Only the generated Git fixture is open");
    if (!vscode.workspace.isTrusted) {
      await new Promise<void>((accept, reject) => {
        const timeout = setTimeout(() => {
          subscription.dispose();
          reject(new Error("Normal fixture trust was not granted"));
        }, 90000);
        const subscription = vscode.workspace.onDidGrantWorkspaceTrust(() => {
          clearTimeout(timeout);
          subscription.dispose();
          accept();
        });
      });
    }
    assert.equal(vscode.workspace.isTrusted, true);
    checks.push(
      "Actual host observes trusted fixture state with trust protections unchanged",
    );
    const extension = vscode.extensions.getExtension(
      "sandeshbagmare.selfreview",
    );
    assert.ok(extension, "The actual development extension must be installed");
    await extension.activate();
    assert.equal(extension.isActive, true);
    assert.equal(extension.packageJSON.name, "selfreview");
    assert.ok(
      (await vscode.commands.getCommands(true)).includes("selfreview.open"),
    );
    checks.push("Actual extension activates and contributes selfreview.open");
    await runCommentStoreLifecycle(checks);
    const reviewTabs = () =>
      vscode.window.tabGroups.all
        .flatMap((group) => group.tabs)
        .filter((tab) => tab.label === "SelfReview");
    await vscode.commands.executeCommand("selfreview.open");
    const first = await waitFor(() => reviewTabs()[0], "review webview tab");
    assert.ok(first.input instanceof vscode.TabInputWebview);
    await vscode.commands.executeCommand("selfreview.open");
    assert.equal(reviewTabs().length, 1);
    checks.push("Public command opens and reuses a real webview tab");
    assert.equal(await vscode.window.tabGroups.close(first), true);
    await waitFor(
      () => (reviewTabs().length === 0 ? true : undefined),
      "closed review tab",
    );
    await vscode.commands.executeCommand("selfreview.open");
    const reopened = await waitFor(
      () => reviewTabs()[0],
      "reopened review tab",
    );
    assert.notEqual(reopened, first);
    assert.equal(await vscode.window.tabGroups.close(reopened), true);
    checks.push("Disposal and reopening work through the real host");
    await runGitScopeChecks(checks, () => vscode.workspace.isTrusted);
    result.status = "passed";
  } catch (error) {
    result.error =
      error instanceof Error ? error.message : "Integration assertion failed";
    throw error;
  } finally {
    await writeFile(output, JSON.stringify(result, null, 2));
  }
}
