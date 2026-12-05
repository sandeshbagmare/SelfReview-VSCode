# T-029 tiny-read allocation author handoff

2026-12-05. **Bounded native source candidate only; no author acceptance, fresh native execution or release approval. Release remains No-go.**

## Authority, provenance and bounded plan

Worktree `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-029-tiny-read-20261205`, branch `feature/T-029-tiny-read-20261205`, starting clean HEAD `cb8af4b023c8d4d0437c675d518bffa3218725c7`, tree `59579cd69ae6d37aafd65ae4aee04c1d3cd99bc8`. No candidate commit is created. The assignment reports independent genuine-resource-RED review PASS and explicitly authorizes only this allocation window; historical native freezes remain applicable outside it.

Only owned paths:

- `native/store-cleanup/store_cleanup.cc`: shared bounded read scratch allocation and observed oversize classification only.
- `docs/reports/T-029-tiny-read-allocation-20261205.md`: this new author report.

Read AGENTS, PROJECT, TASKS, STATUS, the owner scope decision, native author interface/error contract, safe-write and observed-container contracts, relevant native/runtime/resource reports, the entire native source, both `readSnapshot` callers, the TypeScript wrapper, existing native receiver/operation/wrapper unit cases and fixtures, and the fixed resource probe/child. No test, workflow, wrapper, ABI, schema, dependency, limit, timeout or host composition change is authorized.

The supplied description is the implementation scope; this small plan stays in the required report rather than creating an extra path:

- [x] Read caller/contracts and retained external RED evidence before any native edit; record initial source and held-file hashes.
- [x] Replace cap-sized scratch with checked observed-size-plus-one storage in shared `readSnapshot`; keep final sampled oversize as `EFBIG` before mismatch rejection.
- [x] Read back the exact native diff; freeze raw and LF-normalized source SHA-256, held-file hashes, edge analysis and outstanding gates. Perform only read-only Git/diff/check/hash operations, not runtime checks. These checkmarks record authoring/readback, not test acceptance.

## Existing test-first RESOURCE_RED inspected

Actual Linux CI [47477365912](https://github.com/sandeshbagmare/SelfReview-VSCode/actions/runs/47477365912), job `145539911245`, executed the unchanged addon at the exact starting HEAD. Retained `native-build.log` ends with `gyp info ok` and the normal packaged addon path; `build-receipt.json` binds compiler output to packaged binary SHA-256 `53fecd34ba95e855fc2bf8931295f67472374592e2f7b3e54282f1424a0fc665` and records the interposer build. The CI setup-failed attempt `47476287670` is historical, not substituted for this RED.

| Phase            | Actual bytes / requested cap | Largest traced addon-stack malloc | Physical result                                                                                 |
| ---------------- | ---------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------- |
| Positive control | 8192 / 8192                  | 8193                              | Exact bytes/identity and file/directory closure verified; child exit 0, no signal/process error |
| Tiny read        | 1024 / 16777216              | 16777217, above fixed 4096 bound  | Same successful physical checks and child exit 0; resource oracle alone reports RED             |

`result.json` records `RESOURCE_RED`, positive control PASS, both read receipts, unchanged inputs, and product/release false. Raw traces contain ready/done delimiters and the actual allocations. The probe source persists traces/process/read/build receipts and the result before its allocation assertion exits 1; setup failures instead exit 2. This report reads retained evidence, does not execute or independently re-sign the test, and treats the separately reported independent review as assignment authority.

External evidence is retained, not copied or modified, under `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261205/native-read-resource/47477365912/`; result and receipts are in `extracted/.test-out/native-read-resource/`.

| Evidence file              | Read-back SHA-256                                                  |
| -------------------------- | ------------------------------------------------------------------ |
| `artifact-15914344390.zip` | `5af228ff45ddfa6b7a232355e04363004ce79f4b1d6eacf217df7b82cb4091a3` |
| `result.json`              | `1c6407148a7d27c3ab7115946bc2e35625bfb7191a64341125c2057b72794715` |
| `positive.trace.jsonl`     | `577e39697dd150845f86a48b183418cd26e3889a8d0a17eca3816481344fd9dd` |
| `tiny.trace.jsonl`         | `d4d8f1a00820db4431a0d2fec1b9ba01b9efcfbb76f4a2176d0f72c406f61e3d` |

## Root cause and selected change

The starting `SafeHandle::readSnapshot` constructs `std::vector<uint8_t> bytes(limit + 1)` after checking the retained file size. The 16-MiB cap is a permission ceiling, not the observed file length; a 1-KiB file consequently requests 16777217 scratch bytes. Both native `read(limit)` and `readNoFollow(name, limit)` use this single implementation.

Use `static_cast<size_t>(before.size) + 1` only after the existing `before.size > limit` rejection. Both callers already use `safeLimit` to require a finite integral `0 <= limit <= kMaxFileBytes` (16777216). Thus the uint64-to-size_t cast is range checked by the cap, and addition is bounded by 16777217 on supported platforms. No new helper, dynamic growth loop, cache, retry, allocation framework or dependency is needed. The one extra byte remains a growth/EOF sentinel, not returned data.

Keep `total > limit` and also reject a final sampled `after.size > limit` with the existing non-mutating `safeError(env, "EFBIG", "read")`. Without the latter, growth beyond the cap after the initial size sample would normally become `ESTALE` solely because the smaller scratch stops early. All identity, lineage, size/timestamp checks, native I/O error handling and exact-length Buffer copy remain in place.

## Caller impact and edge analysis

This is source reasoning, not executed edge-case coverage:

- `read` validates its argument and uses the existing retained file. `readNoFollow` still validates basename/cap, opens relative without following links, captures identity, calls the same snapshot path, rechecks the parent, returns its read-only file wrapper, and closes a newly retained file on exception. No wrapper/loader/legacy-cleanup behavior or public shape changes.
- Empty file/cap zero allocates one sentinel byte, attempts EOF, and can return only an empty Buffer after the same final checks. Nonempty file/cap zero fails initial `EFBIG` before scratch allocation. Invalid, negative, fractional, non-finite or over-global-cap arguments still fail `EINVAL` at the caller boundary.
- Unchanged files at the requested cap, including the full 16-MiB global cap, retain exactly size-plus-one storage. Initially oversize files fail `EFBIG` before allocation or reading. Positive-control scratch remains 8193; tiny-read scratch becomes 1025 by code arithmetic, **not a fresh measured malloc result**.
- The existing short-read loop, POSIX `pread`/EINTR retry and Windows pointer reset/`ReadFile` handling remain unchanged. On an unchanged file, the final one-byte request observes EOF. A filled sentinel cannot become a successful truncated read: if `total > before.size`, then `before.size == after.size == total` cannot hold. The Buffer copy remains exactly `total`, never the vector extent or sentinel/padding.
- Observed shrinkage, short reads, in-cap growth or timestamp change still fail `ESTALE` through the existing before/after/total comparisons; observed final size above cap fails `EFBIG`. Post-read `fileInfo` still precedes these checks, preserving its authority/lineage/identity/error precedence. Closed/revoked handles still fail `EBADF` before allocation; unsafe identity/type/lineage still rejects through existing checks.
- A same-inode write that escapes the existing timestamp/size observations is still not excluded, especially with Windows last-write timestamp visibility. This is not an immutable snapshot, namespace lock or new concurrency guarantee. Higher-level independent byte verification/retention remains required; no validation or barrier is removed or cached.

### Concurrent growth classification boundary

For growth that remains above cap at the final sample, the added final-size check preserves explicit `EFBIG` even when scratch stops at the earlier size plus one. A within-cap mismatch remains `ESTALE`. Both errors retain operation `read`, `applied=false`, `mayHaveApplied=false` and nativeCode zero when raised by these checks; the wrapper continues to preserve those details. Initial validation, native OS errors and post-read lineage failures retain their existing precedence.

Exact error equivalence under every interleaving is **not** claimed. If a file transiently grows beyond cap, the old cap-plus-one scan might consume enough bytes to report `EFBIG` even after the file shrinks back; a smaller scan may instead detect the sentinel/size/timestamp mismatch as `ESTALE`. Conversely, growth after the scan but before the final stat can now be `EFBIG` where the old `total <= limit` path would have been `ESTALE`. These are detected-change failures, never successful partial data or an absence/conflict assertion. Preserving every historical race label would require additional scanning/observation and is outside this minimal allocation change. Independent review/testing must assess this explicit boundary; none is self-approved here.

## Freeze, held paths and checks

`git diff --numstat -- native/store-cleanup/store_cleanup.cc` returns exactly `2 2` for one file. The entire native change is these two replacements at lines 850 and 875:

```diff
-    std::vector<uint8_t> bytes(limit + 1);
+    std::vector<uint8_t> bytes(static_cast<size_t>(before.size) + 1);
-    if (total > limit) safeError(env, "EFBIG", "read");
+    if (total > limit || after.size > limit) safeError(env, "EFBIG", "read");
```

| Native source freeze              | SHA-256                                                            |
| --------------------------------- | ------------------------------------------------------------------ |
| Initial working raw bytes         | `59e662982d821ed98b221fb0eafe99c8bebffb9902a532519a184f1a35da3d50` |
| Initial LF-normalized bytes       | `5da7fe18baabff0e36b2f64fa01c7441a52850ce4a74cb0f5ebd66d2678fc1e9` |
| Candidate exact working raw bytes | `f94bc1449fcc3076109efe1d12f16da5744ffc05d39a403bc50a4e2f2d5c2fd6` |
| Candidate LF-normalized bytes     | `29efd26c1bcd593d46a1f1468fd3e32c29aa092a7ff00f6341ace0b98c05c933` |

Candidate source is 50370 working bytes, 1176 newline-terminated lines (1174 CRLF and the two edited LF lines). LF normalization is computed in memory, not written. Git emits the existing checkout-policy warning that LF will be replaced by CRLF the next time it touches this source. A future checkout must bind its actual raw bytes and the normalized hash rather than substitute one for the other. The report's own SHA-256 is supplied separately, avoiding a self-referential checksum.

All twenty sampled held paths match their pre-edit working-byte hashes, including these exact freezes:

| Held path                                                | Unchanged working-byte SHA-256                                     |
| -------------------------------------------------------- | ------------------------------------------------------------------ |
| `src/store/nativeSafeWrites.ts`                          | `8984b5ec5e780ec27b83b4c477b74901af7cb5f0f056ba3e5228a7dafcfd53e1` |
| `src/store/nativeCleanup.ts`                             | `ebf7d208fdff98f52a41770b14e008006d84f800247630d3a6bd5721b005c416` |
| `scripts/build-store-cleanup.mjs`                        | `319537509b2d1c899545500bc892221e23457372c4ef7284b1daa31fccc2ac30` |
| `native/store-cleanup/binding.gyp`                       | `2ca01d1c2be3d8c45e740f9626508b0d902cbb8ba40fe871357773c31ac2623e` |
| `package.json`                                           | `3f82affd2cb64dfbc0d8bbbca1a919bc54a2b6d5019d11d5995079015e4a6383` |
| `package-lock.json`                                      | `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993` |
| `tests/native-read-resource/allocator-trace.c`           | `f2babdb200d90cde49404a60e1162a4a5f6d996d4e4669e02d604aeca73768f3` |
| `tests/native-read-resource/probe.cjs`                   | `5aabdd7e1bcd62e35e69445efe9abd9f3a2cb60ca901523af10b23c50afdad7d` |
| `tests/native-read-resource/read-child.cjs`              | `d2a56dedda101ab1a5bc66c6b6e6e9f2e52d613dd979bf95a3f164879b1a0035` |
| `.github/workflows/native-read-resource.yml`             | `79afb99deb456f986cf067b5a6d472152148fe162501857b14cce31049433556` |
| `.github/workflows/verify.yml`                           | `cddaf9959e5d94e49cb610589fdd276aaf245da26f570e45022f76ce001e2e64` |
| `tests/unit/comments/native-safe-operations.test.ts`     | `22bd16b632f06f5b3308248978698f1c5514a2ff647bb5aa8ba3b66b772795c4` |
| `tests/fixtures/native-safe-operations.cjs`              | `ee2306d2f0c37bc84ededd0c17b8032f057b709eff40237a8efdba371f7efd63` |
| `tests/unit/comments/native-safe-receiver.test.ts`       | `c45a42e86319ef922e72b54dab0fdf0fc01e0e8793cd665f1e48b1c04b3f876b` |
| `tests/fixtures/native-safe-receiver.cjs`                | `cff8f03c50aa61dc5e1a44da59f2e39a9264970d374787009f8945c5da2dcd0f` |
| `tests/unit/comments/native-safe-writes-wrapper.test.ts` | `f1363981181742e94e34dbf64ec5b46994b3934da0f877c9ab158d552d6e979f` |
| `AGENTS.md`                                              | `b88d109dfbcc45d21b27cd730c6fdfd6d47686f9b6f8ded810f2652d495ef52f` |
| `PROJECT.md`                                             | `59200f7c73ae43bc902cbdfe2764ea25bb692d1e0566b02a4d6bd5ae349f4d37` |
| `TASKS.md`                                               | `c068defb59f2a90b964d29f1ba8192f0eab53ce2ae2a2e982a02702eddb9e40e` |
| `STATUS.md`                                              | `c3fc7e03286ae41fa9f9966234e1fddc8cb8f0d2f3c4f5720bef849983fb834e` |

Performed checks: source/caller/report readback; SHA-256 reads; `git diff --check` exits 0 with only the newline-policy warning, no whitespace finding; `git diff --exit-code -- . ':(exclude)native/store-cleanup/store_cleanup.cc' ':(exclude)docs/reports/T-029-tiny-read-allocation-20261205.md'` exits 0/no output for every other tracked path. Status lists only modified native source and this untracked new report. Correctly quoted `git rev-parse HEAD 'HEAD^{tree}'` reconfirms the starting commit/tree. The preceding unquoted PowerShell brace expression produced a read-only revision-parsing error, then was corrected; it changed no repository data and is not a product-check failure.

The test packet remains pinned to the old source hash/branch/additions-only provenance. It must not be run unchanged against this candidate and called behavioral failure. Only the separate test owner may amend proven provenance after this source freeze; every fixed allocation bound, actual build/read/control/identity/closure oracle, failure classification, deadline and retained evidence rule stays mandatory.

## Readiness and unwaived work

No compiler, native binary, test, syntax check, npm/install/build, formatter/lint/typecheck, CI, commit, push, merge or delegation is executed by this author. Node24 pinning is unnecessary for read-only PowerShell/Git/hash work; any later actual checks must use the required pinned toolchain. Source readback and diff/hash checks are not runtime GREEN, independent review, tester sign-off or acceptance.

Independent source review of the frozen change is next; fresh exact-source normal native build/resource execution and native/Store regressions belong to the separate owners. Existing operation results remain **34/36** per unit/coverage invocation, with the Windows parent-schedule fixture unresolved. The full three-platform minimum/stable matrix, receiver/legacy/limits/fault/race/durability/editor gates remain mandatory. The assignment's current **51 compiler errors** and **four unchanged five-second runtime timeouts** remain open; older checked-in reports' 55-diagnostic snapshots are not a new current result. No memory RED proves timing speedup or fixes those timeouts. Original preservation, full tests/coverage/security/real UI/package gates, activation refusal and release **No-go** are unchanged.

This candidate adds no product feature and offers no author acceptance. After final frozen source/report readback and hash recheck, the author lease is released on return. Source and report are held for the separate review/test owners; no additional source edits or execution are authorized by this report.
