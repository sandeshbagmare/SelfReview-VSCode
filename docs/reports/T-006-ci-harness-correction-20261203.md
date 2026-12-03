# T-006 CI harness correction — 2026-12-03

## Candidate and review

- Worktree: `T-006-core-20261202`
- Branch: `feature/T-006-core-20261202`
- Code commit: `da8165bb3987678d0274fe44aee6aad358836ae9` — `test(harness): correct generated artifact and comment selectors`
- Scope: test harness and UI assertions only; no product source, acceptance criteria, coverage threshold, or timeout changed.
- Independent source review: PASS, no concrete findings, limited to the five changed harness/test files.
- Reviewed-file SHA-256: `tests/integration/run.js` `0981070B28F843ABE8A461EB825B42979FBAB622AD8E5F53D24A66645C9CCE9A`; `tests/integration/reporting.js` `2EAD54DC511AFADD5F3F461EB4D42DFB6788D66562B123E6BA9011BE030D0AE8`; `tests/ui/run.mjs` `6BCE14A161F16848B4581FCFD6C2CFC8C855692AE2B1183241F69395E850FCB9`; `tests/ui/comment-flow.mjs` `9C5335016C32A560EE4AC9F76798BF87D5564792D409CA03CB71D40A917B4CA8`; `tests/unit/integration-reporting.test.ts` `1F38A5AD598B307CB9C1C9441880CE61AB744AC7CBD838730B466E0F453919CA`.

## Root cause and correction

The six-cell run [46998675808](https://github.com/sandeshbagmare/SelfReview-VSCode/actions/runs/46998675808) exposed two repeated harness failures:

1. All six actual extension-host suites reported `host.status: passed` with every required host check. The outer integration runner then failed its final clean-source check because native compilation produced `?? native/prebuilds/`. The entry check already excluded generated native output, but the exit check did not.
2. All six live UI runs reached comment creation and rendered the new comment. The same body correctly appeared once inline and once in the Comments region, so a document-wide strict Playwright text locator failed on two matches.

The integration runner now requests individual untracked paths and filters only the exact generated platform binary at both entry and exit. Its unit regression test confirms tracked modifications and unrelated untracked files remain visible. UI source-clean checks use the same exact binary path rather than hiding the whole prebuild directory. Comment assertions independently require one visible body in the accessible Comments region and one inline `note`.

## Verification

Pinned Node 24.22.3 / npm 11.20.0:

- `tests/unit/integration-reporting.test.ts`: 13/13 passed.
- `npm run typecheck`: passed; Svelte reported 0 errors and 0 warnings.
- `npm run lint`: passed.
- Prettier check on all five changed files: passed.
- Node syntax checks on the changed JavaScript modules and `git diff --check`: passed.
- Independent review: PASS.

The full local unit suite was also run serially: 660 passed, 23 failed in four native-dependent files because the native cleanup addon is not built in this local checkout (`store.nativeCleanupUnavailable`; dependent comment-capture tests consequently report `store.commitUncertain`). These failures are preserved and are not counted as a pass. The prior CI run's six unit gates passed, but the new commit still requires a fresh full matrix.

## Disposition

This corrects CI harness false negatives; it is not product-feature or release acceptance. The new six-cell CI result is pending push. T-006 remains unverified until the real diff/comment workflow and all required gates pass.
