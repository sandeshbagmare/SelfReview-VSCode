# T-006 safe-write regression evidence

Status: **RED; not accepted; release No-go.** Report date: December 4, 2026. The raw command receipts below use their recorded UTC timestamps on December 3; identifiers and timestamps have not been rewritten.

## Exact source and ownership

- Base candidate: `80f573d63c4ec4a91398298b88569380ae59e564`.
- Isolated branch: `feature/T-006-safe-write-20261203`.
- Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-006-safe-write-20261203`.
- Test-only commit: `0ad878fbcd75817a774ca39d80168b1749d71b60` (`test(store): reject destructive final-window saves`).
- No production source, manifest, lockfile, timeout, threshold or acceptance rule changed in that commit. No push or publication was performed.

The test author is not the production-fix author or its independent approver. The owner selected native safe-write redesign rather than weakening the data-loss gate.

## Behavioral defect and changes

The old final-window test explicitly accepted a successful save that erased a noncooperating editor's exact raw bytes. It is now strict: after a controlled external edit immediately before the active-file rename, the Store must preserve those bytes at the active path, return `revisionConflict`, and leave recovery unchanged.

A second real-process case pauses immediately before recovery replacement, after the candidate active file is already visible. An external recovery edit must survive exactly; the Store must not acknowledge the partial commit as accepted, and must retain explicit `store.commitUncertain` state. The fixture forwards real filesystem operations and introduces only IPC barriers; no filesystem effects are mocked away.

Changed test paths and SHA-256:

- `tests/unit/comments/process-boundaries.test.ts`: `372b66f854ece0e81027d4d91f6671a6ce1d9b7459888ca6a695c0279812fd84`.
- `tests/fixtures/comments-store-process.ts`: `dfe3ec6177b01ea347f35e21f82fa75986c1b3a89d35c45700fd1a933add8666`.

Unchanged production SHA-256:

- `src/store/persistence.ts`: `e87be3d7515950460382cf012e750620a469ee45c336099b79828580e43d0243`.
- `src/panel/storeAccess.ts`: `46aa9fdfaddd33d4b74833a76595ba19ca1821ef01d8568b48f019ef27749c6a`.
- `native/store-cleanup/store_cleanup.cc`: `1cd20793b8229141573c92dbb9d9334995491df34fb6052452aba0b0b7d9ab9a`.

## Executed checks

All canonical runner records are under `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/`; these are retained local evidence locations, not portable repository links.

| Run                                  | Result                                                                                                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `03-safe-write-deps-01`              | Clean pinned install, exit 0; 356 packages audited, zero findings; npm reported two install-script approvals not yet recorded. Lock unchanged.                                  |
| `03-safe-write-final-window-red-01`  | One selected behavioral failure on exact external-byte equality; four cases not selected by the explicit filter. Not suite acceptance.                                          |
| `03-safe-write-process-suite-red-01` | Complete five-case file: one expected behavioral failure / four passes, no skipped tests.                                                                                       |
| `03-safe-write-both-windows-red-01`  | Complete six-case file: two expected behavioral failures / four passes, no skipped tests. Active and recovery external bytes were both replaced by the stale candidate. Exit 1. |

Pinned runtime: Node `v24.22.3`, npm `11.20.0`, Windows x64. Lockfile SHA-256: `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993`. All runner receipts report no tracked-input changes during execution. `git diff --check` passed before the test commit.

Not run for the redesign: production build, full unit suite, coverage, lint/typecheck, new native code, official-host tests, real UI, packaging or distribution installs. No local C/C++ compiler/Windows SDK was found by the scoped toolchain probe; native behavior will require a vetted compiler or the existing CI builders, not a mock substitute.

## Existing CI truth, not redesign evidence

Run `47158405219` is terminal **cancelled**, bound to preceding candidate `80f573d`. Five cells passed. The macOS/stable cell passed its native extension-host protocol, then was cancelled during Actual VS Code UI at the job's existing bound. Its artifact contains the live comment-posted screenshot, but not the reopen/reload completion screenshots; that narrows the observed stage, not the root cause. No unchanged rerun or timeout increase was performed.

Raw run JSON, macOS/stable artifacts and job log were retained under `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261203/ci-47158405219/`. The five passing cells do not constitute a complete matrix or validate this redesign.

## Next gate

Independently review the preserve-before-publish native capability and crash journal specification; resolve all safety ambiguities before production writes. Then implement only against the retained behavioral REDs, keep the old interruption assertions, and obtain independent source/native/real-UI evidence before accepting the fix. The focused scope remains unchanged; no feature is newly Verified and no release action is authorized by this report.
