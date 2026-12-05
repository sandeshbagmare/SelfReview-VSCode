# T-029 depth-10 native read-lineage protection pair

Date: December 5, 2026. **Authored, unexecuted; no behavioral RED/GREEN or optimization approval.**

## Scope and baseline

- Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-029-native-read-lineage-20261205`; branch `feature/T-029-native-read-lineage-20261205`; clean starting HEAD `9f5cb93aa6ee6195d628f7d88857f2c9c54d84ab`.
- Only the existing native operation child/parent tests and this new report are changed. Production, dependencies, boards, workflows and native artifacts are untouched. No tests/native execution/npm/install/build/CI/commit/push/delegation occurred.
- Read this branch's PROJECT/TASKS/STATUS, current main TASKS, frozen native read/error/lifetime contracts, the Windows actor reports and the external 46-line `journal-latency-root-cause.md`. The existing four journal plus three controller 5 s timing failures remain retained; no unchanged retry or new performance pass is claimed.

## Additive cases and expected proof

| Exact case ID                       | Expected actual-native proof                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read-lineage-depth10-benign`       | Open ten successive identity-checked native directories; read `retained.bin` using real `readNoFollow`; repeat the directory read and read through the still-open original read-file handle. All bytes/identities match. Parent physical tree is exactly unchanged.                                                                                                                                                 |
| `read-lineage-depth10-substitution` | Same first real depth-10 read, with root, directory chain and read-file handle retained. Physically rename depth-5 `d-05` aside and create a different same-named ancestor with a full decoy suffix. Both the next `readNoFollow` and retained-file `read` must reject `ESTALE`, the exact respective operation, `applied=false`, `mayHaveApplied=false`. No callback, filesystem effect or native error is mocked. |

The substitution case then moves the replacement to `work/replacement-d-05`, restores the original ancestor and checks fresh native reads again. This API has **no Store uncertainty latch**: restored native reads may succeed. This pair is **not** the post-publication Store adversarial/control test, does not prove latched Store uncertainty, and cannot authorize optimization. That later Store test must prove restoration cannot clear an already-observed uncertain save or permit frames/moves/receipts/events.

The parent independently asserts complete physical file/directory sets, literal bytes, all original dev/ino identities, original ancestor/leaf sentinels and both replacement sentinel/decoy bytes. Replacement ancestor/leaf identities differ from the originals. Extra effects, missing retained files or modified sentinels fail the physical oracle; child `verified` markers alone are insufficient. Both cases reuse reverse-order tracked-handle closure, including returned read files and retained roots; cleanup failures remain failures.

## Windows actor boundary: checked SETUP BLOCK, never a pass

`T-029-native-operation-runtime-20261204.md:20–34` and `T-029-windows-parent-schedule-diagnosis-20261204.md:65–89` show that held descendants prevented Node ancestor rename; the separately measured extended actor also failed. No successful Windows schedule is invented here, and no capability is closed or retry performed to make interference work.

The new initial rename catches only to tag its real error/code while leaving phase `fixture`. The parent saves before/after physical snapshots in retained `lineage-setup.json`; an initial rename refusal additionally requires the full physical snapshot to equal the pre-case snapshot. Actor/substitution/restoration failure throws **SETUP BLOCK, not native RED/GREEN**. There is no OS-dependent skip, expected failure, refusal-as-success or fallback actor. Successful substitution remains an actual-CI requirement, not established evidence.

## Preserved checks and author validation

- All six original case bodies/order and shared child helpers are unchanged, as are the child native bootstrap/cleanup and parent `actualBuild`, `snapshot`, `bounded` functions. Static AST/text comparison against HEAD confirmed this; the test diff is additive: child **82 additions/0 deletions**, parent **63/0**.
- The original 3,000 ms child watchdog, cleanup watchdog and default test deadline remain unchanged. Existing exact markers, exit/signal/output checks and before/after `actualBuild` checks remain: current compiler output must match the packaged binary, with source/header/build-input freshness and child source/binary hash correlation. No fake compiler output or copied pinned artifact was produced.
- Authorized validation only: CJS syntax parsing without evaluation, TypeScript parse diagnostics **0/0**, original-code comparisons, hashes, scoped Prettier from existing T-023 dependencies, and `git diff --check`. No typecheck/lint/runtime result is asserted. Independent review precedes coordinator-authorized fresh compiled/packaged native execution; the supplied baseline CI run `47527275736` was not queried and cannot verify this uncommitted packet.
- Mutation target: removing cross-call ancestor validation from directory or retained-file reads must fail the substituted case; unconditional refusal must fail the benign case. This does not instrument or prove equivalence of proposed within-call four-to-two traversal consolidation.

## Frozen SHA-256

| Input                                                      | SHA-256                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------ |
| Child before                                               | `ee2306d2f0c37bc84ededd0c17b8032f057b709eff40237a8efdba371f7efd63` |
| `tests/fixtures/native-safe-operations.cjs` after          | `ed7637f3e00268c2b06b883b3f78c9e480bc6b3a9d2454d0d6991281a3a4023c` |
| Parent before                                              | `22bd16b632f06f5b3308248978698f1c5514a2ff647bb5aa8ba3b66b772795c4` |
| `tests/unit/comments/native-safe-operations.test.ts` after | `192a76b418c712c53c6ffc962140a10f929402985c56c62bbb492033b9d5e1dd` |
| Unchanged raw `native/store-cleanup/store_cleanup.cc`      | `a0c5b0e5a5b83c643e90c44e53dbd84b84ed505ff6dd8b6605a33c1906b09534` |
| Same source CRLF→LF, matching reviewed allocation fix      | `29efd26c1bcd593d46a1f1468fd3e32c29aa092a7ff00f6341ace0b98c05c933` |
| Test-only Git diff stdout, command below                   | `c3579ebb963af60ec170ededae2535deeb76f0d5c6f6457f01f57c7e18ef6c8b` |

Diff hash excludes this report: `git diff --no-ext-diff --no-color --binary HEAD -- tests/fixtures/native-safe-operations.cjs tests/unit/comments/native-safe-operations.test.ts` (UTF-8 stdout). Report hash is supplied separately to avoid self-reference. Lease released for independent review; production remains held and no feature is Verified.

## Independent coordinator review and static checks

After the test author's lease closed, a separate coordinator reviewed the complete diff, child/parent helpers and native read/error semantics. **Source-only PASS for actual CI execution:** all 145 test additions remain additive, the six original case bodies/order are unchanged, and the physical tree/bytes/identity, real-error, cleanup, watchdog and compiled-artifact requirements remain intact. A refused or incomplete actor still fails as SETUP BLOCK; restored native reads are not misrepresented as Store uncertainty recovery. No optimization equivalence or actual platform result follows from this review.

The coordinator then ran a fresh `npm ci --ignore-scripts` in the previously dependency-free worktree, using Node **v24.22.3** / npm **11.20.0**. It exited **0**, installed minimatch **11.0.10**, reported zero vulnerabilities and preserved all **323 tracked inputs plus the frozen report**. No pre-existing dependency tree was removed, lifecycle script executed, compiled output fabricated or native binary installed.

Fresh serialized canonical checks all exited **0** with no tracked-input drift:

- `29-lineage-typecheck-01`: TypeScript passes; Svelte reports zero errors/warnings.
- `29-lineage-lint-01`: full lint passes, including both changed test files.
- `29-lineage-format-01`: the configured formatting check passes.
- `29-lineage-build-01`: the production build passes; this is not native compilation.

Independent review, clean-install manifests/logs, the author-frozen report and `static-checks-verified.json` are retained under `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261205/native-read-resource/9f5cb93-lineage-protection/`. Canonical `29-*` run results/logs remain in the established `evidence/execution-20261201/` directory. Both reviewed test hashes above remain unchanged after those checks.

The coordinator may commit/push this **test-only candidate** for the existing unchanged six-cell workflow to perform real fresh compilation and execution. No local native execution, Windows substitution, post-publication Store latch regression, timing fix, whole-matrix pass, optimization approval or release approval is claimed. No retry of the completed dependency-only CI run is authorized.
