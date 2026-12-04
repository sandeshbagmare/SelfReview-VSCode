# T-029 six-operation runtime results

Date: 2026-12-04. **Component results only; the matrix and release remain failed/No-go.**

First execution of the independently reviewed six-operation tests used candidate `ef3252db4b955ad917576192613908aee973cbdb`, CI **47221239637**, attempt 1. All six native builds and actual UI steps succeeded. Every unit and coverage step failed; no unchanged-source CI rerun was requested.

## Exact operation outcomes

| Cells                | Unit operations | Coverage operations | Remaining failures                                                                                                                     |
| -------------------- | --------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Linux minimum/stable | 6/6 in each     | 6/6 in each         | Original active, recovery and retained-descriptor Store preservation assertions                                                        |
| macOS minimum/stable | 6/6 in each     | 6/6 in each         | Same three original Store assertions                                                                                                   |
| Windows minimum      | 5/6             | 5/6                 | Parent-replacement **fixture** refusal, plus original active/recovery Store assertions                                                 |
| Windows stable       | 5/6             | 5/6                 | Same unit failures; coverage additionally times out in two undo cases and ambient Git-index-redirection, whose cleanup also hits EBUSY |

Thus **34/36 new unit operation cases passed**, repeated **34/36 under coverage**. Each invocation has six exact correlated pre-case markers plus a final actual test-file summary; markers are not counted as passes. Five common operation cases pass in all six cells. Parent replacement passed only in the four POSIX cells; no Windows confinement/stale-lineage success is inferred from its setup refusal. These are Node24 cases, not editor-embedded Safe-API execution, whole-native approval, journal recovery, fault completeness or durability proof.

Local aggregation `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/ci-47221239637-native-operation-summary.json` verifies the six raw logs against their retained SHA-256 receipts and exact candidate/job IDs. Jobs: Linux min `144663735208`, Windows min `144663735405`, Linux stable `144663735580`, macOS stable `144663735600`, macOS min `144663735646`, Windows stable `144663735660`. All unit totals are 3 failed / 700 passed, 703 tests. Coverage is 3 failed / 742 passed, 745 tests except Windows stable, 6 failed / 739 passed. Seven failure blocks there represent six failing tests because Git-index cleanup contributes a second block for the same test. No intermittent failure is waived or called fixed.

## Windows schedule diagnosis and disproved candidate

The [initial measured diagnosis](T-029-windows-parent-schedule-diagnosis-20261204.md), SHA `2627e88b43bc47b9c59b40fa431ddf9a7cc46cae90d29da64facf4a17890c611`, identifies Node/libuv's ancestor-directory rename refusal with open descendants. All native share flags include DELETE. Its one seven-group probe showed root-only and root-plus-legacy rename success; a held child directory or file independently produced EPERM. Closing only the unnecessary legacy root did not help. No tested descendant capability was closed to manufacture success.

The proposed extended Windows API actor was subsequently **tested and did not solve this schedule**. It must not be installed as a purported fixture fix:

1. A separate C# diagnostic executable opened an expected-identity, non-reparse source with DELETE access, held a target-directory handle and called real `NtSetInformationFile`, information class **65**. Fixed x64 layout, fresh vacant sibling destinations and original CI-addon identity/read controls were required. All native root, child and retained-file handles remained open during interference.
2. Flags 0 and POSIX-only 2 both returned **`C0000022` / DOS 5**; exact physical names, bytes and identities remained unchanged.
3. A preserved second diagnostic used a root-only control and the documented combined POSIX/replace flags 3, only against independently vacant owned targets. Root-only flags 0 succeeded. Held-descendant flags 0 **and 3** both returned `C0000022` / 5 with exact unchanged physical evidence. It is not a no-replace implementation or a product fallback.

These observations reject the proposed actor on this machine; they do not prove every possible Windows attack impossible. The earlier feasibility report's successful class-10 **file** moves and root-only Directory.Move never established this held-descendant directory schedule. No production access/share mode was changed, no capability was closed for the attack, and no new test branch, skip, refusal-as-success or enlarged timeout was introduced.

Source and raw results remain external under `execution-20261204/T029-windows-parent-extended/`: `RenameActor.cs` SHA `e26a784791bb3d822e4f833a01c969738525fa283940bb3e356e98e7804c36d6`, `RenameActorV2.cs` `7d00dd5216af2779ab136a52e1cad6ff344c0cfd11d01e34f34096714885c069`, `result.json` and `result-v2.json`, both JS drivers and compiler outputs. The initial absolute-source-argument C# compile failure is retained in `compile-failure-01.json`; the corrected relative-path standalone actor compiled with the existing system C# compiler, not the addon C++ toolchain. Each matrix executed once, without install, elevation, execution-policy changes or mutation outside newly owned temporary fixtures. Every fixture is retained.

Both diagnostics loaded original artifact **15775494896 in place**, binary SHA `eb32e4ad814995bb19c7904795292998ea2283cbf7e2f16f2e3d9c5ea373aaae`, earlier candidate `a7b0d75`. No addon compiler output was created or faked. No fresh native six-case suite, journal execution or local addon build is claimed from those diagnostics.

External execution-20261204 read-back hashes:

| File                                           | SHA-256                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------ |
| `ci-47221239637-native-operation-summary.json` | `4f3929445350b7f08a90281e61ad4510679541601155065214442fbd38d9aab8` |
| `T029-windows-parent-extended/probe.cjs`       | `57dad4bf08e6b2f21e51a4e7250477527b7b5aef85ff467986cc756c4ea953b4` |
| `T029-windows-parent-extended/result.json`     | `08f8c24c985b8b81ba4217e00efa2dd965ab187e25f5b8a2c74d17970b51741f` |
| `T029-windows-parent-extended/probe-v2.cjs`    | `b393b3e42dbd55da00c2a5e93f6d728099e0b33132f7cde3821c04db55c0d35b` |
| `T029-windows-parent-extended/result-v2.json`  | `7d8abd4dfd90f23c3f3f8c9f33e7423655ee6519879ed2dd692316d827b19515` |

The Windows parent-interference fixture remains unresolved. Original Store races, Windows stable coverage timeouts, supported editor/Safe-API execution, journal functional review findings and full product/package gates remain open. **No task or scoped product feature is newly Verified; release stays No-go.**
