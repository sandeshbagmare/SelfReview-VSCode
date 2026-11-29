# T-000 source acquisition and baseline toolchain report

Recorded: 2026-11-29T18:11:47 local time, 2026-11-29.
Role: independent Unit and Integration Tester (slot 10).
Scope: original source acquisition, dependency reproducibility, baseline build, and findings only. No feature code, manifest, lockfile, Git branch, remote, or tracked source was changed by these checks. No credentials were requested or printed; nothing was published or pushed.

## Verdict

**Source/history acquisition and reproducible installation are confirmed. Dependency-security and product-quality readiness are not green.** This is not a feature-verification or release sign-off. The manager should close the obsolete source/network blocker and retain the findings below under T-001/T-002 and later regression gates.

## Source provenance and preservation

- Checkout: `C:/Users/bagma/Documents/SelfReview-VSCode-source`.
- Branch: `feature/selfreview-1.0.0`.
- Exact HEAD: `2c0e2e369dfc0bc9d78abd0359483c34f8631165`; local `origin/main`: `2c0e2e369dfc0bc9d78abd0359483c34f8631165`.
- Repository is shallow: `false`; reachable HEAD history contains 8 commits.
- The first history entry is `docs: align README version and VSIX example with manifest (#1)`; earlier 0.1.3 and 0.1.2 history is retained.
- `git status --short` was empty before and after every baseline command sequence. Final captured status: `(clean)`.
- Existing `LICENSE` is MIT, copyright 2026 SelfReview. Existing `extension-icon.png` is present. Manifest identifies `sandeshbagmare.selfreview`, command `selfreview.open`, extension engine `^1.90.0` and version `0.1.3`.
- Lockfile format is 3; committed dependency graph contains 358 package entries. Lockfile SHA-256 after checks: `735b2c01718eb4e560afb416cc984ea29b0da66241c769c38665b30e5fa27a84`.
- The original lockfile root metadata is stale: version `1.0.0` and licence `ISC`, compared with manifest `0.1.3`/`MIT`. Installation did not rewrite it. The architect should regenerate consistent metadata through the ordinary dependency update, preserving MIT.

## Runtime and exact checks

- Installed Node: `v26.13.1`.
- Installed npm: `11.20.0`.
- This baseline does not prove the planned pinned Node 24 development/CI runtime. T-001 must pin and test that runtime explicitly.

| Command | Exit code | Seconds |
| --- | --- | --- |
| `npm.cmd ci --no-fund --audit=false --fetch-timeout=20000 --fetch-retries=1` | 0 | 19.9 |
| `npm.cmd audit --json --fetch-timeout=20000 --fetch-retries=1` | 1 | 21.5 |
| `npm.cmd run compile` | 0 | 0.85 |
| `npx.cmd --no-install tsc --noEmit` | 2 | 3.8 |
| `npm.cmd test` | 1 | 0.4 |

Evidence directory: `docs/reports/T-000-artifacts/`. Each check has captured stdout/stderr; `checks.json` summarizes commands, exit codes, timings, and audit results.

### Installation

`npm ci` succeeded and added 324 packages. It emitted deprecation warnings for `whatwg-encoding`, `prebuild-install` and `glob`, and npm 11 warnings about unapproved install scripts for `@vscode/vsce-sign`, `esbuild` and `keytar`. These warnings are retained in `npm-ci.stderr.log`; no global script policy or security setting was changed. Packaging/signing compatibility is not implied by a successful bundle build.

### Build and TypeScript

`npm run compile` reported both extension and webview builds succeeded. It is a bundler-only success, not a strict-typecheck success: `npx --no-install tsc --noEmit` failed with **29 diagnostics**. The full list is in `tsc-baseline.stdout.log`. Representative failures are unknown provider response data in `src/services/AiReviewService.ts:195` and missing DOM library/browser globals across `src/webview/`. T-001 owns provider removal and separate strict host/webview checks.

### Tests

`npm test` failed because no test script exists in the original manifest. No product unit, extension-host integration, live VS Code UI, browser UI, coverage, accessibility, performance, or cross-platform pass was produced by this task.

### Dependency security

`npm audit --json` failed: **16 findings: 2 critical, 9 high, 4 moderate, 1 low**. Counts describe npm package vulnerability entries, not independently reproduced product exploits. The raw audit response is in `npm-audit.stdout.log`; it includes advisory identifiers, ranges and dependency locations.

| Package | Severity | Relationship |
| --- | --- | --- |
| @azure/identity | high | transitive |
| @azure/msal-node | high | transitive |
| @simple-git/argv-parser | critical | transitive |
| @vscode/vsce | moderate | direct |
| brace-expansion | high | transitive |
| esbuild | low | direct |
| fast-uri | high | transitive |
| form-data | high | transitive |
| glob | moderate | transitive |
| js-yaml | high | transitive |
| linkify-it | high | transitive |
| markdown-it | high | transitive |
| minimatch | moderate | transitive |
| qs | moderate | transitive |
| simple-git | critical | direct |
| undici | high | transitive |

High-priority baseline findings:

1. `simple-git`/`@simple-git/argv-parser` include critical unsafe-operation/editor configuration findings; the audit proposes the `simple-git` 4.1.0 major update. T-001 must evaluate the selected API and refreshed graph, then the Git engineer must still constrain repository and arguments. No automatic force upgrade was run.
2. `@vscode/vsce` has a vulnerable packaging-tool dependency chain; the audit proposes 4.1.1. Pinning a top-level version alone is not proof that all transitive findings disappear: re-run the full audit on the committed lockfile.
3. `esbuild` 0.28.0 includes a low-severity Windows development-server arbitrary-file-read advisory. Upgrade to an audited patch or document an evaluated exposure decision; this baseline only used the production bundle command.
4. Remaining high findings include `@azure/msal-node`, `brace-expansion`, `fast-uri`, `form-data`, `js-yaml`, `linkify-it`, `markdown-it`, and `undici`. Full `npm audit` covers development/package tooling too; do not hide these by running production-only audit as the sole release gate.

## Recommended T-002 acceptance coverage

T-002 depends on the architect's merged T-001 contracts. Keep test-harness changes on its own canonical task branch/worktree; do not edit the architect's in-progress worktree.

- Add an executable `npm test`/unit command and a separate full verification command covering strict host TypeScript, Svelte checks, lint, formatting, production bundles, bundle boundary inspection, and coverage.
- Enforce at least 85% overall line coverage and at least 95% for diff, staging, and export modules. Do not satisfy thresholds by excluding shipped pure logic, inventing placeholders, or skipping failures. Real implementation scope determines which features can be claimed.
- Add an official VS Code extension-host runner with disposable Git fixtures, isolated user-data/extensions paths, correct disposal, and explicit activation/command/CSP/message validation tests. Keep test repositories separate from source and the user's workspaces.
- Add Playwright Electron tests for real VS Code and browser-viewer tests with screenshots/videos in `tests/ui/artifacts`; inspect the screenshots. A standalone browser smoke cannot count as extension UI evidence.
- Define CI for Windows, macOS and Linux and both declared minimum VS Code 1.90.0 and current stable. Pin the Node 24 patch and dependency graph, run `npm ci`, and save check/coverage/artifact results. A configured matrix alone is not successful platform evidence.
- Keep failure cases explicit: malformed messages, unsupported schema, corrupt storage, malicious paths/content, absent Git, empty HEAD, CRLF, Unicode paths, worktrees, cancellation and disposal. Assign subsystem-specific regression tests to the owning engineers.
- Preserve audit as a failing security gate until findings have concrete fixes or owner-approved, documented exposure decisions. Do not run `npm audit fix --force` in shared worktrees.
- Record real UI/runtime tooling constraints if launch fails; do not alter ACLs, disable the sandbox, or reduce quality gates to claim a pass.

## Remaining gates

The original checkout is usable for development, and network acquisition is no longer the blocker observed in the old planning status. The baseline is not release-ready: audited dependency remediation, strict compilation, real test harnesses, feature implementation, live UI evidence, minimum/latest compatibility and all release approvals remain open. No feature is Verified by this report.
