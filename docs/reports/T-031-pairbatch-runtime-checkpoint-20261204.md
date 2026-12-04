# T-031 privacy correction: local runtime checkpoint

2026-12-04. **28/28 locked privacy tests pass. Full unit suite remains FAIL (696/731). No feature verification, Store activation, merge or release approval.**

Independent bounded logic review `T-031-git-metadata-boundary-independent-review-20261204.md` is PASS, SHA-256 `b95d86d63d8d65e6d12e88fbe7e7bf18c2fb4fcbe83706f30064008ccdb6709f`, against snapshot source `93f7023f…`. Its formatting failure was corrected only by expanding one `captured.set` object and adding its formatter-required trailing comma. Current snapshot SHA-256 is **`cd38e6f30b63bc283b2011e5b5683b8c0786a15f9058d07f883f54ea5cb40892`**; classifier and all 7+19+2 locked tests remain unchanged. No source logic was amended by the coordinator.

## Formatting and exact-source binding

The reviewed source, classifier, three tests and independent report were exclusively preserved under `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/T031-pairbatch-reviewed-before-format/` with an input manifest. The applied patch equals the installed Prettier preview; actual no-index diff is one object expansion. `format-verification.json` confirms identical installed-esbuild-normalized JavaScript, the new hash above and five unchanged protected inputs. This is a formatting equivalence check, not behavioral proof.

The first preview command failed PowerShell argument quoting before running its script; its successor's overly strict non-whitespace equality check failed because Prettier adds a trailing comma. Neither edited the worktree. The preview and failed helper remain preserved; the subsequent explicit object diff and successful normalized-JavaScript check are the applicable evidence, not those failed checks.

## Actual checks

All receipts are under **E** = `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/`; each name below starts `04-git-metadata-pairbatch-`. These executions are December 4 despite the historical evidence parent name. Node **24.22.3**, npm **11.20.0**, win32/x64; lock SHA-256 **`c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993`**. Every execution records no tracked-input drift.

| Suffix | Result and limit |
| --- | --- |
| `typecheck-01` | Exit 0: host/test TypeScript and Svelte (0 errors/warnings), reviewed pre-format bytes |
| `lint-01` | Exit 0: full lint, reviewed pre-format bytes |
| `build-01` | Exit 0: production extension build, reviewed pre-format bytes; not a release artifact |
| `audit-01` | Exit 0: zero reported vulnerabilities, unchanged lock |
| `format-01` | Exit 1: snapshot source only; failed evidence preserved |
| `format-02` | Exit 0: full format check on current formatted bytes |
| **`green-01`** | **Exit 0: 28/28**, all three locked files, current formatted bytes; UTC **02:20:31.093–02:20:52.479** |
| **`unit-full-01`** | **Exit 1: 696 passed / 35 failed / 731 total**, 45 passed / 7 failed files; UTC **02:22:23.152–02:25:39.243** |

Privacy GREEN used ordinary forks, one worker, no file parallelism, verbose reporting and unchanged 5000-ms test budgets. The missing-private-source R100 case passed in **1964 ms**. The 300 long ordinary paths case passed in **3527 ms**; all later ordinary-content/patch/index/ignore/private-byte assertions were reached. Actual forwarded patch-request diagnostics report **five successful requests**: four at **84 arguments / 8380 argument characters**, one at **49 / 4145**. No command was truncated, refused or converted into an empty successful document to satisfy that oracle. The original seven cases and nineteen fixed-role/lookalike policy cases also pass.

The full suite failed, and no subset result waives it. Six operation, four receiver and three cleanup cases show missing local native build/prebuild setup. Fifteen guard cases, one parent-race and four controller-comment cases fail with unavailable-native or Store uncertainty/assertion symptoms; their complete causal classification is not established by this receipt. Two actual Store process tests again fail exact external-active/recovery-byte preservation. The seven failed files are all native/Store tests; no Git file is in that failed-file list. This does not claim independent native success, a repaired Store, measured per-test performance, or a passing integrated candidate. Failed roots/logs are retained; no binary was copied or compiled to conceal the setup gap.

## Remaining work

New independent regression tests are being authored for filtered batch/order, whitespace presentation and private-deletion freshness branches; those tests are unexecuted and separate from the locked 28. Applicable coverage, full integrated unit/native tests, real editor/UI and the six-cell matrix remain mandatory. T-003 remains In test; T-030 production is still blocked, and no optimistic metadata attestation or Store enablement is introduced. Release remains **No-go**.

## Later same-day filtered regression and complete Git execution

The three new regressions received independent test-source PASS (`T-031-filtered-test-source-review-20261204.md`) and then **3/3 first-execution GREEN** in `04-git-metadata-filtered-regressions-01`, UTC **02:45:25.659–02:45:35.389**. Batch/order/ancestor grouping took 2540 ms, filtered whitespace/binary/edited rename 1813 ms, and real final-deletion freshness interference 1726 ms. None had its 5000-ms budget changed. Full type/Svelte and lint passed in `04-git-metadata-filtered-{typecheck,lint}-01`.

`04-git-metadata-filtered-format-01` failed only the new test's formatting. Before-copies and previews are retained under `execution-20261204/T031-filtered-test-{before-format,format-project}/`. The first scratch preview and the subsequent project-resolved API preview agree. The latter records equal installed-esbuild-normalized JavaScript; its source preview was applied exactly through a formatting-only patch. Final test SHA-256: **`f3694b17b9784df3905eb8c3968266529d4c2085cc819382cabf5655cc7a39ca`**. No expectation, literal, body, injection or production logic changed. `04-git-metadata-filtered-format-02` passes on those bytes.

**`04-git-metadata-all-git-01` passes 114/114 in all 14 selected Git files**, UTC **02:54:06.827–02:57:12.882**, ordinary forks/one worker/no file parallelism, verbose reporter, pinned runtime/lock above and no tracked-input drift. This fresh run includes the final formatted three tests, all locked 28 privacy tests, existing scopes/content/selection/metadata tests and the unchanged two-second capture assertion for 300 changed files plus the 5000-line file. That performance case passed (reported test body 1711 ms); this does not establish real-editor open/scroll or cross-platform performance. The long-path case again completed all controls, with the same five successful bounded requests.

This supersedes only the earlier “new regressions unexecuted” statement. It does **not** turn the separately failed full unit suite, native/Store integration, overall/critical coverage, editor UI, six-cell matrix or release green. No feature is newly Verified and no production Store is enabled.
