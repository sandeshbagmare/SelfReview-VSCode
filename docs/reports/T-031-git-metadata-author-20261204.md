# T-031 Git metadata privacy: author handoff

Date: 2026-12-04. **Uncommitted source-only candidate; independent review and execution pending. No GREEN, approval, activation or release acceptance. Release remains No-go.**

## Scope and baseline

- Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-031-store-metadata-20261204`.
- Branch: `feature/T-031-store-metadata-20261204`.
- Exact HEAD/base: `83d8f22998e920f09cfb0b005a3e0b7fec439ab3`; no commit, staging, branch/ref/index write or publication was performed.
- Owned changes only: `src/git/diffSnapshot.ts`, new pure `src/git/reviewMetadata.ts`, and this new report. The existing untracked `tests/unit/git/reviewMetadata.test.ts` is tester-owned and unchanged.
- Read `AGENTS.md`, `PROJECT.md`, `TASKS.md`, `STATUS.md`, the owner scope decision, `docs/plans/{architecture,git}.md`, `docs/architecture/contracts.md`, the entire snapshot/service/resolver/runner/repository modules, relevant controller capture/patch/selection flow, and existing Git regression sources.
- T-031 was already registered. No boards, contracts, Store, native code, controller, extension, tests, fixtures, ignore files, dependencies or configuration were edited. T-003 remains independently In test; there is no second T-003 source assignment or host metadata attestation here.

## Supplied behavioral RED, inspected before source changes

Canonical evidence is outside this checkout, under `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/`:

- `04-git-metadata-red-02`: exact Node `v24.22.3`, npm `11.20.0`, lock SHA-256 `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993`; exit **1**, seven semantic assertion failures, no input drift. Every case reached an actual diff document through normal GitService APIs. Durations were 1482–1760 ms, not timeouts.
- Cases: two untracked canonical/ASCII-alias cases retaining ordinary lookalikes; three independent indexed staged/working/root-commit captures; two real staged `R100` renames crossing the private boundary in opposite directions. Index/ignore/private raw-byte and visible patch/content assertions remain unchanged.
- `04-git-metadata-red-01` is retained: four semantic failures plus one combined-case 5000-ms timeout. The later split uses the same indexed assertions in three independent cases, not a raised timeout or weaker oracle. Original source remains at `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/T031-reviewMetadata-before-scope-split.ts`, SHA-256 `8365e8b6423b57c089c28e0f01f8993d6b71d4d165c1faa2da9d990174cd0abc`.
- Fresh read/hash comparison of all **310** entries in RED-02's before/after manifests found no recorded RED drift. Against current files, the only changed manifest entry is the owned `src/git/diffSnapshot.ts`; the new module/report were not in that manifest.

RED-02 evidence SHA-256:

| File | SHA-256 |
| --- | --- |
| `result.json` | `24dae616d40ad4a7ffdffd2185dfed15ae3f588e4ccea609087481d4bda0e139` |
| `stdout.log` | `6992cf5d4fa1fea0305de27e8f612de7a19dbf5b04d4467f9a8c86b6757529c5` |
| `stderr.log` | `af79c8734606d1fd047fe638211aad88f4106459e3794ff485fcac97b517d4d6` |
| `inputs-before.json` and `inputs-after.json`, identical | `5eb3074aa310fef31ba53b9a898f1d4db59a9504eab1fe77a394d7ee82bb2380` |

## Root cause, policy and minimal source change

The baseline private predicate was called only at `diffSnapshot.ts:599,865`, both for untracked paths. Indexed worktree reads, committed/raw tree differences and rename sources bypassed it; combined diff output and blob capture occurred before any indexed exclusion.

`reviewMetadata.ts` exports documented `isLocalReviewData(path: string): boolean` with no imports or I/O. It classifies already-validated repository-relative, forward-slash Git paths, not arbitrary filesystem paths. Only ASCII A–Z are folded for conservative reserved-name matching on every platform. Existing exact review/comments/lock roles, session/recovery descendant rules and the UUID-temp pattern are preserved. Added roles are the exact root `.selfreview-safe-write-v1.anchor` leaf and the exact `.selfreview/transactions-observed-v1` node plus slash-delimited descendants. The policy does not hide all `.selfreview/**`, rewrite separators, resolve dot segments, decode URLs, validate paths or grant filesystem authority. Ordinary suffix/version/nested lookalikes remain outside these fixed roles.

The production diff is **50 added / 13 removed lines** in `diffSnapshot.ts` plus the **21-line** new pure module, with no unrelated refactor:

1. Import the shared predicate; use a small private `isReviewFile` adapter that checks **both** old/new paths.
2. Filter validated index entries before tracked/gitlink worktree fingerprints, attribute inputs and alternate-index worktree selection. Filter immutable-tree attribute paths and retain the same untracked policy on initial/final scans. The full original index bytes/metadata and existing whole-index stale checks remain intact.
3. Read raw-only tree comparison metadata before requesting patch/blob payloads. Keep whole native rename pairs, then limit combined diff pathspecs to admitted old/new paths only when exclusions exist. With no admitted files, do not request patch output or blobs.
4. A literal Git pathspec can include descendants. If an admitted path also selects an excluded entry or its ancestor, refuse with the existing `notAllowed/git.unsupportedPath` rather than capture that private payload or silently drop ordinary data.
5. Require ordinary combined raw records to match the admitted preflight records; reject unexpected private endpoints in either presentation. Existing raw/numstat order/count/path checks and patch-count parsing are unchanged; no independently filtered arrays or index-based misalignment are introduced.
6. Only admitted records reach `blobs`, visible maps/counts, opaque file IDs and the captured file map. Ordinary Git canonicalization, underlying trees, isolated temporary index/object writes and retained content/patch/context reads remain on the existing path. No new GitService method, capability callback, dependency or profile was added.

Raw path/OID/index metadata still passes through existing validation and metadata/output budgets; this is not a claim that Git internally avoids reading objects during rename detection. Private worktree file bodies are omitted from the explicit fingerprint/add selection, and excluded tree entries are omitted before patch/blob requests and retained-payload bounds. The user's index/tree/worktree/ignore files are not rewritten by this change.

## Caller and selection trace

- Before: exactly two `isLocalReviewData` callers, both the untracked filters above. After: the only importing source is `diffSnapshot.ts:23`; calls are its old/new adapter (`93–97`), index filter (`589–591`), initial untracked filter (`592–596`), immutable attribute path filter (`625`) and final untracked filter (`902`). No host imports/optimistic attestation.
- `GitServiceImpl.getDiff:189–269` resolves the scope then calls `captureSnapshot` at `222`, publishes only a successful captured result and preserves its existing retention/cancellation rules. Repeated captures take this same policy path.
- `captureSnapshot:544` admits raw records at `752–775`, requests checked combined output at `776–827`, captures blobs at `853`, and allocates file IDs only at `946`.
- `GitServiceImpl.captured:275–287`, `getFileContent:300–315`, `getFilePatch:316–323` and `getContext:324–366` resolve only the captured file map; none accepts a path or rereads live files. They need no new route when private records never enter that map.
- `reviewController.getDiff:663–720` uses this service; `getPatch:721–770` requires membership in the current document. Inline selection at `807–840` selects from that same document, reads the captured patch and then captured context. No controller/host wiring was changed.

## Frozen source and test inputs

SHA-256 identifies file bytes, not a build or successful test. Baseline `diffSnapshot.ts` was `dc8976bcdae5bdc5ec9419f1602f704e6e01eb0dd53dd83a7ebb470e851ebec6`. Current freeze:

| Path | SHA-256 |
| --- | --- |
| `src/git/diffSnapshot.ts` | `8dc7d17720e73d696b8f10a9da787bd725ec80e72b700c804b2be3f640225535` |
| `src/git/reviewMetadata.ts` | `49c51c05e7f440b5b66c601f633d207d6ba296b6fe56f0eb8484af8b84e8bd20` |
| `src/git/GitServiceImpl.ts` | `9f55494b5306cfc0cfb1bd175ff98021765fea9d136fd8956954c08b791201c3` |
| `src/git/repositories.ts` | `8c14f98dbe722fe6ef9267000a9520d9b32c2affd0fb9fef52b57f0772bd14c0` |
| `src/git/scopes.ts` | `94bfb472f5c833963dfad9b667c779698efafe288159c4cf0aca0c92eaee0af4` |
| `src/git/runner.ts` | `a279187c0d23c01201ef8aabfc97bad2ea972c36a0f9c7cafa555fdeb415c92b` |
| `src/shared/git.ts` | `3a6192f0d775483ddff50abf8c059583203597351b3c950d902ebc54c6866099` |
| `src/panel/reviewController.ts` | `ddc0f5e896414e49b79634660c33841b713aceb1fc5efb7ba9ec275e90e54124` |
| `tests/unit/git/reviewMetadata.test.ts` | `4ec4caeb3c4dcad2bfbe288c604c2eb7b51336944b53400c0d09e6c46bc349f7` |
| `tests/fixtures/git-scopes.ts` | `8e365501af56480edee4022b7ecb004f3614b7f25f95e8fcd52008638356cd21` |
| `tests/unit/git/scopes.test.ts` | `c1a6e61be6f280b98ca17fad2128b3ae42ebade336f33c54d708c15e7c2a1ec0` |
| `tests/unit/git/capturedContent.test.ts` | `2859a92512753df5a6caf884ecaae660bbf8bd160741991c1ec940a6f371e14f` |
| `tests/unit/git/metadataErrors.test.ts` | `4923d4c028199334c072614781b704c532bcb2ef2c0b52dad6962a7bd1649ad4` |
| `tests/unit/git/interference.test.ts` | `50273198102c240d1ff7102a127c7c8d9a188433830ae0489a5130f18d47572a` |
| `tests/unit/git/isolation.test.ts` | `138579dc5cd255f8afa997c80e4191747f797ad5c7f3f2969e94e7c19d9f35d8` |
| `tests/unit/git/nativeCapture.test.ts` | `e16b4438ce6ea87b623089c42b98bbfbf5dfe60c48f8478620d795e187585a23` |
| `tests/unit/git/performance.test.ts` | `9326fd356ee2aab93dffd6d0e1279e4318834d38fce9f5eb5039c95f9c0f0532` |
| `package.json` | `3f82affd2cb64dfbc0d8bbbca1a919bc54a2b6d5019d11d5995079015e4a6383` |
| `package-lock.json` | `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993` |
| `vitest.config.mts` | `3ec8d3ef12f8324fa214817272607f0e45833f632aa7c0c8a55aec0359278758` |
| `tsconfig.json` | `6890b0047abcffa0152352bc88d9595d4f22638171195ed5969bf0ae599a8078` |
| `tsconfig.tests.json` | `0e14bb7d3bc8022304364792df34e8b3dab955c3c45eb3bdce8d4c92eb6b6014` |
| `tsconfig.webview.json` | `9ba5bb5a40f022286ca93dc530d1fc4ff543262ed263a6c729c47286641bcf19` |
| `eslint.config.mjs` | `2eff42fa16b1345cecc6385975ab810c07861cf688becf76db08e5108aa0744a` |
| `.gitignore` | `026a0064bc47a39ae5a3e2e07b3007dbc9b3b61ab58587fdbdf10ba3ab212509` |

All other RED-02 input hashes remain those in the identical 310-entry manifests above. No test/fixture/assertion/timeout was edited.

## Author checks, concerns and next gates

- Only permitted source formatting was executed: `C:/Users/bagma/AppData/Local/npm-cache/_npx/c9870267d9e0f935/node_modules/node/bin/node.exe` was checked as `v24.22.3`, then used directly with the existing `node_modules/prettier/bin/prettier.cjs --write src/git/diffSnapshot.ts src/git/reviewMetadata.ts`. Exit 0; subsequent `--check` on the same two paths exited 0 with `All matched files use Prettier code style!`. No host Node 26 was used.
- Read-only Git status/diff/HEAD and PowerShell file hashes establish this source freeze, not correctness. No tests, typecheck, lint, build, install, native execution, CI query, Git write or delegation was performed. No runtime GREEN or independent review is claimed.
- The raw-only preflight adds a Git process. With indexed exclusions, admitted paths become literal command arguments; cross-platform argument-size/performance limits and native rename pairing after path restriction need independent execution. Unexpected ordinary pairing changes refuse via existing metadata errors rather than publish a misaligned snapshot.
- File-to-directory ancestor collisions deliberately refuse before patch requests. This is not a new exclusion of ordinary `.selfreview` files; the coordinator should exercise the refusal and ordinary lookalikes independently.
- The supplied real `R100` tests cover staged renames, not unstaged moves to/from untracked destinations. Working capture builds its tree only from admitted paths; a private source left in the copied index can make an ordinary untracked destination appear as an addition. This fixed-role policy is not content/provenance tracking after bytes move to an ordinary path. Review that boundary before any broader privacy/rename attestation; no new API or optimistic assertion is introduced to conceal this gap.
- Exact reserved nodes, indexed ASCII aliases, legacy roles, private-only snapshots, whitespace presentation, recapture/private churn, deletion/type changes and immutable range/branch captures need applicable independent coverage beyond the seven inspected RED cases. Existing full-index freshness and malformed/unmerged metadata refusals are intentionally retained.
- Coordinator/separate reviewer own actual-Git GREEN and regression execution, strict TypeScript/lint/build/coverage, applicable native/UI/platform/editor gates and any later production-host composition. No host activation, stronger metadata capability claim, feature verification or release Go follows from this author handoff.
