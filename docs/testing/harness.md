# Reproducible current-source checks

Use the exact Node version in `.node-version` and npm 11.20.0, then run
`npm ci --no-fund`. These commands test the current foundation; they do not
represent completed review features or release approval.

| Command                    | Evidence                                                                                                  |
| -------------------------- | --------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`        | Strict host, test, configuration and Svelte checks                                                        |
| `npm run lint`             | Source and harness lint                                                                                   |
| `npm run format:check`     | Non-mutating source/configuration formatting check                                                        |
| `npm test`                 | Deterministic Node unit and harness-boundary tests                                                        |
| `npm run test:coverage`    | Node plus real Chromium component coverage, text/JSON/lcov reports and completeness/critical-budget gates |
| `npm run check:graph`      | Actual production entry graphs; excluded historical migration code must remain unreachable                |
| `npm run check:bundle`     | Production bundle size budgets after a fresh build                                                        |
| `npm run test:integration` | Fresh production build and real native VS Code extension-host protocol                                    |
| `npm run test:ui:helpers`  | Executable launch/version/isolation boundary tests                                                        |
| `npm run test:ui`          | Fresh production build and real VS Code UI flow with screenshots, trace and video                         |
| `npm audit`                | Full production and development dependency audit                                                          |

Install the pinned test browser with `npx --no-install playwright install chromium`.
Linux GUI runs need an X server, such as `xvfb-run -a npm run test:integration`.
The harness keeps the Chromium and Electron sandboxes enabled. On GitHub-hosted
Linux x64 jobs, `tests/ci/linux-sandbox.mjs setup` resolves the pinned installed
headless shell and loads a root-owned AppArmor `userns` allowance attached only
to its canonical executable path. It follows Chromium's documented
[per-executable setup](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md)
without changing global namespace restrictions or profiling VS Code. Unknown
policy, parser incompatibility and unsafe paths fail with retained diagnostics.
Before/after policy and bounded kernel audit records, plus coverage/native/UI
`DEBUG=pw:browser` launch logs, are retained in `.test-out/diagnostics/` even on
failure; the original check exit codes remain gates. The generic Electron launch
failures retain their own stderr evidence. Before native tests, Linux CI uses the
unchanged official resolver to acquire the exact requested VS Code, validates its
adjacent single-link `chrome-sandbox` on a setuid-capable mount, then sets only
that helper to root:root mode 4755 as documented by VS Code. Hashes and file
identity must survive, global policy stays unchanged, and the validated Code
path alone is appended to the owned GitHub environment file. Setup records
official acquisition; later child reports truthfully record a provided executable
and still check the actual running version. Other hosts must provide working
sandbox support; security-disabling switches are never a fallback.

## Coverage scope

Coverage explicitly includes canonical `.ts`, `.tsx`, `.mts`, `.cts` and Svelte
runtime source, even when a test does not import a file. The independent source
enumerator supplies the actual collection include list. Declaration forms
`.d.ts`/`.d.mts`/`.d.cts`, emitted type/comment-only modules and the exact retired
migration inventory are exempt. Authored `.js`/`.jsx`/`.mjs`/`.cjs` under `src`
are unsupported by the strict TypeScript policy: enumeration and the real
production-graph check explicitly reject them. Authored runtime outside canonical
`src` is also rejected in production graphs; dependency inputs are not counted.
Overall line coverage must reach 85%.
`tests/coverage-scope.json` records the exact disconnected migration files and
the 95% diff, staging and export scopes. The default staging budget also covers
the extension-independent `src/git/GitServiceImpl` module family, including whole-file stage/unstage. If those methods
move, update the manifest to cover every actual staging implementation.

`scripts/check-coverage.js` independently enumerates executable source and rejects
missing coverage entries. Type-only declarations have no executable denominator.
Any present critical implementation must have coverage and reach its budget.
Absent future implementations are reported `NotImplemented`; this permits checks
of current source but never verifies a feature or opens the release gate.

Coverage is mapped to the actual Svelte source through the version-compatible
official Svelte transform. Typed MTS/CTS modules use the pinned esbuild transform
with source maps in the test pipeline. Actual typed module imports and real
strict-TypeScript/esbuild-graph regressions protect those suffix boundaries.
Chromium component tests supplement the Node suite;
they cannot replace actual extension-host or VS Code UI tests. Reports are kept
under `coverage/`, including `gate.json` and the raw Istanbul map. A failing test,
threshold or missing-source check remains a nonzero command result.

## External fixture resource policy

The Node project uses at most two workers and runs before the Chromium component
project in a separate scheduling group, as required for their different worker
limits by the pinned test runner. Only the three real-Git fixture tests
have a 15-second external-I/O lifecycle deadline; their six actual subprocesses
were independently observed at 3.05-5.105 seconds, and the retained failed suite
exceeded the previous 5-second default. These observations establish timing
variance, not a proven CPU cause. Pure-unit defaults, per-command bounds, product
and UI latency budgets, assertions and coverage thresholds are unchanged. Fresh
configured-default validation is required after this policy change; an earlier
passing diagnostic with a CLI override is not credited as that validation.

## Real extension-host runs

Set `VSCODE_VERSION` to `1.90.0` or `stable`. Stable resolves an exact release
through the official release service and fails closed on lookup failure. The
actual running version is checked. To reuse a known executable, also set
`VSCODE_EXECUTABLE_PATH`; its real version must match the target.

The pinned `@vscode/test-electron` package supplies the official download and
executable-resolution APIs. Its `runTests` helper injects sandbox and trust
disabling flags, so this project does not execute that helper. Instead Playwright
launches the official VS Code executable with the documented
`--extensionDevelopmentPath` and `--extensionTestsPath` protocol. VS Code itself
loads the compiled test entry and reports its assertions.

Each run creates its own temporary fixture, user-data directory and empty
extension directory. Git fixtures ignore inherited Git configuration, hooks,
signing and credential helpers. The launcher first grants trust through normal
UI in that isolated fixture/profile, then starts the extension-test protocol with
the same profile. If native test mode re-enters Restricted Mode, the launcher
uses its normal status-bar Manage/Trust UI again and waits for the real host
trust signal. The test process waits until actual main-process arguments,
profile and renderer sandbox evidence have been checked. The suite confirms
actual host trust before activating the extension and exercising public commands
and webview tab lifecycle. No owner workspace/profile or global trust setting is
changed. Successful temporary roots are removed; failures retain their fixture
for diagnosis. Setup/runtime/compile failures receive a failed result; retained
owned roots are identified. Cleanup failures remain failures and preserve the
original error alongside secondary cleanup/reporting errors. The neutral
`native-extensionTestsPath-protocol` mechanism describes execution; the runtime's
`executableSource` separately identifies supplied or downloaded executables.

Integration artifacts use unique run directories below
`tests/integration/artifacts/<run-id>/<os>/<requested-version>/extension-host/`;
UI artifacts default to the UI runner's documented artifact path. The optional
`SELFREVIEW_ARTIFACTS_DIR` selects an artifact base. The integration launcher also
accepts the same validated CLI version/executable/artifact options as the UI
runner; unknown arguments fail before fixture creation. `CI=true`, `CI=1` or
`--require-clean` requires a clean exact source checkout. Keep logs,
results and failed attempts when retrying. Final verification must identify the
tested commit, clean/dirty state, runtime and lockfile/bundle hashes.

## CI and release distinction

The workflow defines Windows, macOS and Linux against minimum and current stable
VS Code. It runs current-source checks and retains reports on failure. A configured
matrix is not executed platform evidence. Local Windows passes do not prove the
macOS/Linux cells, and sandbox/trust failures must not be hidden by bypass flags.

Performance, complete accessibility/manual screen-reader checks, browser-viewer
features, provider flows, documentation demos and all-feature regression remain
their later tasks. There are no success placeholders for those future gates.
Release approval still requires the complete feature ledger and required human
visual baselines.
