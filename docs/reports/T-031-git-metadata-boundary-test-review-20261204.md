# T-031 metadata boundary tests: independent source review

Date: 2026-12-04. **PASS-for-test-scope, source only.** No concrete must-fix found in the exact two-case file below. Its schedules and unconditional oracles address findings 1–2 of the existing source BLOCK. The cases remain **unexecuted**: this is neither behavioral RED/GREEN nor whole-privacy, journal/native, product or release acceptance. Production correction remains held until the coordinator independently captures the behavioral RED.

## What this change does / reviewed boundary

The new tests exercise an actual unstaged private-to-ordinary rename and a 300-long-path staged capture. The first uses a separate real-Git comparison as its rename oracle; the second observes the real process runner without changing its request or result. Neither substitutes a mocked successful diff or an injected command failure.

- Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-031-store-metadata-20261204`; branch `feature/T-031-store-metadata-20261204`; exact HEAD/base `83d8f22998e920f09cfb0b005a3e0b7fec439ab3`. Working production bytes are the frozen `8dc7d177…` / `49c51c05…` candidate, not the HEAD tree.
- Read **all 218 lines** of `tests/unit/git/reviewMetadataBoundaries.test.ts` (T below); its SHA-256 exactly matches `066c70bb0f8c4b47d94d817e617e2994d8a97187af44017f0a4638e0a70dc978`. Read the full unchanged 85-line fixture and full prior 172-line source review. Reread only the relevant snapshot (`:589–648,701–828`), service (`:189–325`), runner (`:151–344`) and installed signal/default-timeout declarations, plus current AGENTS and Vitest config. Earlier PROJECT/TASKS/STATUS/contract reads apply to the same rehashed bytes; no broader audit was restarted.
- Independently rehashed all **39 worktree inputs** in the prior source review: no drift. That report still hashes to `d6baab2c1752c22895707a509095b7369e4c93da11d54111fda6445a95ed23a2`; both source findings remain open. The old seven actual-Git cases and 19 pure-policy cases are unchanged. No old report, source, test, fixture, board or configuration was edited.

## Finding 1 schedule: actual unstaged R100, then unconditional privacy assertion

| Checkpoint | Source trace and assessment |
| --- | --- |
| Actual move and unchanged real index | T:37–46 commits the unique marker at the private anchor with ordinary visible/ignore controls, records real index bytes, then calls actual filesystem `rename` to the fresh ordinary destination. Only visible.txt is edited afterward; no real-index add/rm/commit follows. |
| Independent true comparison | T:48–80 copies that real index into `comparison.index` **outside the repository but inside the test-owned root**. Actual Git, with only a per-call `GIT_INDEX_FILE` override, adds exactly anchor/destination/visible using `--all`, reflecting the source deletion and destination addition. Actual cached name-status with both rename paths must be exactly `R100`. The expected result is a literal, not production parsing or a fabricated record. |
| No alternate-index contamination | The oracle spreads `fixture.env` into a new environment object; it does not mutate fixture/global environment. T:81–82 requires the **real** cached diff empty and its index byte-identical. Git may create ordinary objects in this owned fixture repository; only its alternate index is staged. The alternate index is outside the captured repository, and diagnostics are console-only, so neither adds an untracked comparison artifact. |
| Normal captured route | T:84–93 uses normal `GitServiceImpl` and `ProcessGitRunner({env: fixture.env})`, explicit discovery and working scope, with the test signal. `value()` fails on discovery/capture refusal; there is no early-refusal success alternative. The service uses the original real index, not the oracle's staged comparison. |
| Conditional leak diagnostic | If the moved destination is admitted, T:94–111 requires its exact marker through the captured file ID and a readable captured patch with its new-path metadata, then emits only a neutral diagnostic string. It does **not** make that admission acceptable. This verifies service file-ID/patch reachability, not an actual controller comment mutation or UI recording; the patch assertion is metadata/readability, not literal hunk-body equality. |
| Controls before final privacy oracle | T:112–134 unconditionally requires visible.txt with exact working content, the original index bytes, exact destination marker, source ENOENT and unchanged ignore bytes. T:135–137 then **unconditionally** requires the complete document path set to be only visible.txt. A marker leak cannot pass merely because its diagnostic branch ran, and a correct exclusion need not enter that branch. |

This is the bounded missing-private-source comparison from prior finding 1, not a demand for general content-taint tracking. The independent R100 assertion proves the intended same-comparison association when executed. It does not silently stage the actual capture's source/destination or turn the schedule into one of the existing staged-rename tests.

## Finding 2 schedule: valid long paths, real forwarding, universal delivery oracle

| Checkpoint | Source trace and assessment |
| --- | --- |
| Exact valid workload | T:145–159 constructs 300 unique ASCII leaf names of exactly 120 characters, tiny ordinary bodies and one anchor. After commit, all 300 ordinary files and the anchor change and are staged through the **short** `git add --all -- .` command. The source-loop fixture helpers also use short commit/add arguments, not an overflowing setup argument list. |
| Independent real-Git state control | T:160–166 uses short-argument actual `git diff --cached --name-only` and requires exactly anchor plus the 300 generated names before recording index bytes. Fixture Git's existing 4 MiB output bound readily represents this approximately 36 KiB name list; no bound was raised. |
| Forwarding is observational only | T:167–184 calls `await real.run(request)` with the **original complete request**, then returns the **same actual Result**. It changes no argument/input/signal/capture setting, does not intercept native Git failure with synthetic success, and supplies no special timeout/output options or mock error. An underlying rejection also propagates; there is no fallback. |
| Safe diagnostics | Only actual returned patch-diff results trigger the log: fixed kind, platform, argument count/character count, Result `ok`, and its existing sanitized typed error when present. No argument strings, cwd, patch/body bytes, native stderr or secret-bearing exception text are logged by this forwarder. The inspected runner constructs that error from fixed code/messageKey/retryable fields (`runner.ts:300–334`). Result `ok` is not itself a Git-exit-status assertion. |
| Normal API and preservation first | T:185–203 discovers normally, calls normal staged getDiff with the signal, then checks real index equality and exact private anchor/ignore bytes **before** the success assertion. A failure returned by the real capture is retained as a failure, not accepted as sufficient fail-closed behavior. |
| Unconditional cross-platform delivery | T:204–217 requires a successful result, exactly the 300 ordinary paths, count 300, and real captured content plus a readable patch for the first ordinary file. There is no Windows-only skip/expected-failure branch; `process.platform` is diagnostic only. This tests the same delivery contract on every platform, while the original overflow mechanism is platform-dependent. |

For the frozen source, the changed anchor ensures raw exclusion is nonempty, reaching `diffSnapshot.ts:757–775`'s all-admitted-path expansion and the actual combined patch command. The ordinary paths alone contribute 36,000 characters, already beyond Windows' process command-line limit before separators/flags. The logger's joined request-argument length is **not** a measurement of the complete OS-serialized command: it omits runner prefix/quoting/terminator. No assertion forces the flawed argument shape or an error after a later valid fix. Actual request/result receipts, not source prediction, must establish the first finding-specific runtime RED.

## Fixture isolation, failures, deadlines and limits of this PASS

- Each test awaits its own `createScopeFixture`; all setup and assertions are inside that test, with no hidden beforeAll/afterEach, skip, retry, `it.fails` or testTimeout override. The existing fixture clears inherited Git redirection, uses test-owned global/system configuration and hooks, and retains its explicit local config (`git-scopes.ts:25–64`). The alternate oracle inherits that isolation; the normal runner independently sanitizes its environment.
- T:17–31 checks the Vitest signal immediately before and after the case action. Any action failure or abort observed there is rethrown after printing the owned root; cleanup is reached only after normal successful action and final signal check. Recursive deletion targets only that freshly allocated fixture root, never a case-failed root or source checkout.
- These are boundary checks, **not** continuous cancellation of every setup Git/FS operation, an atomic abort/cleanup transaction, a guaranteed complete retained tree if cleanup itself fails, or a hard native-I/O deadline. Fixture creation failures are setup failures, not schedule evidence. Installed Vitest declares the context signal aborted on timeout/cancellation; unchanged Node-unit default remains 5000 ms. Existing helper/alternate execFile 20-second subprocess bounds and runner 15-second/16 MiB defaults are not raised and do not extend the test deadline.
- Missing Git, failed fixture/oracle/discovery, early capture refusal, wrong/absent R100, unexpected bytes and timeouts cannot pass either test. They also cannot automatically be called REDs for these two source findings. The coordinator must distinguish a reached semantic/privacy or actual argument-overflow failure from setup, cancellation and unrelated runtime errors, retaining failed roots and raw receipts.
- The first case's expected privacy assertion and the second's full successful-capture assertion are not relaxed to accept uncertainty or an empty result. The second samples one ordinary content/patch while requiring all 300 file paths; it is not every-file body-integrity evidence. Neither case measures the existing two-second/5000-line performance budget, proves all rename directions/scopes, tests the private role classifier comprehensively, or replaces the old seven/19 tests or full integration matrix.
- Pinned Prettier/targeted lint success is coordinator-reported only. This assignment ran **no** test, typecheck, lint, formatting, build, npm/native/CI operation or Git mutation and performed no delegation. Those static reports are not runtime acceptance. No fresh typecheck for this new file is claimed here.

## Exact input freeze

All paths below are relative to the reviewed worktree. Hashes identify bytes, not successful execution. Prior whole-source review inputs remain identified by the unchanged source report; only the stated excerpts were reread here. The new report's own checksum is provided separately after full readback and rehash.

| Input | SHA-256 |
| --- | --- |
| `tests/unit/git/reviewMetadataBoundaries.test.ts` | `066c70bb0f8c4b47d94d817e617e2994d8a97187af44017f0a4638e0a70dc978` |
| `docs/reports/T-031-git-metadata-independent-review-20261204.md` | `d6baab2c1752c22895707a509095b7369e4c93da11d54111fda6445a95ed23a2` |
| `src/git/diffSnapshot.ts` | `8dc7d17720e73d696b8f10a9da787bd725ec80e72b700c804b2be3f640225535` |
| `src/git/reviewMetadata.ts` | `49c51c05e7f440b5b66c601f633d207d6ba296b6fe56f0eb8484af8b84e8bd20` |
| `tests/fixtures/git-scopes.ts` | `8e365501af56480edee4022b7ecb004f3614b7f25f95e8fcd52008638356cd21` |
| `src/git/GitServiceImpl.ts` | `9f55494b5306cfc0cfb1bd175ff98021765fea9d136fd8956954c08b791201c3` |
| `src/git/runner.ts` | `a279187c0d23c01201ef8aabfc97bad2ea972c36a0f9c7cafa555fdeb415c92b` |
| `src/git/repositories.ts` | `8c14f98dbe722fe6ef9267000a9520d9b32c2affd0fb9fef52b57f0772bd14c0` |
| `src/git/scopes.ts` | `94bfb472f5c833963dfad9b667c779698efafe288159c4cf0aca0c92eaee0af4` |
| `src/shared/git.ts` | `3a6192f0d775483ddff50abf8c059583203597351b3c950d902ebc54c6866099` |
| `tests/unit/git/reviewMetadata.test.ts` | `4ec4caeb3c4dcad2bfbe288c604c2eb7b51336944b53400c0d09e6c46bc349f7` |
| `tests/unit/git/reviewMetadataPolicy.test.ts` | `a0cf1c09a6f3aa846b4de26eacec29818afc921646cfcf85388afe9df247caa7` |
| `vitest.config.mts` | `3ec8d3ef12f8324fa214817272607f0e45833f632aa7c0c8a55aec0359278758` |
| `package.json` | `3f82affd2cb64dfbc0d8bbbca1a919bc54a2b6d5019d11d5995079015e4a6383` |
| `package-lock.json` | `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993` |
| `node_modules/@vitest/runner/types.d.ts` | `1c53e1884dc6550ce179c68e9e3086f54af258fff39eb70274ea9294eb7ce6df` |
| `node_modules/@vitest/runner/dist/tasks.d-DEYaIMIu.d.ts` | `53cf4076f42b29b8d411259d168d51b3a0274c42c8814e5b44dfa8803a35d4fc` |
| `node_modules/vitest/dist/chunks/coverage.DM_a_rWm.js` | `e509f3cc1bd81ae6426265253fa926cbde02be5cebfe35b1df422017bffdca31` |
| `AGENTS.md` | `b88d109dfbcc45d21b27cd730c6fdfd6d47686f9b6f8ded810f2652d495ef52f` |
| `PROJECT.md` | `59200f7c73ae43bc902cbdfe2764ea25bb692d1e0566b02a4d6bd5ae349f4d37` |
| `TASKS.md` | `c27cb3ef58413f63f494e6a130d41b7e12fa4cffd833646dfc29c9089693c2f8` |
| `STATUS.md` | `e9972a04d6deaa9ec358ad98ba72a948a474ed39e3dc490e1f89ca1ebd1deb01` |
| `docs/architecture/contracts.md` | `982dedf2aad1c6c01a36cf1fa94e6cf7546996394f05444d78f6aa93ffca2d87` |
| `docs/plans/git.md` | `1dd69e554bbe61da5d1b96f72d074bf492b46dcc515345e7d2d234f66643506c` |

## Disposition / release

**PASS-for-test-scope only; no test-source correction requested.** The source BLOCK and both findings are unchanged. Actual independent behavioral RED is still required **before any production correction**, followed later by unchanged-oracle GREEN, source re-review and applicable full gates. No test/build/typecheck or native/product success is asserted.

Only this new report was written. After final full readback, input rehash and report checksum, report ownership/read-freeze is released to the coordinator. No other assignment, implementation, board transition, source approval, merge or release authorization follows. Whole-product release remains **No-go**.
