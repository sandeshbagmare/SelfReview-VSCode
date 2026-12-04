# T-031 independent boundary RED evidence

Date: 2026-12-04. **Two semantic assertion REDs; no privacy-scope or product acceptance.** Both findings in the independent source review were reproduced before assigning their production corrections. No timeout or missing-import failure is counted as a behavioral RED.

## Reviewed inputs and execution

- Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-031-store-metadata-20261204`, branch `feature/T-031-store-metadata-20261204`, HEAD `83d8f22998e920f09cfb0b005a3e0b7fec439ab3`. The tested source was the uncommitted candidate, not that HEAD tree.
- Tested `src/git/diffSnapshot.ts`: `8dc7d17720e73d696b8f10a9da787bd725ec80e72b700c804b2be3f640225535`; policy `src/git/reviewMetadata.ts`: `49c51c05e7f440b5b66c601f633d207d6ba296b6fe56f0eb8484af8b84e8bd20`.
- New independent `tests/unit/git/reviewMetadataBoundaries.test.ts`: `066c70bb0f8c4b47d94d817e617e2994d8a97187af44017f0a4638e0a70dc978`. Its separate source-only test review is `docs/reports/T-031-git-metadata-boundary-test-review-20261204.md`, SHA `167a378d6ad58e249b0b5b984f5a63ef8d6b1e22afe6a97d2e0992d4e6a75e6b`. The original seven integration and 19 pure-policy cases were not changed.
- Canonical receipt **R**: `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/04-git-metadata-boundary-red-01/`. Its historical parent-directory name is not the execution date.
- R records UTC `2026-12-04T01:39:42.571Z`–`01:39:50.232Z`, Node **24.22.3**, npm **11.20.0**, win32/x64, lock SHA `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993`, exit **1**, no tracked-input drift. Raw stdout/stderr and full before/after manifests are retained unchanged.
- Command: pinned coordinator `run-check.cjs`, this worktree, unique run name above, `run test:unit -- tests/unit/git/reviewMetadataBoundaries.test.ts --maxWorkers=1 --no-file-parallelism --reporter=verbose`. The original 5000-ms test budget was not overridden. Vitest completed **2/2 failed** in 4.39 seconds total; individual durations were 1862 and 2118 ms.
- The unaccepted pre-correction candidate, tests and original reports were exclusively preserved under **P**: `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/T031-review1-BLOCK-before/`; its seven-file `inputs.json` SHA is `c14a31fc9d434b3f13300bd7134b173cd8563a95dd8bfcb94bb954530efaf3c8`. Later working-byte changes do not replace R or P.

## Findings actually reached

### Unstaged private-to-ordinary rename

Fresh failed fixture: `C:/Users/bagma/AppData/Local/Temp/selfreview-scopes-AVJq9i` (retained).

The test committed a unique anchor plus ordinary control and ignore file, then physically moved the anchor to `renamed-metadata.txt` without staging either half in the real index. An independently copied, test-owned alternate index and real Git proved the exact `R100` pair. The real index remained byte-identical and its staged diff remained empty.

Normal GitService working capture nevertheless admitted the destination. The test read its exact private marker through the captured file ID and obtained its captured patch. The ordinary visible-content control, real-index equality, unchanged destination/ignore bytes and private-source absence all passed before the required final path-set assertion failed: expected only `visible.txt`, received `renamed-metadata.txt` plus `visible.txt`. Thus this is actual wrongly admitted body/patch/selection authority, not merely a filename-classifier observation.

### 300 ordinary long filenames

Fresh failed fixture: `C:/Users/bagma/AppData/Local/Temp/selfreview-scopes-23drHY` (retained).

Actual Git successfully prepared and independently listed 300 ordinary 120-character leaf names plus the changed staged private anchor. The real index, ignore file and private anchor bytes remained exact through normal staged getDiff. Its required successful-result assertion failed with `{ ok: false }`. Later 300-file/content/patch assertions were not reached and remain required for GREEN. The forwarding runner did not fabricate any failure or result.

An additional one-shot **read-only OS diagnostic**, P/`argv-probe.cjs` and `argv-probe-result.json`, used the same pinned Node and retained fixture, actual Git diff argument-array launch, literal paths and the safe runner-style preamble. It measured **36,739 argument characters** (36,299 in ordinary paths), **330 arguments**, **no process created**, constructor error **`ENAMETOOLONG` / errno `-4064` / syscall `spawn`**. Index and anchor SHA checks remained equal before/after. This is a separate constructor-boundary probe using `--cached`, not a claim that the full original getDiff request or its private error projection was recorded verbatim. It explains the absent post-call forwarding log and independently confirms the platform argument limit; no fixture, index, production source, binary or ignore file was changed by the probe.

## Disposition

The two original source-review findings remain BLOCK. Their narrowly bounded production corrections were assigned only after R completed and was read back. Correction, independent re-review, unchanged-oracle GREEN, existing Git regression/performance and full quality/platform/UI gates remain outstanding. No metadata-attestation callback, Store activation, feature verification, merge or release Go is authorized by these REDs.
