# Real VS Code UI feasibility, 2026-11-29

Slot 11. This is bootstrap/tooling evidence, not feature or release sign-off.

## Current result

The previously reported installed-VS-Code AppContainer launch blocker is **not reproduced** in the current unrestricted execution context. Actual VS Code 1.148.0 launches through Playwright Electron with its sandbox unchanged, opens a task-owned Git fixture, executes the contributed SelfReview command, and renders the actual Svelte webview. The native Computer Use helper still fails with `Computer Use native pipe is unavailable ... os error 2`; it is not required for this direct Electron path.

The tested bundle was copied from an interrupted, dirty foundation worktree at base commit `2c0e2e369dfc0bc9d78abd0359483c34f8631165`. This run cannot sign off the final T-001 commit or any core review feature. The visible product was only a **Svelte migration shell**: no diff, file tree, or comments. The later final foundation candidate must be retested after it is committed. No product source, source dependencies, installed VS Code files, system ACLs, sandbox flags, user editor windows, or manager boards were changed by these probes.

## Evidence and commands

- Bootstrap command: `node docs/reports/ui-feasibility-20261129/probe.cjs` from the planning workspace; process exit 0, result status passed.
- Self-contained executable script: [probe.cjs](ui-feasibility-20261129/probe.cjs); preserved original [bootstrap-initial.cjs](ui-feasibility-20261129/bootstrap-initial.cjs).
- Structured run result and source dirty state: [result.json](ui-feasibility-20261129/result.json).
- Source snapshot host bundle SHA-256: `54c83f1b1a0a574eb4649ba9281600f7aae0299c9a7895f1f943cbdc6a79ebf1`.
- Source snapshot webview bundle SHA-256: `3aacd1ddbef484079de098d0aec2482994f9b48943a4feb26d9053e784aca596`.
- Source lockfile SHA-256: `43dacee5fe577a127204271c2efc014d20ac91ec7c1b2ffd2f723c4a57783360`.
- Actual inspected workbench screenshot: [01-workbench.png](ui-feasibility-20261129/01-workbench.png).
- Actual inspected extension screenshot: [02-selfreview-shell.png](ui-feasibility-20261129/02-selfreview-shell.png).
- Electron video: [recording](ui-feasibility-20261129/video/page@4036c3630d483c7d87552403511e644d.webm), 1149934 bytes; capture configured 1440 x 900. Playwright's own Electron `recordVideo` option works.
- [Video verification](ui-feasibility-20261129/video-verification.json) decoded the recorded WebM in sandbox-enabled Chromium through playback to `ended`: 16.44 seconds, 1440 x 900, 411 total frames. Accelerated playback dropped frames (308); this was a decoder/playability check, not a 60 fps performance pass or full flow visual sign-off. The two original screenshots were opened and inspected; they show a real workbench and the actual webview shell.

## Reusable launch and trust procedure

Use the installed `Code.exe` with a separate task-owned `--user-data-dir`, empty `--extensions-dir`, `--extensionDevelopmentPath` pointing at a snapshot of the tested build, and a generated neutral Git fixture. Do not attach to the existing editor or any owner repository. The script copies only package.json, licence, icon, out and media, capturing bundle and lockfile hashes so a dirty-source bootstrap is not mistaken for final-commit evidence.

For a fresh profile, wait for the generated fixture workbench, then complete normal workspace trust. A late Restricted Mode banner can appear after the first window title becomes available; an immediate trust-button count is insufficient. The reliable observed route was the visible banner's **Manage** button, followed by the **Trust** button in Workspace Trust. Before clicking Trust, assert `app.getPath('userData')` equals the task-owned profile; this check passed. Trust only the generated fixture, never its parent or a global setting. Leave Electron sandbox and workspace trust enabled.

The standalone [trust-probe.cjs](ui-feasibility-20261129/trust-probe.cjs) exercised that route and printed `TRUST_ACTION Trusted only task-owned generated fixture through normal Manage/Trust button`, with the exact task-owned user-data directory. An initial command-palette attempt using the exact label `Workspaces: Manage Workspace Trust` timed out; it was not counted as a pass. A task-owned unapproved screenshot of trust management was removed because that UI listed unrelated folder paths; no such screenshot is part of the evidence set.

After trust, invoke **SelfReview: Open Review** from the command palette, discover the actual `vscode-webview:` frame using its accessible SelfReview heading, and assert visible state. Capture the workbench and inspect its real frames, rather than rendering exported or reconstructed markup. Close only the returned ElectronApplication.

## Visible findings and remaining gates

- The first shell screenshot retained a Restricted Mode banner; the trust route was proven subsequently and must be integrated into T-002 rather than ignored. Shell activation in Restricted Mode does not demonstrate that trusted Git operations are correctly gated.
- The workbench started with the built-in Chat auxiliary bar open. Final product/reference capture should close it through normal workbench controls and set a recorded window size before screenshots; the first screenshot measured a larger workbench than the 1440 x 900 video frame.
- Console evidence retained VS Code `safeStorage.decryptString` and `AgentHostCustomizationMarketplace` errors. They were emitted by VS Code internals; no conclusion about a product cause is drawn. A final clean candidate must retain and triage console failures, not silently discard them.
- An attempted bundled ffmpeg `-f null` decoder command failed because that limited build lacks a null muxer. The browser decoder verification above replaced it; the failure remains recorded here.
- Real review/comment/export flows, minimum-version product tests, browser viewer, all themes, final package install, accessibility, reference comparisons, human visual baseline approval, beginner flow, macOS/Linux matrix, and full release gates remain unverified.

## Minimum-version follow-up

Official VS Code 1.90.0 Windows x64 archive was downloaded from `https://update.code.visualstudio.com/1.90.0/win32-x64-archive/stable` into a task-owned cache, with 139,383,906 bytes and archive SHA-256 `0eea91a0014018264745ce7ae940f9516b557095a3fec65184602a9c4d76bb95`. Every extracted path was checked against its target. Package metadata is exactly 1.90.0; PowerShell `Get-AuthenticodeSignature` reported **Valid**, signed by Microsoft Corporation.

`node docs/reports/ui-feasibility-20261129/minimum-bootstrap.cjs` then launched this archive with an isolated profile/extensions directory and unchanged sandbox. Exit 0; actual `app.getVersion()` was 1.90.0, task-owned `app.getPath('userData')` was confirmed, the generated fixture workbench and sample.ts were visible. [minimum-result.json](ui-feasibility-20261129/minimum-result.json) records the run. [minimum-workbench.png](ui-feasibility-20261129/minimum-workbench.png) was opened and inspected: real minimum-version VS Code workbench with the neutral fixture and no product webview. This proves a minimum-version runtime/harness path, **not** minimum-version product compatibility. The final committed extension still requires a fresh smoke run on both versions. No ACL or sandbox setting changed.

## Verdict

**Real installed and minimum-version VS Code Electron bootstraps are feasible. Native helper remains unavailable. No core feature is Verified; release remains No-go.** T-002 can adopt the persisted scripts and successful fixture/trust route; final candidate evidence must identify its committed hash.
