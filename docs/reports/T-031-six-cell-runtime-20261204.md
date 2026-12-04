# T-031 exact-candidate six-cell results

2026-12-04. **Git/privacy component tests pass in all six cells; whole CI fails and release stays No-go.**

Candidate `f69b557abf6572d0af9e3743ac0a47a8ac225b21`, branch `feature/T-031-store-metadata-20261204`, [run 47257593338](https://github.com/sandeshbagmare/SelfReview-VSCode/actions/runs/47257593338), attempt 1, terminal **failure**. No unchanged-source rerun or gate bypass was requested.

All six cells pass the complete selected Git set: **114/114 cases across 14 files**, repeated **114/114 under coverage**, including all **31 privacy cases**, native ordering/whole-pair batching, whitespace/freshness controls, long paths and the unchanged two-second capture assertion. That assertion's success is not an independent real-editor opening/scroll measurement or a claim that the printed whole test-body duration is its internal capture duration.

| OS/editor              | Unit suite              | Coverage suite          | Actual remaining failures in each invocation                                                               |
| ---------------------- | ----------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| Linux minimum/stable   | 731 pass / 3 fail, each | 773 pass / 3 fail, each | Final active-edit, final recovery-edit and retained-open-active-descriptor Store preservation cases        |
| macOS minimum/stable   | 731 pass / 3 fail, each | 773 pass / 3 fail, each | Same three Store preservation cases                                                                        |
| Windows minimum/stable | 731 pass / 3 fail, each | 773 pass / 3 fail, each | Final active-edit and recovery-edit Store cases, plus unresolved native parent-replacement fixture refusal |

Every cell succeeds at native build, strict TypeScript/Svelte, lint/formatting, production bundle/import graph, official extension-host protocol, actual VS Code UI and dependency audit. These are the current configured steps' actual conclusions, **not** full inline-comment/journal/native-runtime acceptance. The two original exact-byte Store failures recur on all platforms; no safe persistence fix is inferred from passing Git/UI steps. The separate dirty T-030 journal candidate is not in this Git candidate.

## Evidence and scope

All six full raw logs were exported once, with authenticated intended-account/run/candidate/job correlation. Offline aggregation verifies their SHA-256/byte-length receipts, all fourteen exact file counts/passing summaries per unit/coverage invocation, the three named failure blocks, suite totals and the seven successful step conclusions. Counts are test cases/repetitions across cells, not feature counts or new independent designs.

Local archive: `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/`. Terminal snapshot `ci-47257593338-1796354815724.json`; asserted aggregate `ci-47257593338-metadata-six-cell-summary.json`; script `aggregate-metadata-ci.cjs`. Job IDs: macOS stable `144788720449`, Linux minimum `144788720769`, Linux stable `144788720790`, macOS minimum `144788720807`, Windows minimum `144788720849`, Windows stable `144788720879`. Corresponding `ci-47257593338-job-ID.gh.log` and `.json` receipts remain outside the source checkout, not as broken repository-relative artifact links. No credentials or signed download URLs are stored by the acquisition scripts.

T-031/T-003 remain **In test** pending integrated acceptance. No metadata capability attestation or Store activation is enabled by this result; no final PR, merge, tag, release build or publication is authorized. Fix the native/Store failures, complete the scoped integration and obtain the exact final candidate's full gates before Go.
