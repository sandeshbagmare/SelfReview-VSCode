# T-026 — package-branch preflight

- Date: 2026-12-02
- Branch: `feature/T-026-package`
- Commit: `42312ae1d51a1aa12955c715bc28d79dbae1a1a3`
- Tree: `a9bb6bb207378dfc25f4a01a1c192902fdf5c735`
  Status: **No-go. This is package-branch preflight evidence, not scoped product acceptance or release approval.**

## Exact inputs

- Manifest version: `0.1.3` (not `1.0.0`).
- Package lock SHA-256: `8f99e7e1f656c24387f03cc2a0afd30fa357e072a54f49a17cbcf3569ea99f00`.
- Toolchain: Node `24.22.3`, npm `11.20.0`.
- Production bundle SHA-256 after build: `0746a20eab0bc5f2c0bffa75cf4f5ab4781b14b21ffa8c7f5b4caf9199770adb`.
- Source status was clean before and after checks. Generated installs, coverage and native artifacts are ignored local files.

## Results

| Check                                                                      | Result                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci --no-audit --no-fund`                                              | PASS; npm did not run the unapproved `@vscode/vsce-sign` and `esbuild` install scripts.                                                                                                                                            |
| `npm run typecheck`                                                        | PASS; TypeScript and Svelte check report zero diagnostics.                                                                                                                                                                         |
| `npm run lint`                                                             | PASS.                                                                                                                                                                                                                              |
| `npm run format:check`                                                     | PASS.                                                                                                                                                                                                                              |
| `npm run build`                                                            | PASS; bundle hash above.                                                                                                                                                                                                           |
| `npm run test:unit -- --maxWorkers=1 --no-file-parallelism --reporter=dot` | PASS; 15 files, 272 tests.                                                                                                                                                                                                         |
| `npm run test:coverage`                                                    | PASS for the current source gate; 16 files, 273 tests; 91.87% lines overall against 85%. Diff, staging and export are explicitly `NotImplemented`, so their 95% scope gates are not met.                                           |
| `npm run test:integration` with `--vscode-version stable`                  | PASS on official VS Code `1.148.0`, Windows x64; source and lock/bundle hashes remained stable. Native evidence checks fixture trust, activation, command, webview open/reuse, disposal and reopen only.                           |
| `npm run test:integration -- --vscode-version 1.90.0`                      | PASS on official VS Code `1.90.0`, Windows x64; same limited foundation checks.                                                                                                                                                    |
| `npm audit --audit-level=low`                                              | **FAIL**; one Critical `cross-spawn` vulnerability, installed `7.0.6`, advisory range `>=7.0.0 <7.1.0`, Windows batch-file command injection. `npm audit` reports a fix is available. No dependency or lockfile changes were made. |

The fresh `npm audit --json` rerun exited `1`; its raw output is retained at [T-026 audit evidence](T-026-artifacts/npm-audit.json), SHA-256 `a1d4e81647451718ba814dae75287da42bfa51152746d53997882ab5995a64b2`. It records the Critical severity, advisory URL/range, affected installed range and `fixAvailable: true`. The retained [`npm explain cross-spawn`](T-026-artifacts/npm-explain-cross-spawn.txt) output (SHA-256 `2a17f022c3cc4e6e43b3636fe56ba5f5f7e20b3247443bee5320e1fe7b79d31b`) confirms the ESLint development-dependency chain.

Native result JSON files:

- Stable run `2026-12-02T06-03-14-116Z-5f9d9827`; `tests/integration/artifacts/2026-12-02T06-03-14-116Z-5f9d9827/win32/stable/extension-host/result.json`; SHA-256 `98aa58611a0cbd0a0488d531be051ed6fe03827e905e9a518b6eee1e57d4ea5f`.
- Minimum run `2026-12-02T06-06-19-381Z-7f65a6b3`; `tests/integration/artifacts/2026-12-02T06-06-19-381Z-7f65a6b3/win32/1.90.0/extension-host/result.json`; SHA-256 `7a53f5bf00adecbb65b2591d8dfc1f781b11a686af49e4053d230342811d84d4`.

An earlier stable run (`2026-12-02T05-53-59-562Z-8bc60856`, result SHA-256 `873906c006e07af131e52ecf880146ab3f316c0e787293391e23ec58f446f8e0`) resolved the same VS Code build but used orchestration Node `26.13.1`; it is retained and explicitly not counted as pinned-toolchain evidence. The later rerun above used Node `24.22.3`.

## Initial pre-remediation release blockers (at commit `42312ae`)

1. This branch is not the release candidate: its manifest remains `0.1.3`; the scoped Git diff and selected-line comment create/show/persist/reload flow is not integrated or verified here. The remote has no T-006 integration branch, and this branch has not produced a 1.0.0 artifact.
2. At this pre-remediation commit, the package audit had a Critical dependency vulnerability; it was fixed in candidate `4f555df` and passed all six CI cells as recorded in the follow-up below.
3. The local preflight runs listed above are Windows-only and do not themselves supply cross-platform product evidence. Later six-cell CI passed against the package-branch candidate, but this branch still does not exercise the scoped comment behavior; scoped product acceptance remains open.
4. GitHub's public API currently returns no open PRs or releases; `git ls-remote` finds no `v1.0.0` tag or T-006 integration branch, and no VSIX exists in this worktree. No package, final PR or marketplace publication is authorized while `STATUS.md` remains No-go.

## Existing Marketplace listing comparison

The public listing at <https://marketplace.visualstudio.com/items?itemName=SandeshBagmare.selfreview> was inspected on 2026-12-02. Its text advertises broad diff/syntax features, threaded/reply/resolve comments, activity and summary views, commit history, GPT/Claude/Ollama automated review, provider credential commands, exports, and installation guidance naming `selfreview-0.2.0.vsix`. These claims exceed the focused 1.0.0 scope and include model providers/credential commands that are explicitly disallowed. The checked manifest is currently `0.1.3`, and this branch is not a release candidate. Do not carry the listing text, versioned install example or unsupported claims into new 1.0.0 README/listing/release assets; slot 12 must describe the verified focused scope and explicitly identify the omitted advertised capabilities before Go. No public listing was changed.

The passing foundation checks are useful preflight evidence only. They do not move T-006, scoped features or T-026 to Verified.

## Security remediation follow-up (six-cell CI passed)

On the package branch after preflight, pinned Node `24.22.3` / npm `11.20.0` ran `npm audit fix --package-lock-only --ignore-scripts --no-fund` without `--force`. The lockfile diff changes only the `node_modules/cross-spawn` record from `7.0.6` to `7.1.2`; `package.json` is unchanged. A fresh `npm ci --no-fund` installed 344 packages and reported zero vulnerabilities. npm declined the unreviewed optional install scripts for `@vscode/vsce-sign` and `esbuild`; no script approvals or execution-policy changes were made.

Post-remediation verification on the working-tree candidate:

| Check                                                                      | Result                                                                                                                                                                                                                         |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm audit --json`                                                         | Exit 0; 0 vulnerabilities. Raw JSON: [`npm-audit-fixed.json`](T-026-artifacts/npm-audit-fixed.json), SHA-256 `d65c1805f11e70164ef31131713e1007ce12ccfcf02fedab70f604cd43a94a0a`.                                               |
| `npm explain cross-spawn`                                                  | Resolves `cross-spawn@7.1.2` through ESLint. Raw output: [`npm-explain-cross-spawn-fixed.txt`](T-026-artifacts/npm-explain-cross-spawn-fixed.txt), SHA-256 `a19796fae7ffeb5167e486d46b6737a05c8f43dcaf4dc1b481dec2da01e40d78`. |
| Package-lock SHA-256                                                       | `f20d0074eda585598ad9c5d457ffeddaa9e7a265e841363aa99bd1cb6a562904`.                                                                                                                                                            |
| `npm run typecheck`, `npm run lint`, `npm run format:check`                | PASS; Svelte and TypeScript report zero diagnostics.                                                                                                                                                                           |
| `npm run test:unit -- --maxWorkers=1 --no-file-parallelism --reporter=dot` | PASS; 15 files, 272 tests.                                                                                                                                                                                                     |
| `npm run test:coverage`                                                    | PASS overall: 91.87% lines (486/529) vs 85%. Diff, staging and export remain `NotImplemented`; their 95% gates are not met.                                                                                                    |
| `npm run build`                                                            | PASS.                                                                                                                                                                                                                          |

This remediation is not release acceptance: local checks used the Windows package worktree and the manifest remains `0.1.3`; no focused diff/comment implementation is present here. The earlier six-cell workflow for `d0bb091d6ae09d5bc59fc84332f6b231e8c62302` failed at dependency audit in all six cells. The lock-only candidate was committed as `4f555df5bdba159304bb15fb3f7152ca114c3491`, with package-lock SHA-256 `f20d0074eda585598ad9c5d457ffeddaa9e7a265e841363aa99bd1cb6a562904`, then passed all six Windows/macOS/Linux × VS Code minimum/stable cells in [CI run 46840229692](https://github.com/sandeshbagmare/SelfReview-VSCode/actions/runs/46840229692), including dependency audit on every cell. This closes SEC-002 for that exact candidate. The earlier audit JSON remains historical evidence for the vulnerable pre-remediation lockfile; do not interpret it as the current candidate audit. Product acceptance, 1.0.0 packaging and release gates remain open.
