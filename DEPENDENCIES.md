# DEPENDENCIES

Register date: 2026-11-29. Foundation candidate 7c5ed38 now has exact versions in its committed package.json/package-lock.json, Node24.22.3/npm11.20.0 pins, a fresh locked install and zero reported audit vulnerabilities. Independent review is still pending, and this is not a release approval. The candidate manifest/lockfile govern the installed graph; historical reconnaissance/cached-candidate notes below document provenance and must not override the lockfile.

## Selection policy

- Prefer platform features and existing sound modules; add only dependencies required by the master brief. Runtime code is local and no telemetry/provider SDK is bundled.
- Verify exact version, official source/maintenance, compatible licence, advisory status, transitive footprint and install scripts before acquisition. Never claim an offline audit is clean.
- npm and a committed package-lock are the selected package workflow. Build/CI uses an exact Node 24 patch acquired from the official distribution; the extension remains compatible with VS Code 1.90.0's runtime.
- Pin accepted package versions, workflow actions by reviewed commit SHA and media converters by exact binary/package revision. Record integrity/checksums where supported. Do not commit credentials, dependency caches or temporary profiles.
- An install record contains date, owner slot, purpose, upstream URL, exact version/revision, licence, advisory result and applicability, scripts reviewed, lockfile hash, install/check commands and outcome. The manager reviews and removes unused additions each cycle.

## Installed environment tools observed

These commands were checked by Slot 12 in the preparation environment. They were already present and were not installed or vetted as project dependencies in this task.

| Tool | Observed version | Source | Use and limitation |
| --- | --- | --- | --- |
| Git | 2.55.0.windows.5 | [Git for Windows](https://gitforwindows.org/) | Existing executable; source clone currently cannot reach GitHub. Fixture isolation and platform behavior remain untested. |
| Node.js | 26.13.1 | [Node.js](https://nodejs.org/) | Existing executable; differs from selected Node 24 build toolchain. |
| npm.cmd | 11.20.0 | [npm CLI](https://github.com/npm/cli) | Existing executable; no project install. Use cmd shim because PowerShell script shim is blocked. |
| VS Code | 1.148.0 x64, commit `661626d0e72f97806550790a98fb87116c9db825` | [VS Code](https://code.visualstudio.com/) | CLI reports an installed editor; not an isolated test instance or minimum-version pass. |
| GitHub CLI | 2.104.0 | [GitHub CLI](https://github.com/cli/cli) | Existing executable; authentication/expected account and write scope not checked for release yet. Never infer authenticated access from version output. |

## Public source inventory

Slot 2 inspected the public main manifest through web reads: version 0.1.3, publisher `sandeshbagmare`, extension `selfreview`, MIT, VS Code `^1.90.0`, React/esbuild/simple-git. The actual checkout, package-lock and dependency tree are unavailable; do not install from inferred versions.

| Existing surface | Rework disposition | Owner |
| --- | --- | --- |
| React UI and type dependencies | Replace with default Svelte webview; remove unused React packages only after source/caller inspection. | 2,4,5 |
| esbuild | Candidate for continued host/webview bundling; exact version and Svelte integration to verify. | 2 |
| simple-git | Existing Git adapter candidate behind GitService; compare to safe platform process runner, then pin only the chosen implementation. | 2,3 |
| Two model-provider SDKs, provider service and credential commands/settings | Remove from manifest, lockfile, source, bundle and documentation; test absence in packaged extension. | 2 |
| UUID library | Compare actual use with supported-runtime platform UUID generation; retain only if needed and vetted. Preserve legacy IDs during migration. | 2,5 |
| TypeScript, VS Code/Node typings and vsce dev packages | Reconcile with chosen build/runtime floors and exact registry versions; public ranges do not prove installed dependencies. | 2,12 |

## Cache evidence, not selected project versions

Slot 10 used `npm.cmd cache ls` and targeted/full-cache filters; detailed commands and limits are in [tooling-feasibility.md](docs/testing/tooling-feasibility.md). Cached versions below were observed, not approved for use. Slot 12 records them without downloading or installing them.

| Package | Cached tarball versions observed |
| --- | --- |
| typescript | 5.6.3, 5.9.3, 7.0.2 |
| esbuild | 0.21.5, 0.24.2, 0.28.1, 0.28.2 |
| vitest | 3.2.7, 5.1.0 |
| eslint | 8.57.1 |
| prettier | 3.10.1 |
| @playwright/test | 1.65.1 |
| playwright | 1.65.1 |
| playwright-core | 1.65.1 |

No matching cache entries were found for Svelte, svelte-check, @vitest/coverage-v8, @vscode/test-electron, @vscode/test-cli, axe-core, @axe-core/playwright, @vscode/vsce, ovsx or Electron. This is the result of the described cache inventory, not a global proof that no copy exists anywhere. Browser cache directories for Chromium/headless shell/ffmpeg exist; package-matched launch and video capture are not established by those directory names. A global Python Playwright command is not the project's pinned Node dependency.

## Proposed acquisitions and evaluation queue

All entries are **uninstalled and unvetted for this project**. Exact versions remain unselected until verified registry/upstream access is available; this is intentionally not a speculative lockfile.

| Tool/package | Purpose and owner | Upstream |
| --- | --- | --- |
| Node 24 exact patch, matching npm | Reproducible build and CI; Architect | [Node releases](https://nodejs.org/en/download) |
| TypeScript and compatible Node/VS Code types | Strict host/shared types with 1.90.0 API floor; Architect | [TypeScript](https://github.com/microsoft/TypeScript), [VS Code](https://github.com/microsoft/vscode) |
| Svelte, svelte-check and minimal bundler integration | Shared webview/browser UI and type checking; Architect/Slots 4,5 | [Svelte](https://github.com/sveltejs/svelte) |
| esbuild | Production host/webview bundles; Architect | [esbuild](https://github.com/evanw/esbuild) |
| ESLint, TypeScript/Svelte lint integration, Prettier | Required lint/format gates and pre-commit procedure; Architect | Official maintained package repositories, verified before selection |
| Vitest and matching coverage-v8 | Unit and enforced coverage gates; Slot 10 | [Vitest](https://github.com/vitest-dev/vitest) |
| @vscode/test-cli and @vscode/test-electron | Official isolated extension-host tests, including minimum/latest editor downloads; Slot 10 | [test-cli](https://github.com/microsoft/vscode-test-cli), [vscode-test](https://github.com/microsoft/vscode-test) |
| Playwright Node packages and matching browsers | Real VS Code Electron/browser flows, recordings and comparison; Slot 11 | [Playwright](https://github.com/microsoft/playwright) |
| axe-core and browser/Playwright integration | Automated accessibility complementing manual reader checks; Slot 11 | [axe-core](https://github.com/dequelabs/axe-core) |
| Image comparison tool | Small explicit visual tolerance and diff artifacts; Slot 11 | Reuse Playwright comparison if sufficient; evaluate extra package only if required |
| @vscode/vsce and ovsx | Package and publish the same prebuilt VSIX; Slot 12 | [vsce](https://github.com/microsoft/vscode-vsce), [Open VSX](https://github.com/eclipse-openvsx/openvsx) |
| Media converter | Deterministic <10-second demos from recorded flows; Slot 12 | Evaluate existing vetted converter first; pin package/binary and licensing before use |
| Syntax grammar/tokenizer support | Effective native theme grammar feasibility; Slots 2,4 | Evaluate official VS Code TextMate stack and data licences; no package selection implied |

Git uses either the accepted existing adapter or a Node standard-library runner behind GitService. Local HTTP/crypto/filesystem primitives can use supported platform APIs. Remote REST adapters do not require three separate provider SDKs. Markdown rendering/sanitization and any additional pure diff dependency require explicit evaluation by their owning feature slots; do not add speculative libraries for future features.

## Install and audit ledger

| Date | Owner | Addition/change | Version/lock | Outcome |
| --- | --- | --- | --- | --- |
| 2026-11-29 | Slot 12 | Created inventory from Slot 1/2/10 reconnaissance and fresh tool version probes | No project manifest or lockfile | Documentation only; no installation, audit pass, packaging or publishing performed. |

## Before any release approval

Reconcile this inventory against the acquired manifest, package-lock, package tree and actual VSIX contents. Verify all dependencies/actions/converters have exact reviewed revisions, licence notices are included when required, advisories are dispositioned and no unused/provider dependency remains. Attach install/audit/bundle-size evidence to the release index; absent evidence remains a blocker.
