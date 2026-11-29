# Foundation UI harness

This harness drives the actual development extension in an isolated VS Code process. It verifies the limited foundation shell, not the 70 core review features or a release. No rendered replacement, successful mocked bootstrap or test-only product hook is supplied.

## Run

Use the pinned Node 24/npm toolchain from the repository root:

```sh
npm ci
npx playwright install chromium
npm run test:ui -- --vscode-version 1.90.0
npm run test:ui -- --vscode-version stable
npm run test:ui:helpers
```

`test:ui` performs a fresh production build before snapshotting ignored outputs. Do not attribute direct `node tests/ui/run.mjs` runs to a source commit without first performing that same fresh build. On Linux run the UI command under an X display, for example `xvfb-run -a npm run test:ui -- --vscode-version stable`. Windows PowerShell may require `npm.cmd` rather than its policy-blocked script shim. Native sandbox dependencies must work; the harness does not retry with sandbox or workspace trust disabled.

The shared integration/UI interface is:

| Environment                | CLI override          | Meaning                                                                                                       |
| -------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------- |
| `VSCODE_VERSION`           | `--vscode-version`    | `stable` (default) or an exact release such as `1.90.0`                                                       |
| `VSCODE_EXECUTABLE_PATH`   | `--vscode-executable` | Optional official cached executable; otherwise the pinned official downloader resolves it                     |
| `SELFREVIEW_ARTIFACTS_DIR` | `--artifacts-dir`     | Artifact base, relative to repository root or absolute                                                        |
| `CI=true` or `CI=1`        | `--require-clean`     | Require the exact source checkout to remain clean; local candidate runs otherwise record dirty state honestly |

On this Windows npm shell, forwarding a quoted executable path containing spaces can leave literal caret escapes in argv. Set `VSCODE_EXECUTABLE_PATH` instead; the environment route has been exercised with the signed installed stable executable. The rejected argv attempt remains in its failed artifact directory. This does not change any global npm or shell configuration.

Stable resolution fetches the official releases API, validates the response, excludes historical prerelease suffixes and chooses the newest exact numeric release. It fails closed if the lookup fails, passes that exact version to the pinned official downloader and compares the running application's version against it. It never silently credits an old cache or installed editor as current stable. A provided executable is version-checked and identified as provided, rather than assigned an unverified download provenance.

Portable-mode environment overrides and existing portable data beside an executable are rejected before startup. Each run then checks the actual process arguments/native switches, isolated profile, generated workspace argument and enabled renderer sandbox. Normal Restricted Mode UI grants trust only to the generated fixture. The host integration launcher shares these helpers and may first grant trust in a normal isolated session because extension-test mode can suppress its initial trust prompt.

## Evidence

Runs use unique directories:

```text
tests/ui/artifacts/<run-id>/<os>/<requested-version>/vscode/foundation/
```

The requested cell can be `stable`; its exact resolved/running version is always in `result.json`. Paths are printed in the final JSON line. Existing runs are never overwritten or erased. CI uploads the containing artifact base even on failure.

Each successful run retains the trusted workbench, connected shell, disposed tab, reopened shell, reloaded shell and blocked-probe screenshots, a Playwright trace of product interaction, console/page errors, the actual Electron recording, full-decoder result and two-second full-timeline storyboards. Open the screenshots/storyboards for manual inspection; `fullPlaybackEnded` proves decoding, not human visual approval or a performance budget.

The flow verifies external CSS/computed spacing, a nonce on the actual shipped product script, restrictive CSP, actual connected/unavailable-tools UI, real frame disposal/reopening/reloading and browser rejection of an inert unsigned inline script. Exact bootstrap JSON is not claimed as observed: VS Code document rewriting removes early preload listeners. Platform scripts and console observations are retained separately. The expected inline-script CSP error is evidence; other workbench errors are not discarded or automatically attributed to the product.

All generated artifacts are **diagnostic, not approved publication media**. Setup video may show standard trust UI or built-in panels; public demos require a reviewed product-only capture/trim. Tokens/credentials are not fixtures. Failed generated profiles/fixtures remain locally under the exact generated temporary root, with its path in `retained-fixture.json`; successful temporary roots are removed only after guarded ownership checks and recording retention. Global/system Git config, hooks, signing and inherited Git overrides are isolated from the fixture/app, without changing owner configuration.

Reinspect a retained recording with the same pinned project dependency:

```sh
node tests/ui/inspect.mjs /absolute/path/to/run/foundation
```

## Shared helpers

- `resolveVSCode({ version, executable? }, repo)` in `runtime.mjs` returns `{ executablePath, version, requestedVersion, source, executableSource, resolvedAt }` after fail-closed exact resolution and portable-mode preflight.
- `assertSafeLaunch(app, { profile, fixture })` in `workbench.mjs` returns sanitized actual launch/security evidence.
- `trustGeneratedFixture(page, app, profile, result?)` uses normal fixture-only trust and platform-native shortcuts; `result.actions` records it.
- `isolatedGitEnvironment(env)` in `options.mjs` strips inherited Git overrides case-insensitively and disables system/global config/prompts. Pass the fixture's complete isolated Git environment to Electron as well as fixture Git commands.

The helpers' boundary tests reject unsafe launch evidence, wrong profiles/workspaces, portable mode, malformed official version data, inherited Git redirection and unsafe cleanup targets. They run without launching an editor; actual two-version UI/host runs remain mandatory. Browser viewer, accessibility/performance, visual baselines and cross-platform execution are later gates; CI configuration alone is not evidence that those ran.
