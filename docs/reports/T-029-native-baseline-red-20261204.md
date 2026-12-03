# T-029 actual native baseline RED

Date: December 4, 2026. **Behavioral RED retained; no native, storage or release acceptance.**

## Exact source and CI

- Candidate: `b23a32691409a8ac24460fe094766827d27213ac`, pushed non-force to `feature/T-006-safe-write-20261203` and verified against the remote ref. No tag, release or publication was created.
- Run: `47196081510`, attempt 1, terminal **failure**. The six jobs cover Windows/macOS/Linux with VS Code 1.90.0 and stable.
- All six **native builds**, **official extension-host protocol** steps and **actual VS Code UI** steps completed successfully. All six **unit** and **source-coverage** steps failed. These successful substeps are not a green matrix or product sign-off.
- Final full step/artifact metadata: `evidence/execution-20261204/ci-47196081510-1796331650452.json`, outside the checkout in the canonical evidence directory. The parsed three-OS summary is `ci-47196081510-three-os-red-summary.json` in that same directory.

The normalized Git content of the baseline C++ file hashes to `7a22f56f58aea653e20e1fccc6a5eb6781c843e91ab75f39ffe0bc30ab1ea7e8`. The earlier source-review manifest's `061b8f5e…` is a **working-file** hash before Git's line-ending normalization; these are different byte profiles, not interchangeable digests. No corrected source is assigned the baseline's build results.

## Real-addon receiver regression

The exact existing tests and isolated child fixture load the rebuilt packaged addon and validate it against the local compiler output before testing the receiver boundary. The four cases are one legitimate directory/file/closed-identity control and three invalid receivers: plain object, legacy native object and proxy.

Full logs from one job per OS record **4 cases / 3 failures**. The three named invalid cases fail, leaving the legitimate control passing. In particular, borrowing the getter onto the real legacy object **returns instead of rejecting** (`[BEHAVIORAL legacy]: expected 'returned' to be 'threw'`). This is an actual native behavioral defect, not an import failure, missing seam, VM substitute, timeout or claimed observed crash. Plain/proxy rejection also fails the strict typed/nonmutating-rejection criterion.

The original invalid-return assertion does not print the runtime binary digest on that failure path. The test checks source/binary consistency internally; no direct loaded-byte attestation is fabricated. A subsequent read-only download of exact artifact `15770688080` (`evidence-ubuntu-latest-1.90.0`) retained the Linux binary separately, verified its regular-file/ELF64 little-endian x86-64 format, and hashed its 149,912 bytes as **`955f8128553d68fda890c7d84fe63516b0a78f04a3427882023b43f8821d9012`**. Artifact name/ID/digest binding was rechecked before and after download. Receipt: `native-baseline-artifact-15770688080.receipt.json` in the external evidence directory. This is the downloaded CI-artifact digest, not a local build or another runtime execution. GitHub reports archive digest `fd6393ab991da6b6a4bef9265f8baedd5f704e6c98e9614315cf5d5c4339172b`; that archive digest was not independently recomputed. Downloaded code was not executed.

## Full-suite counts from retained logs

| Exact job | Unit | Coverage run, including component cases | Displayed overall line coverage |
| --- | --- | --- | --- |
| Ubuntu 1.90.0, `144574446764` | 6 failed / 691 passed, 697 total | 6 failed / 733 passed, 739 total | 88.25% |
| Windows 1.90.0, `144574446857` | 5 failed / 692 passed, 697 total | 5 failed / 734 passed, 739 total | 88.30% |
| macOS stable, `144574447076` | 6 failed / 691 passed, 697 total | 6 failed / 733 passed, 739 total | 88.28% |

Each OS has the three native receiver failures plus the original active/recovery data-loss failures. Linux/macOS additionally fail the strengthened descriptor case at `process-boundaries.test.ts:269`: the synchronized external bytes are not retained under a reachable name after resume. That is a **third actual storage-preservation RED**, not a stuck result waiter. Windows passes that case by the separately verified pre-mutation-refusal branch; it does not prove retained-inode support.

The displayed line percentages do not override failed tests or establish the critical-scope, package, performance, durability or release gates. The original test assertions, five-second defaults and CI limits were not weakened or raised.

## Retained log provenance

All paths below are under `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/`:

| File | Transport | SHA-256 |
| --- | --- | --- |
| `ci-47196081510-job-144574446764.log` | Direct API job log | `e6df3f4e0fa97071dbfae2251fbe0cd0cc7a136c57621c8c495a3057a3228525` |
| `ci-47196081510-job-144574446857.gh.log` | Full GitHub CLI log export | `a446d87f70ad54f7867729891abb470c6d4718c4e28d26644e9ed4e20bb7909c` |
| `ci-47196081510-job-144574447076.gh.log` | Full GitHub CLI log export | `c26c10b579b3ec75695d79afcde753f919b31f879d187f02714ac727f977350f` |

Each has a separate JSON receipt binding run, candidate, job, transport, byte count and log digest. Summary generation reread and verified each digest. ANSI/caret-control stripping was applied only while parsing summaries; the logs were left unchanged.

Some direct Azure-body reads failed or reached the bounded network deadline. Failure receipts were retained, then the existing GitHub CLI exported the completed jobs successfully with the same bounded network budget. This changed data-acquisition transport, not any product/test timeout or result. Credentials stayed in memory/child environment, never arguments or output; signed redirect URLs were not retained.

## Next gates

The getter author has frozen a separate 14-insertion/3-deletion candidate, working-file SHA `1dd6fd15fb366cfa03704befdcf43f6d37b7c8be0bd4fb97f2e9536fc445f491`. It is not built or behaviorally green. A resumed reviewer returned only the old freeze's BLOCK; that response is **not** current-candidate approval. The subsequent [fresh current-hash review](T-029-native-getter-independent-review-20261204.md) is **source-only PASS-for-fix-scope**, report SHA `d33e21d0ad252a4835192a7aef8851c7fcca8f4d4cb283dd8bf4fa01a58a15b4`. After its read-back/source-hash verification and release, the local branch was renamed in place to registered `feature/T-029-native-safe-writes-20261204`; the old pushed baseline ref remains. Runtime rebuild and unchanged-oracle GREEN still precede any finding closure.

The correction and bounded runtime-artifact diagnostic are committed as **`1b83eb3425cb689c63ea2f536447331fc3152efb`**. Its normalized Git C++ SHA-256 is `5da7fe18baabff0e36b2f64fa01c7441a52850ce4a74cb0f5ebd66d2678fc1e9`; the reviewed working bytes remain `1dd6fd15…`. The parent test is now `c45a42e86319ef922e72b54dab0fdf0fc01e0e8793cd665f1e48b1c04b3f876b` solely from eight parent-console lines after the exact case-marker assertion; the child fixture and all oracles/deadlines are unchanged. Its [independent diagnostic review](T-029-native-artifact-diagnostic-review-20261204.md) is PASS for that delta only, report SHA `65660b6c75409f651c4e5d079bdcf39c587fca37cd36fbb7a74728328a2a3dcc`. Pinned `04-native-getter-log-typecheck-01` passed with no input drift; targeted diagnostic ESLint/Prettier and staged diff checks passed. No local native rebuild or execution is claimed. Fresh authenticated intended-account/repository push scope was verified before the changed-source push.

T-030's isolated journal integration addresses the three storage failures against the independently accepted **design-only** observed-container contract. Native capability, guarded constructor/adapter integration, real fault/crash/race evidence, resource costs and the complete final release gates remain open. Historical T-005 backend evidence does not waive these current failures. **Release remains No-go.**
