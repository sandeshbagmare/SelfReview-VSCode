# T-031 metadata boundary corrections: independent source review

Date: 2026-12-04. **PASS for the bounded source logic corrections only. No concrete logic/privacy must-fix found in this delta; the formatting gate remains FAIL.** This is not behavioral GREEN, privacy/native acceptance, Store activation, feature verification or release Go. The historical BLOCK and RED evidence remain intact.

## What this change does

Working capture now preserves missing private index-source names when constructing its temporary comparison, without selecting private worktree bodies. Filtered patch requests now use bounded groups of complete native old/new pairs and rebuild their results in the original comparison order.

## Boundary and independent observations

- Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-031-store-metadata-20261204`; branch `feature/T-031-store-metadata-20261204`; HEAD `83d8f22998e920f09cfb0b005a3e0b7fec439ab3`. Confirmed by reading the worktree Git pointer, HEAD and loose branch-ref files, without executing Git. Reviewed bytes are the dirty candidate, not that HEAD scaffold.
- **B** = `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/T031-review1-BLOCK-before`. Compared the complete preserved **1031-line** snapshot source with the complete current **1173-line** source; read the complete unchanged **21-line** classifier. Independently rehashed all seven B inputs against `inputs.json`: all match. B was not modified or copied back into the worktree.
- Read AGENTS/PROJECT/TASKS/STATUS, owner scope decision, boundary contracts, architecture/Git plans, the original author/BLOCK and all three boundary reports. Read the full runner, resolver, repository/service modules, shared Git/diff models, fixture, three locked metadata test files, and existing scopes/content/native/interference/isolation/metadata-error/error/performance test sources. Controller review is bounded to `src/panel/reviewController.ts:630–882`; container-spec reads cover fixed root-role authority and retained-native boundaries, not a new Store/native audit.
- **R** = `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/04-git-metadata-boundary-red-01`. Read its result/stdout/stderr and the separate B argument-probe source/result. Independently compared R's **316-entry** before/after manifests: identical. Rehashing every recorded current input finds **only** the expected snapshot-source change; tests, callers, contracts, configuration and lock remain unchanged. Hash comparison does not imply full-source review of those 316 files.
- Performed only document/source/receipt reads and read-only file hashing/manifest comparisons, plus creation/readback of this report. **No candidate, Git, test, typecheck, lint, formatter, build, npm, native or CI execution by this reviewer; no Git mutation or delegation.** Only this new report is owned/written.

## Concrete source traces

All snapshot references below are to current `src/git/diffSnapshot.ts` (**D**), not B.

| Obligation | Trace and source assessment |
| --- | --- |
| Missing private source belongs to the same working comparison | D:634–681 adds `ls-files --deleted -z` only for working capture; NUL/path validation precedes private classification. The complete stage listing still rejects malformed/unmerged records before filtering. D:791–809 captures the full original index tree as base, then removes missing private names only from the owned alternate working index. Thus the frozen unique missing-anchor/ordinary-destination schedule can reach native `--find-renames=50%` with its source deletion represented, instead of manufacturing an addition by retaining that source in both trees. This is a source trace, not a newly observed R100. |
| No fixed-private worktree body selection | D:675–737 excludes private names from tracked/untracked paths, attributes and `rawFingerprint`; D:804–821 passes their deletion names only to NUL-stdin `update-index --force-remove`, never to `add`. An ordinary moved destination is still fingerprinted/canonicalized to establish the current comparison. Native Git may read indexed objects for rename detection. Neither is a general content-taint guarantee or a promise that Git never touches private object bytes. |
| Same final recapture freshness | D:1018–1062 repeats the deleted-path query and compares the same validated private-deletion list, ordinary path set and ordinary body fingerprint. D:1165 includes deletion metadata in freshness. Full unfiltered index bytes/stage records, HEAD, config, info/effective attributes and selected refs remain checked at D:1022–1082; IDs are allocated only afterward at D:1083–1087. A detected source-presence change cannot produce a fresh successful selectable snapshot. |
| Whole pairs before payload | D:842–868 classifies both validated endpoints of every native global raw record, retains the existing private/ordinary ancestor-selector refusal, then batches admitted records only. Excluded-only comparisons make no patch/blob request. D:986 and D:1086–1128 derive retained blobs, visible counts and file IDs only from admitted canonical records. No read-all-private-patches-then-filter route is added. |
| Complete, bounded selectors | D:150–189 joins records sharing an endpoint or a slash-delimited ancestor endpoint; selectors are actual minimal endpoints, not invented broader directories. Both endpoints of each rename remain in its group. D:194–220 packs whole groups using `2 * Buffer.byteLength(path) + 4`, at most **16,384**, and refuses an oversized indivisible group before requesting payload. Runner `--literal-pathspecs`, fixed flags and OIDs leave ordinary-environment Windows quoting/preamble headroom (`runner.ts:205–242`). No `git diff` stdin-pathspec option or truncated path list is invented. |
| Native correspondence and global order | D:932–947 checks each batch's raw-only result against its complete global records **before that batch's ordinary patch request**. D:900–924 checks combined raw records again, numstat old/new paths and counts (D:222–245), and native patch-block count (D:247–263). D:948–960 stores stat/hunk pairs together, rejects duplicate keys, and rebuilds them in global `reviewFiles` order, not group/launch order. Exact ordinary equality prevents a missing member from silently vanishing. |
| Whitespace and unfiltered routes | D:911–924 permits whitespace output only as admitted full-record members, with its own aligned stats/hunks. D:964–985 retains canonical files/blobs and maps absent presentation hunks to empty text/zero counts, preserving binary classification. With no excluded pair, D:866–868,927 retains one unscoped combined request and no expanded ordinary argument list. |
| Existing isolation and supported reads | The copied index/object writes remain under `CaptureStorage` (D:742–824; `runner.ts:185–240`); no real-index, ignore-file or user-file write was added. Existing untracked selection, symlink/path checks, gitlink refusal/capture, binary/blob limits, payload/output budgets, signals, peer settling and whole-capture deadline remain (`D:264–618,813–821`; `runner.ts:174–180,243–326,340–385`; `GitServiceImpl.ts:189–268`). These are retained source guards, not rerun regression results. |
| Recapture, selection and authority | `GitServiceImpl.ts:222–250` remains the sole capture caller and publishes only accepted captures; content/patch/context resolve its captured map at :275–366. Controller :663–770,807–840 still requires current-document membership. The sole production classifier importer is D; `extension.ts:23–44` and service :51–85 retain host trust gates. No interface, metadata attestation, Store/native activation callback or fallback was added. |

## Conservative refusals and expected workload

The remaining explicit refusals are an ordinary selector overlapping an excluded descendant, an indivisible selector group above the bound, or a scoped native comparison that cannot reproduce the original pairs. They refuse the whole capture, not a partial successful document. No broader ordinary-name exclusion was added; the classifier still preserves suffix/version/nested lookalikes.

For the locked ordinary **300 × 120-character** staged-modification fixture, endpoints are independent groups: each costs 244, so packing gives **67/67/67/67/32** paths, maximum **16,348** cost and **8,106** joined literal-path characters. The single private modification does not force the old 36,299-character path list into any request. This is arithmetic from the source, **not observed launches, timing or delivery GREEN**. No concrete refusal of that expected workload was found. Unusual reassociation/ancestor/oversized-group cases still need applicable independent evidence; conservative failure is not automatically acceptance of a supported workload. Arbitrary environment/executable-path sizes and permanent secrecy after content leaves both private endpoints are not new requirements.

## Preserved evidence and remaining gates

- R records Node **24.22.3**, npm **11.20.0**, the unchanged lock below, exit **1**, **2/2 semantic failures**, 1862/2118 ms, no timeout. The unstaged test reached its independent R100 oracle, captured marker/file-ID access and preservation controls before failing the visible-only file set. The long-path case reached its successful-result assertion after preservation controls; its later 300-file/content assertions remain unreached in RED.
- The separate preserved probe records **36,739 argument characters**, `ENAMETOOLONG` / **-4064**, and **no child launch**. It uses `--cached`, not a verbatim recording of the full service request. Neither it nor R was rerun here. The original seven semantic REDs and nineteen policy cases retain their earlier reported meanings; they were not replaced by these two cases.
- All **7 + 19 + 2** test cases remain byte-locked. Their normal successful-document, ordinary-content and preservation oracles remain required; no failure/empty-result waiver, timeout increase or trust bypass is endorsed. No changed-candidate behavioral GREEN or build result is supplied. New batching/order/whitespace/deletion-interference branches need applicable tester evidence, alongside existing Git regressions.
- Additional working metadata reads and per-batch processes have unmeasured cost. Preserve `performance.test.ts:42–51`'s **301 files / 5000 lines / <2000 ms** oracle. Full quality/coverage/security, supported platform/editor, native and real-product UI gates remain independent. Store activation stays refused pending privacy/native acceptance; release remains **No-go**.

### Coordinator static receipts on these exact bytes

Read all result/stdout/stderr files for **S** = `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/04-git-metadata-pairbatch-` plus the run suffix below. All record Node **24.22.3**, npm **11.20.0**, this worktree and lock. Independently rehashed every input of all three **318-entry** manifest pairs: before/after are identical, all three pin D at `93f7023f…`, and there is no current recorded-input drift.

| S suffix | Actual result |
| --- | --- |
| `typecheck-01` | Exit **0**: host TS, test TS and Svelte sequence; Svelte **0 errors / 0 warnings**, empty stderr. |
| `lint-01` | Exit **0** for the recorded full lint script, empty stderr. |
| `format-01` | Exit **1**; the sole warned source is `src/git/diffSnapshot.ts`. This mandatory gate is **not passed** by the logic-review verdict. |

No formatter write/source edit occurred during this review freeze. The coordinator's proposed formatter-only successor still requires exact preservation checking, a new hash freeze and applicable fresh checks; this verdict does not attest future bytes. The coordinator also reports the older duplicate run name `04-git-metadata-boundary-typecheck-01` was rejected **before launch** because evidence already existed; that is not an extra execution result or permission to replace old evidence.

## Exact input freeze

SHA-256 identifies bytes only. Remaining recorded inputs are pinned by the independently compared R manifest; full caller/regression hashes also match the unchanged original review manifest. The report's own checksum is supplied separately after complete readback and final input rehash.

| Input | SHA-256 |
| --- | --- |
| B `src/git/diffSnapshot.ts` | `8dc7d17720e73d696b8f10a9da787bd725ec80e72b700c804b2be3f640225535` |
| Current `src/git/diffSnapshot.ts` | `93f7023f8583bb0b20b363f22d72b51cdfddda7776f47c3671479a4cc803e47d` |
| Unchanged `src/git/reviewMetadata.ts` | `49c51c05e7f440b5b66c601f633d207d6ba296b6fe56f0eb8484af8b84e8bd20` |
| `tests/unit/git/reviewMetadata.test.ts` | `4ec4caeb3c4dcad2bfbe288c604c2eb7b51336944b53400c0d09e6c46bc349f7` |
| `tests/unit/git/reviewMetadataPolicy.test.ts` | `a0cf1c09a6f3aa846b4de26eacec29818afc921646cfcf85388afe9df247caa7` |
| `tests/unit/git/reviewMetadataBoundaries.test.ts` | `066c70bb0f8c4b47d94d817e617e2994d8a97187af44017f0a4638e0a70dc978` |
| `src/git/GitServiceImpl.ts` | `9f55494b5306cfc0cfb1bd175ff98021765fea9d136fd8956954c08b791201c3` |
| `src/git/runner.ts` | `a279187c0d23c01201ef8aabfc97bad2ea972c36a0f9c7cafa555fdeb415c92b` |
| `src/git/scopes.ts` | `94bfb472f5c833963dfad9b667c779698efafe288159c4cf0aca0c92eaee0af4` |
| `package-lock.json` | `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993` |
| Original independent BLOCK report | `d6baab2c1752c22895707a509095b7369e4c93da11d54111fda6445a95ed23a2` |
| Boundary author report | `46407c570ef98593e0503c57d33dfef3f0682a0af78990882f5ada26cbbae8f5` |
| Boundary test-review report | `167a378d6ad58e249b0b5b984f5a63ef8d6b1e22afe6a97d2e0992d4e6a75e6b` |
| Boundary RED report | `1bd7d0e5fa1b751af869b3c959d8ad2d9b4dbbe724c38f875efcf1e49aa4b6bd` |
| B `inputs.json` | `c14a31fc9d434b3f13300bd7134b173cd8563a95dd8bfcb94bb954530efaf3c8` |
| R `inputs-before.json` and `inputs-after.json`, identical | `dfb65cb472f843e5ca671db7308460d93ba05f617b1f6ae91d0529e299922b71` |
| R `result.json` | `7921e2d16a7460c9aed858a9a14ac97bddb35176da66141beb5f798f7618a155` |
| R `stdout.log` | `bad8f67777c157fca41f9961de7beb338ca91dc6ad22c98c73df6e22c7453b7a` |
| R `stderr.log` | `872e140c5f1ee53d04c49d875424a9ce0c6961db1245c4d6bffb7220d98db04f` |
| B `argv-probe.cjs` | `fe6f401b4aa60918d9a079f25a15178dac9b094120fe298b46f0d831117352bd` |
| B `argv-probe-result.json` | `f92b269d3086b42a60e16537861c4045b599f0bae7eeec588e91be77d84f1cf2` |
| All three S before/after manifests, identical | `41906038fbb3be6c30c1624fc747cc1e973a59fb52e0ff5bf7020ce3b63e0c03` |
| S `typecheck-01/result.json` | `b87c960f8f3729b70383d7541f47df6588fb9a1b5e12afdd3382daa33e816a07` |
| S `typecheck-01/stdout.log` | `60bc6a5cbd34e305c57c477b979f1210a50b2379ab7ea99b0c78c0e9f0b94a51` |
| S `lint-01/result.json` | `f98ec978c5ccf93a259772a74ab51db53014bc3ddfe61c95f374a6d9d7d462fa` |
| S `lint-01/stdout.log` | `a44d9d6f6fb36b280bb0263d81c6ede9a9b3c97dab9930790101c87b3893e9b4` |
| S `typecheck-01/stderr.log` and `lint-01/stderr.log`, empty | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| S `format-01/result.json` | `0de5d5dd3bcc17cd39629a7c47f9fb1a27e3a962a9e7caa8b024c02770c09e71` |
| S `format-01/stdout.log` | `48ce1c8528d4fbe7eaa4a393d6dacf533b3a13c1fc23399a560eccd45b721799` |
| S `format-01/stderr.log` | `17da1490a87581b60326f5e2f39901535bef2ea8e6827e20cfea13ba625b0c5c` |

## Disposition / release of review ownership

**Source-logic-only PASS for the two bounded corrections; no semantic source amendment requested. Formatting correction/check remains required.** Obtain unchanged-oracle GREEN and applicable evidence before accepting privacy behavior or enabling Store composition. The prior findings are addressed at source level, not declared runtime-fixed. No old report or board state is superseded or edited.

Only this new report was written. After full report readback and final input/checksum verification, review ownership/read-freeze is released to the coordinator. No source/test fix, further assignment, merge, activation or release authorization follows.
