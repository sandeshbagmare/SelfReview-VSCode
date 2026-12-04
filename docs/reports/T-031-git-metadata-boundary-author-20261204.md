# T-031 metadata boundary correction: author handoff

Date: 2026-12-04. **Uncommitted source-only correction candidate. Independent re-review and unchanged-oracle GREEN remain pending. No source approval, metadata attestation, Store activation, feature acceptance or release Go.**

## Scope and preserved baseline

- Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-031-store-metadata-20261204`; branch `feature/T-031-store-metadata-20261204`; exact HEAD/base `83d8f22998e920f09cfb0b005a3e0b7fec439ab3`.
- This assignment changed only `src/git/diffSnapshot.ts` and created this report. The classifier was not changed. No T-030 path, tests, fixtures, old reports, boards, thresholds, timeouts, dependencies, configuration, ignore files, Store/native/controller/extension/public contract or attestation callback was changed.
- Read current AGENTS/PROJECT/TASKS/STATUS, relevant Git/cancellation contracts, the complete frozen source and classifier, actual service/runner call chains, the full independent BLOCK, full boundary-test review and all three locked metadata test files before editing.
- The pre-correction candidate remains exclusively preserved under **B** = `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/T031-review1-BLOCK-before`. B's seven-entry `inputs.json` SHA-256 is `c14a31fc9d434b3f13300bd7134b173cd8563a95dd8bfcb94bb954530efaf3c8`. All seven copied inputs still match that manifest. Before editing, all seven current counterparts matched too; after editing, only the owned snapshot source differs.
- Before snapshot source: **1031 lines**, SHA-256 `8dc7d17720e73d696b8f10a9da787bd725ec80e72b700c804b2be3f640225535`. Current source: **1173 lines**, `93f7023f8583bb0b20b363f22d72b51cdfddda7776f47c3671479a4cc803e47d`.
- Read-only no-index comparison to B: **180 additions / 38 deletions**, including the initial tuple's required multiline indentation. Cumulative snapshot diff against HEAD: **226 / 47**. The previously added 21-line pure classifier is unchanged. No commit, staging, branch/ref/index write or publication was performed.

## Independent RED and measured launch cause, inspected before correction

The original review remains `docs/reports/T-031-git-metadata-independent-review-20261204.md`, SHA `d6baab2c1752c22895707a509095b7369e4c93da11d54111fda6445a95ed23a2`, **BLOCK on exactly two findings**. The two-case test review remains `T-031-git-metadata-boundary-test-review-20261204.md`, SHA `167a378d6ad58e249b0b5b984f5a63ef8d6b1e22afe6a97d2e0992d4e6a75e6b`, source-only PASS for its scope. Neither report was overwritten or extended to these new source bytes.

Canonical **R** = `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/04-git-metadata-boundary-red-01` records Node **24.22.3**, npm **11.20.0**, lock `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993`, exit **1**, **2/2 semantic failures**, 1862/2118 ms, not timeouts. Its **316-entry** before/after manifests are identical. A fresh comparison against all recorded current inputs finds only this assignment's snapshot source changed.

1. The unstaged case first established a genuine unique `R100` with a separate test-owned alternate index; the actual capture used the unchanged real index. Actual service content/patch/file-ID access admitted the moved marker. Ordinary content, real index equality, destination/ignore preservation and source absence passed before the unconditional visible-only path assertion failed.
2. Actual Git successfully staged/listed all 300 ordinary 120-character paths plus the private anchor. Real index, ignore and anchor preservation passed; normal staged getDiff returned an error instead of the required document. The later 300-file/content/patch assertions were not reached and remain required for GREEN.

Coordinator's separate B/`argv-probe.cjs` and `argv-probe-result.json`, read but not executed here, measured the constructor cause against the retained failed fixture: **330 arguments / 36,739 joined argument characters**, including **36,299** ordinary-path characters; **`ENAMETOOLONG`, errno `-4064`, syscall `spawn`, processCreated=false**. Index/anchor hashes stayed equal. This used actual Git/literal arguments and the safe runner-style preamble, not a mock. Its `--cached` probe is not presented as a verbatim receipt of the original full service request. No runner refactor is included.

| Preserved evidence | SHA-256 |
| --- | --- |
| R `result.json` | `7921e2d16a7460c9aed858a9a14ac97bddb35176da66141beb5f798f7618a155` |
| R `stdout.log` | `bad8f67777c157fca41f9961de7beb338ca91dc6ad22c98c73df6e22c7453b7a` |
| R `stderr.log` | `872e140c5f1ee53d04c49d875424a9ce0c6961db1245c4d6bffb7220d98db04f` |
| R before/after manifests, identical | `dfb65cb472f843e5ca671db7308460d93ba05f617b1f6ae91d0529e299922b71` |
| B `argv-probe.cjs` | `fe6f401b4aa60918d9a079f25a15178dac9b094120fe298b46f0d831117352bd` |
| B `argv-probe-result.json` | `f92b269d3086b42a60e16537861c4045b599f0bae7eeec588e91be77d84f1cf2` |

## Finding 1 candidate: retain missing-private-source metadata

`diffSnapshot.ts:634–681,803–809,1018–1020,1042–1062,1165`:

- Working capture now requests the existing Git metadata command `ls-files --deleted -z` alongside the initial reads. It validates every returned path, then retains only fixed-private deletion names. Full stage/path/unmerged validation still runs on the complete unfiltered index listing before classification.
- The copied index still yields the complete original base tree. Only while constructing its **owned temporary working index**, the existing NUL-stdin `update-index --force-remove` input now includes those missing private entries as well as existing ordinary removals. The source index is neither staged nor replaced. Private paths are not added to worktree body fingerprints, attribute inputs or the temporary `add` selection.
- Thus an actually missing private source is absent from the temporary tip, rather than accidentally left in both trees. Native whole-comparison rename detection can associate its old indexed object with the ordinary destination. The existing policy then rejects the entire old/new pair **before** patch/blob requests, visible counts and opaque file IDs. This is same-comparison path metadata, not content-taint tracking or a search through prior history.
- Final working freshness reissues the same deleted-path metadata query and requires the same validated private-deletion list. A changed private source presence/absence refuses as stale. That metadata also participates in the document's hashed freshness; private body-only churn remains outside ordinary worktree fingerprints.
- Original full live-index bytes and full stage listing, HEAD, config, attributes, ordinary paths/content and selected-ref checks remain. No private-looking malformed/unmerged entry is discarded to bypass a refusal. Git may internally read existing objects for rename detection; this is not a claim that it never touches a private object. An ordinary destination is still canonicalized by Git to establish the current pair, not granted permanent secrecy by byte equality.

## Finding 2 candidate: bounded whole-pair native selection

The snapshot source adds only private `DiffBatch` data and `diffBatches` (`:73–76,150–221`); no new module, dependency, option, exported API, process implementation or alternate patch renderer is introduced.

1. Each admitted raw record is indivisible: old/new endpoints stay in one group. Records sharing an endpoint or a slash-delimited ancestor/descendant endpoint are joined, because literal Git pathspecs also select descendants. The group uses only its existing minimal endpoints as selectors, never an invented broader directory. Descendant selectors are redundant only when the group's actual ancestor endpoint already covers them.
2. Groups are packed without splitting into pathspec batches costing at most **16,384**, where each selector costs `2 * Buffer.byteLength(path) + 4`. This conservatively bounds UTF-8 argument bytes and Windows quoting for the validated paths, leaving substantial headroom for the unchanged runner preamble/OIDs. No paths are truncated and no ordinary record is silently dropped. An indivisible group above the bound refuses the entire capture with the existing `notAllowed/git.unsupportedPath`; it never becomes a partial successful document.
3. Before each ordinary combined patch request, a **raw-only request with the exact same bounded selectors** must equal that batch's original complete preflight records, including order, modes, OIDs, status and both paths. A scoped rename reassociation, extra path, missing record or private endpoint therefore stops before that batch's patch request. The earlier global ancestor/private collision refusal is retained.
4. Combined output is checked against that exact batch again. The existing numstat order/path/count checks and patch-count parser remain unchanged. Whitespace presentation may omit canonical records, but every returned raw record must match an admitted full record; its own raw/numstat/hunk arrays remain aligned.
5. Captured stat/hunk pairs are keyed together by old/new path, reject duplicates, then are rebuilt in the **original global Git preflight order**, not group/launch order. Canonical blobs and IDs are still derived from the admitted ordinary set only. No live-file read replaces captured patch/content/context reads.
6. With no excluded raw pair, the prior unscoped combined path remains a single request; it does not expand all ordinary names or incur batching assembly/preflight. With exclusions but no admitted files, no patch/blob request is made. Requests remain serial and use the existing signal, runner output/payload bounds and whole-capture deadline.

For the literal 300-path fixture, packing arithmetic gives four groups of 67 paths and one of 32: each path costs 244, so a full batch costs **16,348** and its joined literal paths occupy **8,106** characters. These are source arithmetic, **not measured new requests or runtime GREEN**. Each batch adds a raw-only validation request; performance/process overhead remains to be measured with the unchanged oracles.

Why grouping is needed: naïvely slicing path arrays can split a rename or make a deleted ordinary file path also select another batch's descendant additions. Endpoint groups close over those literal selection relationships; their minimal selectors cover every member. The exact actual-Git preflight is still required rather than assuming that subset rename analysis always reproduces the global comparison.

## Frozen source, tests and unchanged routing

`GitServiceImpl.ts:222` remains the single capture caller; getDiff still publishes only successful snapshots. Its captured-map content/patch/context reads (`:275–366`) and the controller's current-document membership/selection chain remain unchanged. The only production importer of the pure classifier remains the snapshot module; no host attestation or Store enablement is supplied.

| Input | SHA-256 |
| --- | --- |
| `src/git/diffSnapshot.ts`, correction candidate | `93f7023f8583bb0b20b363f22d72b51cdfddda7776f47c3671479a4cc803e47d` |
| `src/git/reviewMetadata.ts`, unchanged | `49c51c05e7f440b5b66c601f633d207d6ba296b6fe56f0eb8484af8b84e8bd20` |
| Locked `tests/unit/git/reviewMetadataBoundaries.test.ts` | `066c70bb0f8c4b47d94d817e617e2994d8a97187af44017f0a4638e0a70dc978` |
| Original seven-case `tests/unit/git/reviewMetadata.test.ts` | `4ec4caeb3c4dcad2bfbe288c604c2eb7b51336944b53400c0d09e6c46bc349f7` |
| Nineteen-case `tests/unit/git/reviewMetadataPolicy.test.ts` | `a0cf1c09a6f3aa846b4de26eacec29818afc921646cfcf85388afe9df247caa7` |
| `tests/fixtures/git-scopes.ts` | `8e365501af56480edee4022b7ecb004f3614b7f25f95e8fcd52008638356cd21` |
| `tests/unit/git/performance.test.ts` | `9326fd356ee2aab93dffd6d0e1279e4318834d38fce9f5eb5039c95f9c0f0532` |
| `src/git/GitServiceImpl.ts` | `9f55494b5306cfc0cfb1bd175ff98021765fea9d136fd8956954c08b791201c3` |
| `src/git/runner.ts` | `a279187c0d23c01201ef8aabfc97bad2ea972c36a0f9c7cafa555fdeb415c92b` |
| `src/git/scopes.ts` | `94bfb472f5c833963dfad9b667c779698efafe288159c4cf0aca0c92eaee0af4` |
| `src/git/repositories.ts` | `8c14f98dbe722fe6ef9267000a9520d9b32c2affd0fb9fef52b57f0772bd14c0` |
| `package-lock.json` | `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993` |
| `vitest.config.mts` | `3ec8d3ef12f8324fa214817272607f0e45833f632aa7c0c8a55aec0359278758` |
| Prior author report, unchanged | `3be2c6f8315467f0c794ca78fa75c69eb142cd454a150b5d30ba1552f1c55705` |
| Prior independent BLOCK, unchanged | `d6baab2c1752c22895707a509095b7369e4c93da11d54111fda6445a95ed23a2` |
| Boundary test review, unchanged | `167a378d6ad58e249b0b5b984f5a63ef8d6b1e22afe6a97d2e0992d4e6a75e6b` |
| Coordinator boundary RED report, unchanged | `1bd7d0e5fa1b751af869b3c959d8ad2d9b4dbbe724c38f875efcf1e49aa4b6bd` |

All other R input hashes retain their identical 316-entry before/after manifest values. Hashes identify actual working bytes, not builds, execution or approval; the new report was not part of R.

## Author checks, concerns and handoff

- Performed only source/document/evidence reads, read-only Git HEAD/status/diffs, source/input hashes, and `git --no-optional-locks diff --check -- src/git/diffSnapshot.ts` (**exit 0, no output**). No test, typecheck, lint, formatting tool, build, npm/install, native execution, CI query, Git mutation or delegation was performed. No changed-byte GREEN or compile/format PASS is claimed.
- The existing **301-file / 5000-line / <2000-ms** performance assertion and all 5000-ms boundary-test budgets remain untouched. Two working metadata calls and additional scoped raw preflights/processes have unmeasured cost. A source arithmetic bound or earlier failing-case duration is not a speed result.
- Independent re-review should check the endpoint/ancestor grouping, quote-byte accounting, exact batch metadata checks, global/whitespace reassembly, private deletion freshness and missing-source handling without private named-body reads. The locked two-case RED, seven original cases and 19 pure cases require unchanged-oracle execution by the coordinator after re-review/refreeze, plus applicable Git regressions/quality/platform/UI gates.
- Remaining conservative refusals are explicit, not hidden ordinary-file filtering: private/ordinary ancestor selector collisions, an indivisible selector group above the transport bound, or native subset metadata which cannot be proven identical. No arbitrary environment/executable/temporary-path-size support or general byte-provenance guarantee is added. Further unusual rename/copy/file-directory/case/Unicode, malformed/unmerged, stale deletion, cancellation and repeated/whitespace capture schedules require applicable evidence; no original assertion is waived.
- The two original review findings are not self-closed by this handoff. **Source frozen for independent re-review; author lease released after final readback/input hashes.** This report's own SHA-256 is supplied separately. T-003/T-030/native and product acceptance remain independent; release remains No-go.
