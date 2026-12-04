# T-031 Git metadata independent source and test review

Date: 2026-12-04. **Verdict: BLOCK — fix findings 1–2 before source-scope acceptance.** Both findings are concrete static traces, **not newly executed behavioral REDs**. The seven supplied actual-Git tests and additional 19-case policy test have sound source oracles for their stated coverage; they do not cover the two traces below. No journal/native/product or release acceptance follows.

## What this change does

The candidate extracts a fixed private-path policy and applies it before worktree body selection and before retaining diff patches/blobs. A raw-only Git preflight excludes whole rename records touching a reserved old or new path; a later filtered comparison supplies the existing captured-file/selection route. It changes no host permission, Store composition, public interface, real index or ignore-file policy.

## Scope, baseline and evidence boundaries

- Reviewed worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-031-store-metadata-20261204`; registered branch `feature/T-031-store-metadata-20261204`; HEAD/base `83d8f22998e920f09cfb0b005a3e0b7fec439ab3`. The candidate is working bytes, **not** that HEAD tree.
- Read the **complete 99-line** author handoff, the entire **1031-line** `diffSnapshot.ts`, **21-line** `reviewMetadata.ts`, **213-line** actual-Git test, and subsequently supplied **38-line** policy test. The complete 25-entry author manifest matches current bytes. The policy test independently matches its supplied `a0cf1c09…` freeze. The new input does not change either production file or the original seven-test hash.
- Read AGENTS/PROJECT/TASKS/STATUS, the owner decision, all boundary contracts and Git plan, relevant architecture storage/Git sections, and the container contract/review excerpts concerning fixed private roles and host authority. `TASKS.md:16` requires one fixed-role policy across capture/recapture/selection **including indexed and rename inputs**; `git.md:16,137–145,174–176` and `architecture.md:172–184` retain exact comparison/captured-read semantics. No staged-only rename exception is stated.
- Read the full service, runner, scope resolver, repository discovery, shared Git/diff models, extension composition and actual scope fixture. Controller inspection is bounded to `reviewController.ts:630–882`, including capture, current-document patch membership and inline selection/context. Read the entire existing scopes, captured-content, interference, isolation, native-canonicalization, malformed-metadata and performance test files. This is a relevant Git call-chain review, not a generic repository/native audit.
- Only **this new report** is owned/written. No source, tests, fixtures, old reports, boards, configuration or package files were edited. The prior T-030 test-source report (`01a0dd6b…`) and production BLOCK (`78d7075b…`) were not reopened or edited; their dispositions are not superseded.
- No tests, builds, typechecks, npm/native/formatter/lint execution, installs, CI actions/queries, Git mutations or delegation were performed. Permitted observations are source/document/receipt reads, read-only Git diff/status/HEAD, SHA-256 comparison and command-length arithmetic. The coordinator owns future execution and independent REDs before fixes.

## Must fix

### 1. High / privacy BLOCK — an unstaged private-to-ordinary rename is converted into an admitted addition

**Locations:** `diffSnapshot.ts:589–603,645–648,701–731,751–756,853,945–987`; `GitServiceImpl.ts:222–250,275–323`; `reviewController.ts:807–840`. The author explicitly identifies the underlying copied-index concern at handoff `:97`.

- **What this is:** Working capture excludes private index paths from `tracked` and `beforeRaw`, but copies the **full** index into its temporary index and leaves missing private entries there. That changes the comparison used for rename classification, not just which final records are displayed.
- **Problem:** A plain filesystem rename of an indexed anchor into a fresh ordinary filename leaves the old anchor in both temporary trees. The raw preflight can therefore see only an ordinary addition, not the canonical index-to-working-plus-untracked `R100` with a private old endpoint. Its body/patch and an opaque selectable file ID are then admitted.
- **Smallest correction direction:** Preserve metadata-only knowledge of missing private indexed paths when building/revalidating the temporary working comparison, without adding private bodies to the worktree fingerprint/add selection. Keep full live-index freshness, the real index unchanged, and whole native old/new pairing before patch/blob/ID retention. A narrowly derived temporary-index removal is distinct from deleting a user file or implementing content-taint tracking; the precise correction needs its independently failing case first.
- **If skipped:** The claimed indexed/rename exclusion is false for the included working flow, and comment selection can reach the reclassified journal bytes. An author-note limitation is not a waiver of `TASKS.md:16`.

**Concrete static schedule, not execution:**

1. In a fresh normal repository, commit a unique plain-text marker at `.selfreview-safe-write-v1.anchor` plus ordinary `visible.txt` and an unchanged ignore file. Do **not** stage anything afterward. Physically rename the anchor to fresh `renamed-metadata.txt`; edit only visible.txt separately. Record source absence, exact destination bytes and the real index bytes.
2. `ls-files --stage` still contains the private anchor. `:589–591` removes it before creating `tracked`; `ls-files --others` admits the ordinary destination. `beforeRaw` therefore fingerprints only admitted ordinary inputs and never records the missing private source.
3. `:703–713` copies the full original index and records base `indexTree`. `:714–730` cannot remove the omitted private source and adds only ordinary selected paths. Tip contains **both** the stale anchor entry and its new ordinary copy. This is not the actual missing-source working state.
4. With no source deletion in that manufactured comparison, `--find-renames=50%` has no private source to pair with the ordinary addition. `isReviewFile` approves it, and the full-index/ordinary-worktree freshness checks all still pass. `blobs` obtains its marker, `:946` creates its file ID, and `getFileContent/getFilePatch/getContext` serve it from the captured map. The controller's membership checks do not repair an incorrectly admitted member.
5. The required independent case should confirm the **true** comparison's unique `R100` with an independently prepared, test-owned alternate index reflecting the real missing source plus untracked destination; never stage/delete the real case's index to manufacture the oracle. Through normal GitService working capture, require only the visible control, exact moved marker/index/ignore preservation, and no admitted destination ID. The current two rename tests explicitly stage both halves (`reviewMetadata.test.ts:169–213`) and cannot expose this schedule.

**Explicit policy decision:** This finding is **inside** the requested contract. The private old endpoint and exact unchanged destination belong to the same current index/working comparison; no prior-history search, inode ownership, arbitrary byte matching or permanent secrecy label is needed. It is not the separate case of an ordinary copy remaining after the private source still exists, or content moved to an ordinary role before both compared endpoints and no longer represented by a private endpoint. Those are outside fixed-role/native-pair exclusion. The handoff's broader “not provenance tracking” statement correctly limits general taint claims, but does not justify suppressing this current missing-source observation before native rename classification.

### 2. Major / delivery BLOCK — one private diff entry makes ordinary path arguments exceed Windows limits

**Locations:** `diffSnapshot.ts:757–775,783–795`; `runner.ts:205–242,300–308`; `tests/unit/git/performance.test.ts:18–30,42–51`; `PROJECT.md:53`.

- **What this is:** If any raw pair is excluded, every admitted old/new path is expanded into a single diff command line. Existing worktree add/attribute/blob inputs use bounded stdin mechanisms; this new selection does not.
- **Problem:** A small-content 300-file snapshot with ordinary 120-character leaf names and one changed indexed private anchor exceeds Windows' 32,767-character process command line. No shell is required for that limit. The second diff cannot start, so an otherwise valid metadata-excluded snapshot fails instead of producing its ordinary files.
- **Smallest correction direction:** Retain the paired raw preflight, but use a proven bounded native selection/request strategy rather than expanding all ordinary paths in one command. Preserve old/new pairs and raw/numstat/hunk validation for every returned part. Do not truncate paths, hide extra ordinary files, weaken pairing, invent a `git diff` stdin-pathspec option, or silently lower the existing workload to fit.
- **If skipped:** Metadata privacy changes operability based on unrelated ordinary filename lengths. A safe process failure is not delivery of the requested capture and cannot be called a privacy-scope PASS.

**Concrete static construction:** Commit 300 files named `f-000-` through `f-299-`, each followed by 110 ASCII `x` characters and `.txt`; each leaf is 120 characters. Commit an anchor too, change/stage one line in all ordinary files and the anchor, then call normal `getDiff(staged)` (an analogous root-commit comparison also suffices). The preflight excludes the anchor and admits 300 ordinary records. Deduplication leaves 300 paths: **36,000 path characters / at least 36,299 including separators, before executable, flags and OIDs**. These are valid short-enough individual leaves with tiny bodies, well inside the source's file/capture budgets; the path list alone exceeds the platform process limit. `ProcessGitRunner` has no aggregate argument-length guard/transport; its error mapping cannot produce the requested document. Exact launch error/typed result and the independent actual-Git RED remain to be recorded by the coordinator, not invented here.

This finding is separate from elapsed-time performance. The unconditional extra preflight process may also increase ordinary, private-only and whitespace capture cost, but **no new two-second timing result** is supplied by source inspection or the seven old RED durations. Keep the existing 300-file/5000-line timing oracle; neither this review nor the author concern waives it or creates a new workload promise.

## Source assessment beyond the two findings

These are bounded source observations, not runtime PASSes.

| Obligation | Actual route / assessment |
| --- | --- |
| Small fixed policy | `reviewMetadata.ts:6–20` is one documented import-free/I/O-free boolean classifier, not a filesystem permission. It retains review/comments/lock, slash-delimited recovery/session descendants and the UUID temp pattern; adds the exact root anchor and exact index node/subtree. It does **not** hide all `.selfreview/**`, version/suffix/nested lookalikes, or decode `%2F`/normalize paths. |
| Conservative ASCII aliases | Only `[A-Z]` is folded; no locale or broad Unicode/path normalization is used. ASCII case aliases of reserved roles are private even on a case-sensitive filesystem, intentionally. Existing UUID-temp matching remains. Validation is still the caller's job. |
| Validate before classify | All index records pass `indexEntries` stage/path checks before filtering (`:98–109,589`); all untracked/tree paths pass `validPath` first; raw preflight validates both endpoints (`:110–143`). A private-looking malformed/unmerged record is not silently discarded as safe. |
| Worktree explicit body inputs | Filtered index/untracked paths determine tracked/gitlink worktree fingerprints, attribute inputs, removals and temporary add selection (`:589–648,714–730`); final ordinary path/fingerprint checks reuse the policy (`:896–921`). Finding 1 qualifies the manufactured comparison/missing-source case. No general promise that an ordinary alias's bytes can never equal private bytes follows. |
| Immutable and staged paths | Root/commit/range/branch scopes use resolved immutable endpoints (`scopes.ts:58–137`) and filtered tree attribute names (`:606–630`). Staged preserves the whole index tree. All scopes reach the same raw preflight and final captured map; no separate public-path read fallback exists. Finding 2 qualifies bounded selection on Windows. |
| Before explicit retained payload | Whole raw old/new records are selected at `:751–756` before the combined patch request, `blobs`, visible stats/summaries/file IDs and retained byte accounting. Excluded-only comparisons skip combined payload and blob requests. Native Git may internally read objects for rename detection; raw OIDs/index/config/attribute metadata still consume their existing metadata/output budgets. This is not “Git never touches a private object.” |
| Ancestor collisions | `:763–773` rejects an admitted literal path which would also select an excluded endpoint or its ancestor before the patch request. For example, a deleted ordinary `.selfreview` file versus a new private descendant cannot safely use `.selfreview` as a literal patch pathspec. Refusal avoids both private capture and pretending the ordinary change vanished. This new negative branch is not exercised by the seven cases. |
| Raw/stat/hunk alignment | Ordinary combined raw records must exactly match admitted preflight records; either presentation rejects private endpoints (`:815–821`). Existing numstat order/path/count checks and patch count parsing remain (`:145–185,823–825`). Arrays are not separately filtered after decoding. Whitespace presentation may omit ordinary hunks while retaining canonical files/content/freshness (`:828–853`); unexpected ordinary pairing refuses, not reindexes mismatched arrays. |
| Full-index freshness | Initial/final **unfiltered** index bytes and stage listings still compare (`:885–895`); index fingerprint still uses both complete inputs (`:1001–1006`). Private index interference must still cause stale capture. Ordinary worktree/HEAD/config/attributes/ref changes retain their checks. Private-only worktree churn is intentionally outside ordinary fingerprint inputs; it is not permission to ignore index changes. |
| Recapture and selection | Every getDiff reenters the same capture. Only successful snapshots are published (`GitServiceImpl.ts:189–269`); cached reads resolve only snapshot/file IDs (`:275–366`), never arbitrary paths. `reviewController.ts:663–770,807–840` restricts patches/selection to the current document. Correct initial exclusion is therefore sufficient for later reads, but cannot undo finding 1. |
| No user-index/ignore writes | Native capture writes only its owned temporary index/object directory via `CaptureStorage`; runner injects `GIT_INDEX_FILE`, object directory and quoted alternate (`runner.ts:185–236`). Source index/ignore files are not changed and no new fallback is added. Real staging mutations remain unavailable (`GitServiceImpl.ts:367–371`). |
| No optimistic host enablement | Repository search finds the sole policy importer in `diffSnapshot.ts`; `captureSnapshot` has the existing single service caller. Shared interfaces, controller, extension, Store/native code, options/defaults and callbacks are unchanged. This branch supplies no metadata attestation/Store activation and does not close T-030's composition or reconciliation gaps. |

## Test-source review and exact RED meaning

### Seven actual-Git cases — sound bounded oracles, not all privacy schedules

`reviewMetadata.test.ts` uses the real ProcessGitRunner/GitService and fresh normal Git repositories, not mocked successful diff records or an imported production predicate. `value()` rejects a typed/setup failure. Every case requires an exact nonempty ordinary file set, ordinary captured content, a captured patch with trusted new-path metadata, real index byte equality and unchanged ignore/private destination bytes. An empty successful diff or universal fail-closed refusal cannot pass. The positive patch check is metadata/readability, **not** a literal expected hunk-body assertion.

- Two untracked cases cover canonical and uppercase aliases plus four ordinary suffix/version/nested lookalikes.
- Three independent indexed cases cover staged, working and root commit, with different expected visible contents (`index`, `working`, `base`). These are the same assertions formerly grouped in one fixture; the new separation prevents snapshot-retention/timeout coupling, not an easier scope definition.
- Both staged boundary directions independently require actual `R100` from Git before capture (`:185–195`) and then only visible.txt. They prove neither unstaged moves nor general byte-provenance secrecy.
- The helper retains/prints a failed case's owned root. `onTestFailed` additionally guards cleanup/late fixture completion after an already failed test; it is not an allowed early-success branch for a live test. There is no skip, retry, `it.fails`, timeout raise, raw-index cleanup or ignore mutation. All deletion is limited to the fixture root after normal success.

Canonical inspected **RED-02** is the existing coordinator run, not this review's execution: Node24.22.3/npm11.20.0/lock `c7b0000b…`, exit 1, seven semantic file-set failures in **1482–1760 ms**, no timeout. All seven reached an actual document and failed its first path-set assertion; the later body/index/ignore/visible-content assertions were **not reached** by that RED and remain required for GREEN. Both 310-entry manifests are byte-identical; independent rehash finds only the production diffSnapshot entry changed since that run. New files are separately frozen below.

RED-01 remains retained with four semantic failures and the original combined indexed case's 5000-ms timeout. Read the full preserved 195-line pre-split source and inspected its complete diff against the current 213-line file: changes are failed-fixture retention and the same three indexed assertion/fixture sets split into individual cases. No assertion weakening or deadline change was found. The timeout itself is not a semantic privacy failure and was not retroactively called one.

### Added pure-policy cases — post-source coverage only

Read all 38 lines of `reviewMetadataPolicy.test.ts`, hash `a0cf1c09a6f3aa846b4de26eacec29818afc921646cfcf85388afe9df247caa7`. Its **19 literal cases** cover nine private roles with uppercase assertions for all nine, plus ten ordinary names including legacy-temp/version/suffix/nested/encoded-separator distinctions. Assertions call only the pure predicate and create no filesystem authority. This concretely covers the small policy's nontrivial role decisions; it is **not a pre-change RED**, an execution result, integration coverage, or either finding's missing case.

No concrete must-fix was established in those test sources within their stated scopes. Keep all seven real-Git and 19 pure cases unchanged while the coordinator adds the two independently authored failing schedules before any correction. A new suite-wide testing redesign or broad repository audit is not requested.

## Existing checks, performance and outstanding gates

- Read coordinator `04-git-metadata-typecheck-01/{result.json,stdout.log,stderr.log}`: Node24.22.3/npm11.20.0, same lock, exit 0; host TS, test TS and Svelte sequence, with Svelte **0 errors/0 warnings**. Independently compared/hashed all **312** before/after recorded inputs: byte-identical and no current recorded-input drift. These pin both production files and the seven-case test, but **do not contain the subsequently added policy test**. Do not extend that receipt to the new file without its own check evidence.
- Targeted lint/format success, including the additional policy file's existing pinned checks, is coordinator-reported; no separate lint/format receipt was located or execution repeated here. It is not runtime/behavioral evidence. This review does not revive the old T-030 compiler finding as a T-031 failure.
- The preflight unconditionally adds one process and an additional raw metadata representation, even when no path is excluded. It repeats rename analysis over immutable captured trees; it does not rerun ordinary clean filters for each patch consumer. With whitespace presentation there are preflight plus ordinary plus presentation diff calls. Actual capture timing, process overhead, payload headroom and cancellation under load remain unmeasured for these bytes.
- Retain `performance.test.ts:42–51`'s 301-visible-file / 5000-line / **<2000 ms** oracle. The seven earlier per-test durations include fixture/discovery work and are not that measurement. No inferred speed PASS/FAIL, raised timeout, smaller workload or waiver is recorded here. Finding 2 is a deterministic argument-size issue, not an invented timing result.
- The exact-node/private-only/whitespace/recapture/private-churn/deletion/type/ancestor-collision and malformed-raw/pairing branches need applicable independent evidence. Existing malformed-index (`metadataErrors.test.ts:14–59`), unmerged/ordinary interference, captured-read, native canonicalization, split-index/worktree, missing-side/binary/invalid-UTF-8 and budget tests retain their original meanings. This is a bounded outstanding-evidence list, not an additional generic must-fix in place of a concrete defect.
- Actual-Git GREEN for the changed-byte candidate, full suite/type/lint/build/security/coverage, current-flow performance, real UI and supported OS/editor/package gates remain. No callback may attest these paths safely from source review alone, and no Store/native/product approval or manager Go is supplied.

## Working-byte input manifest

SHA-256 identifies actual bytes, not a successful build or an all-source-reviewed commit. Full-file hashing does not enlarge the stated excerpt read scope. The 25-entry author manifest is retained verbatim in its own report; all values below were independently checked. The report's own checksum is supplied separately after readback.

| Worktree input | SHA-256 |
| --- | --- |
| `src/git/diffSnapshot.ts` | `8dc7d17720e73d696b8f10a9da787bd725ec80e72b700c804b2be3f640225535` |
| `src/git/reviewMetadata.ts` | `49c51c05e7f440b5b66c601f633d207d6ba296b6fe56f0eb8484af8b84e8bd20` |
| `tests/unit/git/reviewMetadata.test.ts` | `4ec4caeb3c4dcad2bfbe288c604c2eb7b51336944b53400c0d09e6c46bc349f7` |
| `tests/unit/git/reviewMetadataPolicy.test.ts` | `a0cf1c09a6f3aa846b4de26eacec29818afc921646cfcf85388afe9df247caa7` |
| `docs/reports/T-031-git-metadata-author-20261204.md` | `3be2c6f8315467f0c794ca78fa75c69eb142cd454a150b5d30ba1552f1c55705` |
| `src/git/GitServiceImpl.ts` | `9f55494b5306cfc0cfb1bd175ff98021765fea9d136fd8956954c08b791201c3` |
| `src/git/repositories.ts` | `8c14f98dbe722fe6ef9267000a9520d9b32c2affd0fb9fef52b57f0772bd14c0` |
| `src/git/scopes.ts` | `94bfb472f5c833963dfad9b667c779698efafe288159c4cf0aca0c92eaee0af4` |
| `src/git/runner.ts` | `a279187c0d23c01201ef8aabfc97bad2ea972c36a0f9c7cafa555fdeb415c92b` |
| `src/shared/git.ts` | `3a6192f0d775483ddff50abf8c059583203597351b3c950d902ebc54c6866099` |
| `src/shared/diff.ts` | `2ce396bbb64fbdc9ff1857b28640ab1a4286670e19b883a34172ad2b9e18d976` |
| `src/panel/reviewController.ts` | `ddc0f5e896414e49b79634660c33841b713aceb1fc5efb7ba9ec275e90e54124` |
| `src/extension.ts` | `bfe13dca69db2a9fc06e07fae56b536511b3561cbc294ca03ea1b0e45d539f18` |
| `tests/fixtures/git-scopes.ts` | `8e365501af56480edee4022b7ecb004f3614b7f25f95e8fcd52008638356cd21` |
| `tests/unit/git/scopes.test.ts` | `c1a6e61be6f280b98ca17fad2128b3ae42ebade336f33c54d708c15e7c2a1ec0` |
| `tests/unit/git/capturedContent.test.ts` | `2859a92512753df5a6caf884ecaae660bbf8bd160741991c1ec940a6f371e14f` |
| `tests/unit/git/metadataErrors.test.ts` | `4923d4c028199334c072614781b704c532bcb2ef2c0b52dad6962a7bd1649ad4` |
| `tests/unit/git/interference.test.ts` | `50273198102c240d1ff7102a127c7c8d9a188433830ae0489a5130f18d47572a` |
| `tests/unit/git/isolation.test.ts` | `138579dc5cd255f8afa997c80e4191747f797ad5c7f3f2969e94e7c19d9f35d8` |
| `tests/unit/git/nativeCapture.test.ts` | `e16b4438ce6ea87b623089c42b98bbfbf5dfe60c48f8478620d795e187585a23` |
| `tests/unit/git/performance.test.ts` | `9326fd356ee2aab93dffd6d0e1279e4318834d38fce9f5eb5039c95f9c0f0532` |
| `AGENTS.md` | `b88d109dfbcc45d21b27cd730c6fdfd6d47686f9b6f8ded810f2652d495ef52f` |
| `PROJECT.md` | `59200f7c73ae43bc902cbdfe2764ea25bb692d1e0566b02a4d6bd5ae349f4d37` |
| `TASKS.md` | `c27cb3ef58413f63f494e6a130d41b7e12fa4cffd833646dfc29c9089693c2f8` |
| `STATUS.md` | `e9972a04d6deaa9ec358ad98ba72a948a474ed39e3dc490e1f89ca1ebd1deb01` |
| `docs/reports/T-026-owner-scope-decision-20261202.md` | `13e0c8860461e60429f2d0522e1ec27a2641be8269a883a3f395b87942049a9a` |
| `docs/architecture/contracts.md` | `982dedf2aad1c6c01a36cf1fa94e6cf7546996394f05444d78f6aa93ffca2d87` |
| `docs/plans/architecture.md` | `01930dc331b0c6e9c19169c4a518aecd30cc9d3f916902c95e2ea260ea542e62` |
| `docs/plans/git.md` | `1dd69e554bbe61da5d1b96f72d074bf492b46dcc515345e7d2d234f66643506c` |
| `docs/superpowers/specs/2026-12-04-store-safe-write-container-alternative.md` | `656defb50a27e0280054ef3d1fea8632ce1356558bccbc0b8f3d5017e1e96854` |
| `docs/reports/T-006-safe-write-container-independent-review-20261204.md` | `8317579df63a8fb62f207fd74228d22c3b21c182dfd5e8323a049a51746790a4` |
| `package.json` | `3f82affd2cb64dfbc0d8bbbca1a919bc54a2b6d5019d11d5995079015e4a6383` |
| `package-lock.json` | `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993` |
| `vitest.config.mts` | `3ec8d3ef12f8324fa214817272607f0e45833f632aa7c0c8a55aec0359278758` |
| `tsconfig.json` | `6890b0047abcffa0152352bc88d9595d4f22638171195ed5969bf0ae599a8078` |
| `tsconfig.tests.json` | `0e14bb7d3bc8022304364792df34e8b3dab955c3c45eb3bdce8d4c92eb6b6014` |
| `tsconfig.webview.json` | `9ba5bb5a40f022286ca93dc530d1fc4ff543262ed263a6c729c47286641bcf19` |
| `eslint.config.mjs` | `2eff42fa16b1345cecc6385975ab810c07861cf688becf76db08e5108aa0744a` |
| `.gitignore` | `026a0064bc47a39ae5a3e2e07b3007dbc9b3b61ab58587fdbdf10ba3ab212509` |

External roots: **E** = `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201`; **S** = `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204`. The historical directory label is not the execution date: the receipts record December 4 UTC starts. Baseline source hash is the RED manifest's `dc8976bcdae5bdc5ec9419f1602f704e6e01eb0dd53dd83a7ebb470e851ebec6`.

| External input | SHA-256 |
| --- | --- |
| `E/04-git-metadata-red-01/result.json` | `9f7493698557769f357847e7348b32754b25642cc895ea5e822d65e7d3dd3921` |
| `E/04-git-metadata-red-01/stdout.log` | `025ad6ec0e812229552fbd1f70aa2627c47fdb310d8818f17107e33899b97dc3` |
| `E/04-git-metadata-red-01/stderr.log` | `d6a835f85c13d2d80550d689aa5cf883dcc3f456ad6c1fe606c689ae495f5d7d` |
| `E/04-git-metadata-red-01/inputs-before.json` | `7510320fed5395bef812954755eb07763a3e1dc9884d78c047b5c5c789b2cc68` |
| `E/04-git-metadata-red-01/inputs-after.json` | `7510320fed5395bef812954755eb07763a3e1dc9884d78c047b5c5c789b2cc68` |
| `E/04-git-metadata-red-02/result.json` | `24dae616d40ad4a7ffdffd2185dfed15ae3f588e4ccea609087481d4bda0e139` |
| `E/04-git-metadata-red-02/stdout.log` | `6992cf5d4fa1fea0305de27e8f612de7a19dbf5b04d4467f9a8c86b6757529c5` |
| `E/04-git-metadata-red-02/stderr.log` | `af79c8734606d1fd047fe638211aad88f4106459e3794ff485fcac97b517d4d6` |
| `E/04-git-metadata-red-02/inputs-before.json` | `5eb3074aa310fef31ba53b9a898f1d4db59a9504eab1fe77a394d7ee82bb2380` |
| `E/04-git-metadata-red-02/inputs-after.json` | `5eb3074aa310fef31ba53b9a898f1d4db59a9504eab1fe77a394d7ee82bb2380` |
| `S/T031-reviewMetadata-before-scope-split.ts` | `8365e8b6423b57c089c28e0f01f8993d6b71d4d165c1faa2da9d990174cd0abc` |
| `E/04-git-metadata-typecheck-01/result.json` | `006885022ff68b5af56a0f35f1b60ff9cc7d5ace59315e60038338f08fb08591` |
| `E/04-git-metadata-typecheck-01/stdout.log` | `60bc6a5cbd34e305c57c477b979f1210a50b2379ab7ea99b0c78c0e9f0b94a51` |
| `E/04-git-metadata-typecheck-01/stderr.log` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `E/04-git-metadata-typecheck-01/inputs-before.json` | `5e6e84080620b6c2230b3bae54c20e2a8aabbd85a67bb889707d6e81b9d6edf3` |
| `E/04-git-metadata-typecheck-01/inputs-after.json` | `5e6e84080620b6c2230b3bae54c20e2a8aabbd85a67bb889707d6e81b9d6edf3` |

## Disposition / release of review scope

**Source-only BLOCK on findings 1–2.** The classifier and the seven/19 supplied test-source scopes are not rejected or replaced. Obtain the two independent actual-Git failing schedules, correct only the bounded causes, re-freeze/re-review changed bytes, then obtain unchanged-oracle GREEN and the outstanding gates. No broad taint feature, new command, ignore mutation, optimistic callback or planning restart is authorized.

This report is the only output written. After final full readback, input rehash and report checksum, report ownership/read-freeze is released to the coordinator. No source/test fix, behavioral execution, board transition, T-003/T-030/native/product acceptance, merge or release Go is supplied. Whole-product release remains **No-go**.
