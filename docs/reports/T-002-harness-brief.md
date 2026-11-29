# T-002: Four-layer test harness and CI

Read AGENTS.md and TESTING.md in the planning workspace as binding requirements. Task authority is TASKS.md T-002. Execute only after reviewed foundation integration.

## Deliverable

A reproducible unit/coverage, official extension-host, real Electron/browser UI harness and Windows/macOS/Linux minimum 1.90.0/current-stable CI matrix on exact Node24 patch from foundation. Test actual product boundaries, not source-string-only placeholder assertions. Keep failure evidence.

## Owned paths

Harness configs; .github/workflows; tests/integration; tests/fixtures; coverage configuration. Coordinate package.json/lockfile handoff from architect. Unit fixtures specific to Git/diff/store remain delegated to their feature owners. UI tester owns tests/ui and real screenshot/video flows. No product code fixes: report defects to architect/feature owner.

## Checks

Implement TESTING.md script contracts with real executables only; do not add passing placeholders for future features. Coverage includes every shipped TS/Svelte module, including unimported modules, with 85% overall and 95% individual diff/staging/export budgets. Do not weaken thresholds/exclusions to manufacture green. Expose incomplete coverage as a real gate.

Run npm ci, strict checks/build/unit/coverage, official extension host tests and installed runtime path under isolated profiles. Linux CI uses xvfb. Save artifacts on success/failure. Current UI tester established installed Code1.148.0 + Playwright Electron can launch without sandbox changes. A configured matrix is not executed platform evidence.

Report exact commits/commands/outputs/coverage/findings, no secrets, at T-002-harness-report.md. Commit only task changes; no publishing.

## Proven Windows UI route

Read docs/reports/T-UI-feasibility-report.md and ui-feasibility-20261129/probe.cjs for a working Playwright Electron approach. Installed Code1.148.0 and official signedCode1.90.0 both launch with sandbox unchanged. Use isolated user-data/extensions and fixtures only. Verify Electron app.getPath(userData) before normal Manage?Trust action; never bypass workspace trust or change global settings. Native CUA helper remains unavailable, which is a separate tooling issue, not a blocker to direct Electron. UI tester owns porting/retesting tests/ui after final foundation revision.
