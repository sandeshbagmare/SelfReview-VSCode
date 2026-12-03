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

### Additional descriptor coverage and current checks

An additional real-process test holds the old active file open across a save attempt. It permits only two explicitly checked safe outcomes: a typed refusal before either active/recovery changes, with subsequent descriptor writes still reaching the active path; or, if the operation reaches the recovery window, retention of the exact externally written old-inode bytes plus a non-retryable uncertain result. No successful acknowledgement after that late edit is accepted. It uses real descriptors and the existing IPC barrier, not a native/filesystem mock.

The initial new test incorrectly assumed every platform would reach the recovery barrier. `04-safe-write-descriptor-red-01` timed out on that assumption; `04-safe-write-descriptor-order-diagnostic-01` proved a result arrived first. These are retained harness failures, **not additional behavioral RED evidence**. The corrected test asserts refusal, exact unchanged active/recovery bytes and continued external descriptor visibility when that result arrives. No timeout was raised and none of the original six cases or assertions was weakened.

`04-safe-write-descriptor-confinement-01` completed all **7 cases: 2 original behavioral failures / 5 passes, zero skipped tests**, exit 1 and no tracked-input drift. On this Windows run the new case passed via the safe-refusal branch, not the post-move retention branch; Linux/Darwin and the new native implementation are not verified by it. Initial test snapshots are preserved outside the checkout under `evidence/execution-20261204/`: version 1 was reconstructed and checked against the receipt's exact SHA-256 `152658f8874cb6294f54d2c8d01f5f70f39c09a7fb6d71db8424f1b45690e093`; version 2 was directly copied with SHA-256 `9439a3f873af333729ee577fbfb1e0a106622845da9ac20678a1655b2f8f541b`. The original failing receipts remain intact.

The native capability author subsequently delivered the additive, unbuilt candidate in [the native source handoff](T-006-native-safe-write-author-20261204.md), checkpointed unchanged at `5d6058e4c558e1fa107de0f8533b62fc22426198`. The [independent source review](T-006-native-safe-write-independent-review-20261204.md) is **BLOCK** on an unchecked identity getter's foreign native receiver, with separate bootstrap/cross-environment restrictions. Actual-addon receiver regression tests are prepared but unexecuted pending a real build; wrapper checks cannot close this defect. Its journal/persistence protocol is still BLOCK; `FilePersistence` is not routed to the new primitives.

Current tester-owned working-byte SHA-256:

- `tests/unit/comments/process-boundaries.test.ts`: `1bc8e3f2e46c8963693122aad8649d56ec86ba24e805b80323d35c6d7884902a`.
- `tests/fixtures/comments-store-process.ts`: `d70d3be540e363930df3b0d0bb4d1fcdf79fad7828a1cb5bfdbe515636dafba6`.
- `tests/unit/comments/native-safe-writes-wrapper.test.ts`: `f1363981181742e94e34dbf64ec5b46994b3934da0f877c9ab158d552d6e979f`.

The new descriptor test now reuses the same `resultPromise` after its barrier/result race. Registering a second waiter could otherwise let the losing first waiter consume the only result and cause a harness timeout on the checkpoint branch. The earlier Windows-refusal version is preserved as `process-boundaries-refusal-v3.test.ts`, exact SHA-256 `8755e4a30f6b5a07687328dca985d5a72f56f1ca57ae33fa8834017dda62209b`. No original assertion or timeout changed. Formatting also collapsed only the fixture's existing string-union type, with no runtime/IPC change; the first format failure remains recorded in `04-safe-write-format-01`.

`04-native-wrapper-contract-01` passed **9/9** tests of the TypeScript Promise/error/identity/loader wrapper. These deliberately isolate the compiled wrapper in a VM with controlled fake binding returns; they verify exact bigint forwarding, read-only wrapper shape, missing capability refusal, forged-target rejection, error uncertainty and binding reuse. **They are not C++ compilation, native syscall, filesystem-race, crash, durability or editor evidence.** The actual native binary is never loaded by these tests.

`04-native-wrapper-typecheck-02` passed both host/test TypeScript projects and Svelte checks with zero diagnostics; `04-native-wrapper-lint-02` passed repository ESLint. The earlier candidate-only typecheck/lint runs also passed. All receipts retain the pinned runtime/lock and no tracked-input drift; their inputs include the frozen new source bytes. No native build, full-suite/coverage acceptance, six-cell redesign run, package or publication is claimed.

Final current-source check `04-store-current-contracts-03` ran all seven real-process and nine wrapper cases together: **2 original behavioral failures / 14 passes, zero skips**, exit 1 with no tracked-input drift. The new descriptor case still passes through the Windows pre-mutation refusal branch. `04-safe-write-format-02`, `04-safe-write-typecheck-04` and `04-safe-write-lint-04` pass. The typecheck receipt records one concurrent change: creation of the independent container-review **Markdown report**; no source/test/config input changed. Format and lint receipts report no input drift. The actual native receiver tests are not included in that 16-case run.

Full-suite attempt `04-native-wrapper-unit-full-01` was interrupted by the outer tool transport's 120-second limit (exit 143) before the unchanged runner's buffered output/completion receipt was written. Only pre-input/runtime-probe records exist; the explicit `transport-interruption.json` marks **incomplete/unknown, not pass or a native behavioral RED**. Recovery inspection found no matching canonical runner or worktree Vitest process; unrelated processes were untouched. No test/job timeout was increased, no larger-timeout replay was started, and no suite totals are inferred.

### Required next transition

Independently review the preserve-before-publish native capability and crash journal specification; resolve all safety ambiguities before production writes. Then implement only against the retained behavioral REDs, keep the old interruption assertions, and obtain independent source/native/real-UI evidence before accepting the fix. The focused scope remains unchanged; no feature is newly Verified and no release action is authorized by this report.
