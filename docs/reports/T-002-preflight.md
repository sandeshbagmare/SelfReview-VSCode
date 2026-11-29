# T-002 harness preflight

Recorded: 2026-11-29. Read-only investigation by slot 10; implementation has not started. Product source, manifests, lockfiles, installed dependencies and the architect's moving worktree were not changed. The inspected product revision is `7c5ed387f3143ca1d0f47649c4d591c1c98cea6d`, read with `git show` from the original source repository. This report is not foundation approval or a harness/coverage/UI pass.

## Readiness and required handoff

T-002 can start after the manager integrates the final independently reviewed foundation and supplies the new worktree/base commit. The current foundation report records 45 unit tests plus build/type/lint/format/audit checks, but none of those establishes requested source coverage or official extension-host integration. Re-read the final package/lockfile after the fix/re-review; do not implement against an obsolete pinned candidate.

The committed toolchain is Node 24.22.3/npm 11.20.0, Vitest 4.1.12, Vite 8.4.0, Svelte 5.59.2 and esbuild-svelte 0.9.5. Read-only inspection of installed package metadata found no `@vitest/coverage-v8`, `@vitest/coverage-istanbul`, `@vitest/browser-playwright`, `@sveltejs/vite-plugin-svelte`, `@vscode/test-electron`, `@vscode/test-cli` or project-local Playwright. These must be exact, audited development dependencies when selected. No install was attempted during preflight. Match coverage/browser provider packages exactly to Vitest 4.1.12 unless the architect explicitly updates the whole compatible set; do not copy current Vitest 5 examples blindly.

## Coverage denominator and legacy inventory

The production build has two real entry points: `src/extension.ts` and `src/webview-svelte/main.ts`. The host reaches `panel/ReviewPanel.ts`, `panel/html.ts`, `commands/dispatch.ts`, the protocol/result/review-operation/theme/validation helpers and strings. The UI reaches the real Svelte App, entry, transport and shared strings/validation. The production builder excludes source maps; instrumentation requires an explicit test-only transformation/source-map route, not an assumption that production bundles already map to original lines.

Keep a source-wide positive include such as `src/**/*.{ts,tsx,svelte}` so a new or unimported shipped runtime module cannot disappear from the denominator. Vitest's installed 4.1.12 coverage definitions say the default includes only imported files; relying on the default would inflate the result. Do not derive the entire denominator only from current bundle imports: intentional canonical `src/store/schema.ts` is currently unbundled but is executable foundation code and must remain covered/reported. Its future activation must not create an invisible coverage gap. Pure type-only contracts and `*.d.ts` have no executable lines; never invent hits for them.

The following existing files are a recorded legacy migration inventory, disconnected from both active entries at this revision:

- `src/webview/**` (old React application, components, index and API bridge).
- `src/services/CommentStore.ts`, `ExportService.ts`, `GitService.ts`, `RulesLoader.ts` (historical service implementations).

A temporary coverage exclusion for only that exact inventory is justified by their non-shipped status, not by low coverage. The architect's report says those files remain solely to support incremental migration and `src` is excluded from the VSIX. Avoid a broad future `src/services/**` exclusion: a newly added active service there must not be hidden. `src/shared/types.ts` contains legacy type declarations; it needs no artificial executable exclusion. Record the inventory in a small harness-owned configuration/list and assert the production host/UI import graph has no runtime edge into any excluded legacy path. Generate esbuild metafiles in a harness-owned read-only `write:false` graph check or consume a coordinated build-owner metafile. Assert excluded modules cannot enter any release bundle; fail if one does. New canonical source files not yet imported by tests stay included at zero.

### Thresholds

- Overall line coverage: **85%** across the full instrumentable active source denominator.
- Diff: **95%** lines for `src/diff/**` as a separate group.
- Export: **95%** lines for `src/export/**` as a separate group.
- Patch planning/execution/discard: **95%** lines for `src/git/patches/**`, from `docs/plans/git.md`'s exact planned paths `select.ts`, `format.ts`, `execute.ts`, `discard.ts`.
- Whole-file stage/unstage coverage must also be within a 95% staging budget. The Git plan currently places those methods in future `GitServiceImpl.ts`; include that actual implementation path when it exists, or coordinate an explicit `src/git/staging.ts` ownership boundary with the Git engineer. A patch-only glob cannot silently omit whole-file staging logic.

Use Vitest's real line thresholds with automatic threshold updates disabled; emit text, JSON, JSON-summary and lcov, and keep `reportOnFailure: true`. Verify global and group reports actually include matching files. An absent future diff/export/staging implementation is **not implemented**, not a 95% pass. A present executable file omitted from coverage is a denominator/instrumentation failure. Do not pad reports with synthetic source hits, use `skip`/`todo` as future-feature success, add coverage-ignore pragmas around hard branches, or replace missing gates with echo-only commands.

### Instrumenting the Svelte and host code honestly

Smallest preferred route: Vitest V8 coverage plus an audited, compatible official Svelte Vite transform, preserving compiler source maps. Existing `esbuild-svelte` belongs to the production esbuild pipeline; it is not itself the Vite transform required for Vitest to understand `.svelte`. Configure the Vite transform to compile the actual Svelte source, not re-created test markup. Include both App.svelte and main.ts even before component tests import them. Missing-transform failures or zero UI coverage remain visible.

A component browser project using the pinned Vitest Playwright browser provider can run the real App/main/transport and merge coverage in the same Vitest run as Node unit tests. Coordinate component-test ownership with slot 11; component coverage is supplemental and does not substitute for real VS Code flows. Alternatively use a supported DOM environment, with explicit browser resolution and real Svelte mount/unmount; source-map fidelity must be checked on a known uncovered App branch (connection failure/retry).

The host's extension/panel paths can be unit-tested through a bounded mock of the `vscode` interface to cover lifecycle branches, and separately exercised inside the official runner. Do not claim real-host coverage from mock invocation counts alone. If real extension/UI execution supplies additional coverage later, collect it from a test-only build mapped to the same commit/source text and merge Istanbul maps without double counting. Merely running the existing production bundle through Playwright currently supplies no source coverage. A first honest coverage run may fail the 85% gate; preserve it and report the actual uncovered modules to their owners rather than narrowing the denominator.

## Minimal official integration harness

Use `@vscode/test-electron` directly; `@vscode/test-cli` is optional and no second runner is needed solely for naming. A small outer `tests/integration/run.js` can call `downloadAndUnzipVSCode`/`runTests` with `extensionDevelopmentPath`, a compiled extension-test module `extensionTestsPath`, an optional explicit executable override, and the matrix version. A test module exporting asynchronous `run()` with Node assertions can start without adding Mocha; the official API permits a programmatic framework. Keep emitted integration code in a test-only ignored directory excluded from packaging.

The outer runner owns fresh task-specific user-data and empty extension directories, a disposable Git fixture, telemetry-off test-only profile settings and finite timeouts. Pass fixture/profile/extensions arguments; never attach to the user's editor or use its normal profile. Disable unrelated extensions, not sandbox/workspace-trust protections. Do not copy the documentation's optional `--disable-workspace-trust` example: project requirements are stricter. Test trusted and restricted states as separate explicit runs; normal trust UI actions belong to slot 11 and only after the isolated profile is verified.

Initial real tests should assert manifest identity/version floor, activate the built `sandeshbagmare.selfreview`, inspect the actual contributed command, open/close/reopen its panel and inspect host tab/lifecycle state. Note the 7c5ed38 activation callback does not await the async createOrShow call, so tests must await observed host state rather than treating executeCommand's return as proof that the webview is ready. Future backend tests must create neutral temp repositories with fixture-local Git identity/configuration, fixed timestamps, signing/hooks/external helpers disabled and no global/user configuration writes. No future-feature passing placeholders.

## UI handoff inspected

Read `T-UI-feasibility-report.md`, `ui-feasibility-20261129/probe.cjs`, `T-001-ui-report.md` and `T-001-ui-artifacts/run.cjs`. They establish a workable isolated Electron approach, but are local reconnaissance scripts, not portable project harnesses:

- They reference an absolute npm-cache Playwright path, local installed Code path, source worktree, temporary frozen build and artifact folders. Replace these with project-local dependencies, explicit parameters and task-owned temporary roots.
- The final candidate must be rebuilt from the tested commit and identified with bundle/lockfile hashes. Do not reuse a previously frozen dirty-source snapshot as new revision evidence.
- Preserve the proven ordinary Manage/Trust route, exact task-owned app.getPath(userData) check, real `vscode-webview:` frame discovery, connected/unavailable-capability state assertions, external CSS/CSP observations, actual close/reopen/reload and recorded unsigned-script rejection.
- Existing scripts contain hard-coded Control keyboard chords and some English/current-version labels. Slot 11 should provide platform-aware shortcuts and record language/window/theme assumptions, preserving failures across minimum/stable versions.
- Keep actual per-step screenshots, videos, traces, console data, runtime versions and failure artifacts. Never treat observer/preload failures as product passes. The feasibility script's heading-only check does not alone prove bootstrap, trust or a core review feature.
- There is no browser viewer yet; a real compiled-Svelte component harness is useful but cannot be labeled a passing loopback-viewer feature test.

Slot 11 owns `tests/ui/**` and screenshot/video inspection. Slot 10 owns integration runners/fixtures/coverage and coordinates shared launcher/package paths; do not simultaneously edit the same files.

## Owned changes after reviewed foundation handoff

- T-002: `vitest.config.*`/coverage config, `tests/integration/**`, reusable neutral `tests/fixtures/**`, harness-only checks under `scripts/`, `.github/workflows/**`, test-only ignore/output rules and a task report.
- Coordinate exclusive ownership of `package.json`/`package-lock.json`, formatter/linter scope and `.vscodeignore` with the architect before changes. Commit new harness dependencies only after the foundation package files are released.
- Slot 11: `tests/ui/**`, Playwright configuration/portable Electron launcher as agreed, actual flow recordings and inspection report.
- Feature owners: Git/diff/store/export implementations and their subsystem regression fixes. Testers report product defects and do not patch them.

## CI and command contract

Configure six OS/VS Code matrix cells: ubuntu/windows/macos and minimum 1.90.0/current-stable. Use exact foundation Node24.22.3, lockfile npm ci, strict checks, unit+coverage, official integration, real UI and audit where available; Ubuntu's GUI step uses xvfb. Preserve upload-on-failure artifacts and finite timeouts. A configured or pending matrix is not green platform evidence. The stable target resolves at execution and the actual downloaded version must be recorded.

Use separate check steps so a coverage failure cannot suppress all useful integration/UI evidence; still preserve the final failing gate. Implement scripts only when there is a real executable behind them. Missing performance/accessibility/full-feature security/docs-image flows should remain explicitly unavailable/failing until implemented; do not add no-op success scripts to satisfy a table. No source dependency installation, official runner execution, new coverage measurement or product UI run occurred in this preflight.

## Sources consulted

- Binding project `AGENTS.md`, `TESTING.md`, T-002 brief, architecture/Git plans and T-001 implementation/UI reports.
- Exact committed source and lockfile via `git show 7c5ed38:<path>`; installed Vitest4.1.12 coverage type definitions were read for version-specific include/threshold/reportOnFailure behavior.
- Official Vitest coverage guide: `https://vitest.dev/guide/coverage.html` (include unimported source explicitly; current guide is newer than the pinned project).
- Official VS Code extension testing guide: `https://code.visualstudio.com/api/working-with-extensions/testing-extension` (runTests, launch/version options, programmatic runner, isolated trust cases).
- Microsoft vscode-test README: `https://github.com/microsoft/vscode-test/blob/main/README.md` (explicit executable/version and launch arguments).
- Official Svelte testing guide: `https://svelte.dev/docs/svelte/testing` (real component and end-to-end testing boundaries).


## Accepted manager ruling and final owned-path plan

Manager handoff recorded 2026-11-29. This section settles the preflight's staging/absent-feature questions and governs T-002 implementation. Foundation candidate `d4c78c0` is under scoped review and two-version UI verification; no source work starts until the manager supplies the reviewed integrated base and task worktree.

### Binding coverage policy

1. Explicitly include all active `src` TypeScript/Svelte runtime source, including unimported canonical schema. Exclude only the enumerated historical migration files listed above and declaration-only/generated/vendor code; protect the migration inventory with a production import-graph guard. A new service or component cannot inherit a broad directory exclusion.
2. Enforce 85% overall line coverage on that denominator. Enforce separate 95% line budgets for present diff, staging and export implementations. Report branches without replacing these line gates or automatically lowering thresholds.
3. The default staging critical set includes `src/git/GitServiceImpl.ts` when present, alongside `src/git/patches/**`. If the Git owner cleanly splits **all** whole-file staging and unstaging into separate scoped modules, record every resulting path in the coverage manifest and apply the same 95% budget there. A partial split cannot remove uncovered staging methods from the gate.
4. Any present critical implementation missing from the coverage map is a failing instrumentation/scope check; covered present implementations below 95% also fail. Zero test imports never excuse omission.
5. An absent later-task diff/staging/export implementation is reported **NotImplemented**, never ?95% verified.? Mere absence must not deadlock the current T-002 harness/CI. This is a distinction between current-source coverage and feature/release completeness: the release gate and feature ledger remain failing/incomplete until the real implementation and its evidence exist. No fake successful future-feature tests, placeholder percentages or no-op scripts are added.
6. Keep gate outcomes explicit: `Passed` (present, measured, threshold met), `BelowThreshold`, `MissingCoverage`, and `NotImplemented`. The last is informational for the current-source critical coverage command, and incomplete for feature/release readiness. All other coverage failures remain nonzero and visible.

### Final implementation ownership

| Owned path | Deliverable and boundary |
| --- | --- |
| `vitest.config.mts` | Version-compatible Node/component test configuration, explicit coverage include/exclude, real source-map-aware Svelte transformation and machine/text reports. No product behavior changes. |
| `tests/coverage-scope.json` | Auditable exact legacy exclusions and critical source scopes, including the default GitServiceImpl staging rule. Shared by coverage and graph guards; no generated passing data. |
| `scripts/check-coverage.js` | Validate coverage-map completeness and current-source budgets; emit explicit absent-feature status without inventing coverage or passing a release gate. |
| `scripts/check-source-graph.js` | Build/read production import graph without shipping a test bundle; fail if an enumerated legacy exclusion becomes runtime-reachable. Coordinate esbuild metadata access with build owner; no blind reconstruction of active entries. |
| `tests/unit/coverage-harness.test.ts` | Small real tests of denominator/critical-set guard behavior, including an unimported active file, missing coverage entry, below-budget file, absent future scope, and excluded legacy source unexpectedly entering a production graph. |
| `tests/integration/**` | Official outer runner and extension-host test entry/suites; compile only test output into an ignored test directory, use isolated profiles and real built extension/public commands. |
| `tests/fixtures/**` | Reusable neutral fixture helpers/data only; subsystem-specific Git/diff/store fixtures remain assigned to their owners where they overlap. |
| `.github/workflows/**` | Windows/macOS/Linux ? minimum/stable VS Code matrix, exact foundation Node patch, finite checks and retained artifacts; no claim that configuration equals executed evidence. |
| `docs/testing/**` and `docs/reports/T-002-harness-report.md` | Reproduction instructions, exact tested source/runtime/lockfile evidence, real failures and unresolved gates. Manager alone edits FEATURES/TASKS/STATUS. |

Exclusive coordinated package/configuration handoff from the architect is required for `package.json`, `package-lock.json`, `.gitignore`, `.vscodeignore` and linter/formatter scopes so harness configs, source maps, emitted test code and reports are checked correctly and excluded from the VSIX. Select and pin only the dependencies that the actual harness needs; run audited lockfile installation after the manager's handoff, not during this wait.

Slot 11 retains `tests/ui/**`, real Electron/browser flow code, portable UI launch parameters, Playwright UI configuration as coordinated, screenshots/videos and visual inspection. Slot 10 may consume that handoff and coordinate package commands but will not edit its moving UI files. Product fixes go back to the architect or feature owner. No source changes, dependency changes, additional package exploration or execution claims accompany this ruling update.

Status: **preflight accepted; final path plan ready; waiting for manager worktree/base handoff**. Preserve the original preflight findings as evidence; re-read only final source files changed by the foundation fix/review when the handoff arrives.
