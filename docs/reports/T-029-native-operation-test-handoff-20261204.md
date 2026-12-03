# T-029 actual-native operation test author handoff

Date: 2026-12-04. **AUTHORED / UNEXECUTED; pending independent review and actual native execution. No runtime GREEN, production approval or task acceptance.**

## Scope and baseline

Primary: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-006-safe-write-20261203`; observed branch `feature/T-029-native-safe-writes-20261204`, HEAD `a7b0d75c644fdcbe40bdf4ed3a39597bad2e42a6`. The getter correction is in `1b83eb3425cb689c63ea2f536447331fc3152efb`. Read the current board checkpoint, raw C++ safe-handle implementation, NativeStore interfaces, existing actual-receiver harness and observed-container design limits. AGENTS/PROJECT remain unchanged governing inputs from the preceding assignment.

Only the three new files named in this handoff are owned. No production, existing test/fixture/helper, prior report, board, configuration, package or workflow was edited. The two earlier independent review reports remain frozen; this test-author handoff does not reapprove them or the C++ implementation.

## Requested contract encoded, not runtime acceptance

Each row is one bounded, separately named child process. The regression is the observable wrong effect or missing authority check in the last column, not a mock call or source-text match.

| Case                   | Intended regression oracle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `exclusive-io`         | Real exclusive file creation, initial write, append and bounded read match filesystem BigInt identity and literal bytes. A second initial write is non-mutating EPERM. After owned-file sync/close and namespace barrier, reopen read/sync-only and require file sync; this is not substituted by the initial owned-file flush. Reopened raw writeAll/append must reject with EPERM and unchanged bytes; undersized reads reject EFBIG.                                                                      |
| `collisions-move`      | Existing destination creation and no-replace move collisions retain both actual source and destination identities/bytes. Successful cross-directory no-replace move removes only the source name and retains its exact identity/bytes at the vacant destination. Flush both changed namespaces, reopen the moved file and require its final sync.                                                                                                                                                            |
| `observed-directories` | Open a pre-existing nonempty observed directory by expected BigInt identity, capture a createChild result's actual opened identity, and perform parent/child namespace barriers. Preserve foreign notes; require complete bounded listing, E2BIG rather than a prefix, ESTALE on expected-identity mismatch and EBADF on closed capability/ancestor revocation. No mkdir-origin assertion or directory ownership inference.                                                                                  |
| `invalid-leaves`       | Eleven fixed portable negatives: empty/dot/dot-dot, slash/backslash traversal to owned-envelope sentinels, stream colon, NUL, reserved DOS stem, trailing dot, overlength and unpaired surrogate. Exercise the six leaf boundaries including both move operands; require non-mutating EINVAL, with exact outside-native-root guard bytes/names and all original identities preserved. This is a fixed contract table, not fuzzing.                                                                           |
| `authority`            | A real directory used as a file-read receiver rejects EBADF. Plain/legacy/proxy move targets reject EINVAL before target unwrap; a correctly tagged file target rejects EBADF, and a same-source/same-target-name move rejects EINVAL. Mutating receivers are always genuine safe directories; no borrowed mutating member is invoked on foreign native pointers. Existing getter receiver tests are unchanged.                                                                                              |
| `parent-replacement`   | Rename the captured bootstrap directory and install an ordinary replacement: a new relative exclusive write must remain in the captured original, never the replacement. Separately replace a captured descendant: create, namespace sync, retained-file append and move-target use must reject ESTALE before effects. Preserve detached originals, replacement sentinels and source bytes/identities. This tests retained capability confinement, not a Store save acknowledgement after logical-root loss. |

Reopened-file sync after the relevant namespace barriers is unconditional, including Windows and Darwin; there is no platform exemption or early-refusal pass for these positive primitive cases.

Every expected native rejection checks exact `code`, `operation`, `applied=false` and the frozen `mayHaveApplied` value. Pre-validation/authority failures require false; unsuccessful create/move syscalls conservatively require true even for observed EEXIST collisions. The move-collision sourceIdentity is compared to independently observed BigInts; it is not promoted to a source CAS under interference. Successful APIs are checked against actual file objects and bytes, not success flags alone.

## Provenance, isolation and failure evidence

- The parent uses only `native/prebuilds/${platform}-${arch}/store_cleanup.node`. Before and after each case it requires regular, nonempty artifacts; compiler output freshness against C++, binding.gyp, build script, SDK package and all top-level SDK headers; packaged-output freshness; and exact equality with `native/store-cleanup/build/Release/store_cleanup.node`. It computes source/binary SHA-256. No copied test binary, alternate loader, wrapper, VM or mock is used.
- The child independently rereads source, packaged addon and compiler-output hashes before requiring that exact packaged path. Real safe/legacy directory opens, exact native identity, method/getter presence and an actual native control read with filesystem identity/bytes are prerequisites. Required directory and file methods are checked before the named case marker. Missing/stale/import/setup failures are not behavioral RED.
- Marker and successful result correlate exact case/source/binary hashes. The parent emits only kind/case/phase/sourceSha/binarySha after exact marker verification; `case-marker-verified` is not a pass claim. A pass additionally requires exactly two child records, normal zero/no-signal exit, exact result equality, unchanged build hashes and independent final filesystem checks. Native assertions fail after the marker; failure staging the host-side replacement schedule is separately labelled fixture failure, not a native result.
- Child budget is 3000 ms and owned-child cleanup wait is 500 ms, with no timeout override, skip, retry-to-green, worker acceptance or global PID kill. The existing Node-unit 5000 ms default remains unchanged. These are authored limits, not measured execution evidence.
- Each case receives a fresh `.test-out/diagnostics/native-safe-operations/<case>-<unique>/fixture` envelope. All native/host-interference mutations are confined to that owned envelope; traversal samples reach only its own sentinels, never foreign paths. Literal byte/name manifests and pre/post identities cover the whole envelope, including files/directories outside the native `work` root. BigInts are never converted to numbers; parent snapshots serialize them losslessly as decimal strings.
- Only a fully successful, closed-child case is removed. Failures retain the envelope, case/hash metadata, bounded stdout/stderr and failure text in that case directory; a child that does not close is never treated as success or granted deletion. Existing workflow `.test-out/diagnostics/` artifact collection already includes this path. No runtime fixture was created during authorship.

Freshness plus byte matching is the existing build-provenance policy, not an atomic or cryptographic attestation that a particular compiler consumed immutable inputs. This suite does not establish universal CAS, atomic lineage exclusion or created-directory provenance.

## Exact commands for the independent coordinator

From the primary directory with the project's Node `24.22.3` / npm `11.20.0` toolchain and installed pinned dependencies:

```powershell
npm run build:native
npm run test:unit -- tests/unit/comments/native-safe-operations.test.ts
```

The test alone intentionally fails SETUP if the real packaged artifact is missing/stale/mismatched. The rebuild and test commands above were **not executed** by this author. No CI run was queried or triggered.

## File-byte hash manifest

Paths below are relative to the primary directory. New files are the first two rows plus this report; its own final hash is supplied separately to avoid self-reference.

| Input                                                                         | SHA-256                                                            |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `tests/unit/comments/native-safe-operations.test.ts`                          | `468f434c94e11a49f7f7a24a9c4c632171d20fb24a626895c89c1480d3b88ec6` |
| `tests/fixtures/native-safe-operations.cjs`                                   | `ee2306d2f0c37bc84ededd0c17b8032f057b709eff40237a8efdba371f7efd63` |
| `native/store-cleanup/store_cleanup.cc`                                       | `1dd6fd15fb366cfa03704befdcf43f6d37b7c8be0bd4fb97f2e9536fc445f491` |
| `src/store/nativeSafeWrites.ts`                                               | `8984b5ec5e780ec27b83b4c477b74901af7cb5f0f056ba3e5228a7dafcfd53e1` |
| `tests/unit/comments/native-safe-receiver.test.ts`                            | `c45a42e86319ef922e72b54dab0fdf0fc01e0e8793cd665f1e48b1c04b3f876b` |
| `tests/fixtures/native-safe-receiver.cjs`                                     | `cff8f03c50aa61dc5e1a44da59f2e39a9264970d374787009f8945c5da2dcd0f` |
| `docs/reports/T-029-native-getter-independent-review-20261204.md`             | `d33e21d0ad252a4835192a7aef8851c7fcca8f4d4cb283dd8bf4fa01a58a15b4` |
| `docs/reports/T-029-native-artifact-diagnostic-review-20261204.md`            | `65660b6c75409f651c4e5d079bdcf39c587fca37cd36fbb7a74728328a2a3dcc` |
| `docs/superpowers/specs/2026-12-04-store-safe-write-container-alternative.md` | `656defb50a27e0280054ef3d1fea8632ce1356558bccbc0b8f3d5017e1e96854` |
| `scripts/build-store-cleanup.mjs`                                             | `319537509b2d1c899545500bc892221e23457372c4ef7284b1daa31fccc2ac30` |
| `native/store-cleanup/binding.gyp`                                            | `2ca01d1c2be3d8c45e740f9626508b0d902cbb8ba40fe871357773c31ac2623e` |
| `.github/workflows/verify.yml`                                                | `cddaf9959e5d94e49cb610589fdd276aaf245da26f570e45022f76ce001e2e64` |
| `vitest.config.mts`                                                           | `3ec8d3ef12f8324fa214817272607f0e45833f632aa7c0c8a55aec0359278758` |

Separately verified C++ **Git-normalized blob** SHA-256 at HEAD: `5da7fe18baabff0e36b2f64fa01c7441a52850ce4a74cb0f5ebd66d2678fc1e9`. It is a different byte profile from the working-file C++ hash above; neither is reassigned to historical bytes.

## Author checks, limits and release

Pinned installed Prettier `3.10.1` was used only on the three owned new files, followed by scoped check/read-back/hash verification. Formatter host Node was `26.13.1`; this is not pinned test-toolchain evidence. Read-only Git inspection found the prior frozen input paths unchanged from HEAD. New-file no-index whitespace checks produced no diagnostics; their exit 1 denotes the added-file differences, not a behavioral test outcome.

No tests, builds, native loads, installs, syntax/type/Svelte/ESLint checks, CI action/query, Git mutation or delegation was performed. No runtime RED/GREEN is claimed; Prettier parsing and manual source inspection are not execution. Known active/recovery/retained-descriptor storage REDs remain unchanged and unrerun. Primitive assertions do not accept storage integration, crash recovery, power-loss durability, multiple environments, packaged editors or the product. Independent review and actual supported-platform execution remain required.

After final read-back and manifest verification, these three owned files are frozen and released for independent review. This is an author handoff only, not independent tester sign-off or permission to mark Verified.
