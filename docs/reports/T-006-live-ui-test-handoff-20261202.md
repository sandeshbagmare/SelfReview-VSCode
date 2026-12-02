# T-006 live UI flow handoff — 2026-12-02

## Scope and status

The runner now includes an actual VS Code/Electron comment lifecycle using its
existing isolated generated Git repository, fixture-only trust flow, real
extension bootstrap, screenshots, video, trace, launch-safety checks and CSP
probe. The pinned Windows/VS Code 1.90.0 run `02-t006-live-ui-min-22` passed the
real review/comment lifecycle, reopen/webview reload persistence, connection
CSS/nonce/CSP checks and actual inline-script blocking. Two preceding runs
failed on stale test selectors/layout expectations and are retained. This is
one minimum-version Windows UI run only; independent tester acceptance and the
remaining platform/editor matrix are still required.

`tests/ui/run.mjs` now creates and commits `sample.ts` at the unchanged baseline.
After the real panel is open and connected, `tests/ui/comment-flow.mjs` changes
that tracked fixture file, uses the product Refresh review action, waits for the
actual rendered diff, selects new-side line 1 by its accessible line button,
posts via the real comment composer, and checks both the rendered thread and
`.selfreview/review.json` contents, including its host-canonicalized line anchor.
It closes/reopens SelfReview, reloads the webview through the normal VS Code
command palette, and verifies the thread in rendered UI and persisted storage
again. The helper returns the current real webview frame to the runner.

Five product screenshots are written under the run's `comment-flow/` artifact
directory. The existing actual Electron recording and Playwright trace remain
owned by `run.mjs`; existing trusted-workbench, connected-shell, CSS, nonce,
strict-CSP and inline-script rejection assertions remain in place. The current
Svelte shell applies 12px padding to `.app-header` and `.comments`, not to
`main`; it does not set a global paragraph line-height. The initial run
experimentally failed at the stale `main` padding assertion (actual `0px`, old
expectation `24px`) before reaching comment flow. The current harness correction
checks those actual component padding rules and records/redacts stage
observations before assertions. That correction was exercised in the second run;
the count-aware heading correction passed in the third run.

## First execution and retained evidence

`02-t006-live-ui-min-20` launched exact VS Code 1.90.0 (Electron 29.4.0 / Chromium
122.0.6261.156) on Windows 10.0.26300 with Node 24.22.3/npm 11.20.0. The
isolated profile, generated fixture argument, renderer sandbox and normal trust
interaction passed. It failed in `connected()` at the retained foundation
assertion that expected 24px main padding; current source styles the app header
and comments section at 12px and leaves `main` unpadded. No comment-flow,
persist/reopen, or CSP probe was reached. The full JSON, video, storyboard, trace
and console output remain in
`tests/ui/artifacts/2026-12-02T16-17-42-832Z-1.90.0-2c59ec32-7fd41829/win32/1.90.0/vscode/foundation/`;
run-check metadata is at
`C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/02-t006-live-ui-min-20/`.
Result SHA-256: `D85FF126C0826122F4F6238BDA60B177660C613F89B739F13D56EDE66C864CF2`;
video SHA-256: `3FB329ACC4549FE4C2B98B258716188E62E24A34B27DF4F250E3C1AC4753C02A`.

## Second execution and locator finding

Run `02-t006-live-ui-min-21` used the same pinned Windows/Node/npm/VS Code 1.90.0
inputs and exited 1 with no tracked input drift. The connected stage passed the
current shell spacing, external stylesheet, single product script, nonce and
strict-CSP checks. The comment helper then timed out waiting for an exact
`Files changed` accessible heading; the actual component includes its count in
the same heading (for example, `Files changed2`). No fixture edit or comment
posting occurred. The complete retained artifact is
`tests/ui/artifacts/2026-12-02T16-34-24-400Z-1.90.0-2c59ec32-594517f9/win32/1.90.0/vscode/foundation/`;
run-check metadata is at
`C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/02-t006-live-ui-min-21/`.
Result SHA-256: `780A12541F367EAC082DF1A676B5628C8CC8DE570B87BC7619689F83D193DCBE`;
video SHA-256: `8D6748E614C7FCFD5A9192C546B1A166D7439C511C4F38FEB3F78FC4E8C71E6C`.
The helper now uses a count-aware, anchored heading regex; it awaits independent
static review, which PASSed against the rendered `Files changed2` heading with
the existing exact full-heading scope and unchanged wait.

## Third execution: current Windows/minimum UI flow

Run `02-t006-live-ui-min-22` exited 0 after a successful production build,
with no tracked-input drift. It launched VS Code 1.90.0 on Windows 10.0.26300
under Node 24.22.3/npm 11.20.0, in an isolated profile with the renderer
sandbox on and without security-bypass switches. It trusted only the generated
fixture via normal UI, edited its tracked file after the panel connected,
refreshed, selected new-side line 1, posted the comment, verified host storage
and rendering, closed/reopened SelfReview, reloaded the webview, and verified
the persisted comment again. CSS, nonce, CSP and the blocked inline-script probe
passed; no page errors were recorded.

Artifacts: `tests/ui/artifacts/2026-12-02T16-43-28-601Z-1.90.0-2c59ec32-c1c5d182/win32/1.90.0/vscode/foundation/`;
run-check metadata: `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/02-t006-live-ui-min-22/`.
Hashes: run-check result `D48B76C65799795155F109E82664DE71C7E87CAE8E588F6137FE660A9F334E4D`;
UI result `0D60AC575672C0860D5510BECF7C6F46EA9D39BB689B7ACD5DB868B284711EAA`;
video `777199B1F142750E41633D00551B740C7E5895667F24C2504E82A38C43F18669`.
Screenshots include actual `.selfreview/review.json` and recovery archive files in
the changed-file view. This is recorded transparently; whether that is
acceptable product behavior is a separate reviewer finding, not hidden by the
test fixture.

No `comment-flow.test.mjs` was added: mocking a webview would not test the
requested real VS Code behavior.

## Coordinator run

Next run the same live UI flow on current stable and the remaining CI matrix
cells; do not treat the minimum Windows result as full compatibility evidence.
The pinned minimum command already ran as:

```powershell
npm.cmd run test:ui -- --vscode-version 1.90.0
```

This script performs a fresh build before invoking the runner. Keep
the command's complete output and generated
`tests/ui/artifacts/<run-id>/<os>/1.90.0/vscode/foundation/comment-flow/`
screenshots, with video, trace and JSON result alongside the run's foundation
artifacts. Record any initial failure and its exact stage; do not
call the feature Verified from this single run. Stable-version and applicable
platform evidence remain separately required.

## Files changed and remaining

- `tests/ui/comment-flow.mjs`: actual line-select/comment/persist/reopen/reload
  flow helper.
- `tests/ui/run.mjs`: fixture baseline, helper integration, actual shell
  readiness, result kind and artifact path; product assertion suites retained.
- `docs/reports/T-006-live-ui-test-handoff-20261202.md`: this handoff.
- No product, board, or other test files changed. No `comment-flow.test.mjs`.

Remaining: independent tester review/sign-off, stable/minimum runs on macOS and
Linux, latest-stable run on Windows, full required test/coverage/security checks,
and integration of accepted work. This handoff authorizes neither
`Verified` nor `Done`.

## Commit and source/test hashes

Commit observed at handoff start: `2c59ec32293701016ba0b129dbdbba936363b6d2`.
The worktree was already dirty with other task changes. SHA-256 values below
are for current working-tree files, not a tested or committed package.

| File | SHA-256 |
| --- | --- |
| `tests/ui/comment-flow.mjs` | `6148D181E6C399EC267BAC12282267AC1D844EDCE8CFCA0C88BCF82176587F65` |
| `tests/ui/run.mjs` | `912D9D6FC2E442E136C9414DA0F7B53A8E3C26DE14590D6E77D3750D9A94788A` |
| `tests/ui/workbench.mjs` | `8AFACE41E85DC3864AB3B43EF2707AAD47DAF4273C7E676EFD026C4B8E1F720B` |
| `src/webview-svelte/App.svelte` | `B2FD40E224CB81042956EA2327E5DEE5EA63D28F932663031997B55F5BCBD06B` |
| `src/webview-svelte/diff/DiffLine.svelte` | `31FC145551D3F963EE0DEE5DF4FDC4CD6A36C557CCA5E9060A732B54C67A82E3` |
| `package-lock.json` | `F20D0074EDA585598AD9C5D457FFEDDAA9E7A265E841363AA99BD1CB6A562904` |
