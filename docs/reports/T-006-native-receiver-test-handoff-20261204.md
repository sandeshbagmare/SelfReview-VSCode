# T-006 actual native receiver regression handoff

Date: 2026-12-04. **UNEXECUTED — test source only. Actual native behavioral RED has not been obtained.** No runtime pass, compiled-addon proof, source fix, feature acceptance or release sign-off is claimed.

## Ownership and frozen candidate

This follow-up acts as an independent tester for finding 1 in `docs/reports/T-006-native-safe-write-independent-review-20261204.md`, not as the native source author. The original **BLOCK** report is unchanged, including its POSIX bootstrap restriction and separately unresolved inherited global-constructor/cross-environment restriction.

Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-006-safe-write-20261203`. Branch: `feature/T-006-safe-write-20261203`. Initial observed HEAD: `d7bd13d7aa213c1e134b65e4b1a4464727442d63`. During the final read-only check, HEAD independently advanced to `5d6058e4c558e1fa107de0f8533b62fc22426198` (`feat(store): add retained native primitives for validation`), committing the previously frozen implementation and its two reports. All four author-report implementation/workflow hashes and the original BLOCK report still match exactly, and these paths have no working delta against that commit. No C++ fix or Git mutation was performed by this follow-up. The three files delivered here remain separate new, uncommitted test/handoff files at this checkpoint.

Only these three new files are owned/written by this follow-up:

- `tests/unit/comments/native-safe-receiver.test.ts` — parent-side actual-artifact checks, isolated process lifecycle and four behavior cases.
- `tests/fixtures/native-safe-receiver.cjs` — raw addon loading, case checkpoint and borrowed getter calls, only inside a child process.
- `docs/reports/T-006-native-receiver-test-handoff-20261204.md` — this handoff.

No production source, existing tests, independent BLOCK report, workflow, board, specification, package or build script was changed. No build, test/fixture execution, native loading, syntax/type/lint/format command, install, CI action, commit, Git mutation or nested delegation was performed. Validation here consists only of static inspection/read-back, read-only Git inspection and SHA-256 checks. All four new test cases remain **UNEXECUTED**.

## Regression and independent oracle

The production defect this test targets is an unchecked native cast when the safe handle's `identity` accessor is borrowed and applied to a valid legacy `DirectoryHandle`. The frozen implementation can interpret the legacy C++ layout as `SafeHandle`; the test must reject both successful invalid getter returns and process crashes, rather than accepting either as a rejection.

The fixture obtains the real getter using `Object.getOwnPropertyDescriptor(Object.getPrototypeOf(safe), "identity").get`. The legacy case applies that getter to `binding.openDirectory(...)` from the same actual addon and environment. Plain-object and proxy-of-legacy cases cover other unbranded receivers without adding any cross-environment functionality or gate.

| Case | Independent expectation | Execution status |
| --- | --- | --- |
| `valid` | Real safe directory/file getter values and read identity must be bigint values encoded as exact decimal strings equal to the parent's independent `fs.stat(..., { bigint: true })` results. Read bytes must match the parent's fixture bytes. | **UNEXECUTED** |
| `valid` diagnostic/compatibility checks | Closed safe directory and file getters still return their captured identities; no forced-error assertion is imposed. Legacy cleanup must open, close, reopen and close successfully. | **UNEXECUTED**, part of the same control test |
| `plain` | Borrowed getter on `{}` must reject safely, never return successfully or crash. | **UNEXECUTED** |
| `legacy` | Borrowed getter on the legitimate legacy native directory object must reject safely, never read it as a safe handle, return successfully or crash. | **UNEXECUTED** |
| `proxy` | Borrowed getter on `new Proxy(legacy, {})` must reject safely, never return successfully or crash. | **UNEXECUTED** |

Accepted rejection forms are an actual child-realm `TypeError` without positive/uncertain mutation flags, or structured `EINVAL` with a nonempty operation and both `applied === false` and `mayHaveApplied === false`. A generic unstructured Error, wrong flags, a successful invalid getter, abnormal exit, malformed JSON/result or missing result fails. Native bigint types are checked in the child before serialization; no native identity component is converted through a JS number.

The parent also checks that its fixture file bytes and directory entry list remain unchanged. These observable checks cannot by themselves instrument/prove the exact CPU instruction before an unsafe read; the source fix still requires independent review. They are not a waiver of finding 1.

## Actual artifact and setup failures

- The parent never imports or loads the addon. The child loads only `native/prebuilds/<platform>-<arch>/store_cleanup.node`, resolved from the repository containing this fixture. There is no fake binding, VM wrapper, mock, alternate loader, copied test binary, runtime build or filesystem fallback.
- Before spawning, the parent requires regular, non-symlink packaged/build-output files; the packaged bytes must exactly equal `native/store-cleanup/build/Release/store_cleanup.node` and must be nonempty. The build output must not predate the C++ source, binding.gyp, build script or installed root Node-API headers, and the packaged copy must not predate that build output. Ordinary stale artifacts, absent build outputs and mismatched copies fail setup rather than being accepted.
- The parent hashes the current C++ source and actual prebuild. The child independently rehashes both immediately before loading and checks them against the parent-provided hashes. The case marker includes both hashes. No frozen-bad-source literal is embedded in the test, so a later reviewed minimal fix can be rebuilt and tested without weakening the regression.
- The existing CI native rebuild remains mandatory. Timestamp/content-copy checks are freshness guards, not a cryptographic build attestation; the coordinator must retain the exact-candidate rebuild log and emitted hashes. Do not copy forward a stale addon or treat a retained binary alone as proof of its source inputs.
- Missing binaries/dependencies/build outputs, stale/mismatched files, load/ABI failures, missing `openSafeDirectory`/legacy exports, missing getter/methods or failed setup do **not** count as finding-1 behavioral RED. Parent setup errors are labeled `[SETUP, not behavioral RED]`; child setup failures are emitted before a case marker. There are no skip-if-unavailable branches or missing-method passes.

These cases do not duplicate `native-safe-writes-wrapper.test.ts` and its nine VM-wrapper cases. That file is unchanged and remains explicitly non-native evidence.

## Isolation, attribution and cleanup

Every case gets a separate ordinary Node child using `process.execPath`, the CJS fixture and the actual prebuild. All native calls, including valid-control calls, stay out of the parent test process. The fixture synchronously writes a complete JSON case marker to its stdout pipe before the borrowed getter call. The parent drains the pipe through child close and includes the case label, source/binary hashes, exit/signal and bounded stdout/stderr in failure diagnostics; a crash cannot be silently mistaken for a safe exception.

The parent creates and exclusively owns each `selfreview-native-receiver-*` temporary directory and fixture file. The child runs with that directory as its working directory, so ordinary local crash artifacts stay within the owned fixture. The child does not delete directories. The parent waits at most **3,000 ms** for normal child close, then kills only the `ChildProcess` it spawned on failure/timeout and allows **500 ms** to confirm close. It removes only its generated directory after close. If termination cannot be confirmed, cleanup fails and retains that owned directory rather than deleting a live child's files. No PID scan, process-group kill or shared-checkout cleanup is used.

The existing per-test **5-second default** and all job/hook timeouts are unchanged. No test timeout argument or workflow/config change is added. Excessive output also fails and terminates only the owned child. A timeout, missing checkpoint or malformed protocol is never a pass; the coordinator must distinguish setup/harness failure from evidence that actually reached the named getter call.

## Coordinator handoff — not executed here

1. Independently review these two new test/fixture files, including the artifact checks, marker ordering and owned-child cleanup. The original BLOCK report and frozen C++ must remain intact for the first run.
2. Use the existing CI native build step for the frozen bad candidate. Record the exact commit/working-byte inputs, build outcome, source/binary hashes, case marker and raw failure output. A compiler/load/setup failure is not the requested native behavioral RED.
3. Targeted invocation for an already correctly built CI workspace, **UNEXECUTED** here:

   ```text
   npx --no-install vitest run --project unit tests/unit/comments/native-safe-receiver.test.ts
   ```

4. Require actual finding-1 evidence from the `legacy` case after the valid native setup/checkpoint, with the positive identity/cleanup control separately assessed. Do not report an expected crash, invalid return or rejection as an observed outcome until that run exists. A missing method, stale binary or wrapper-only failure is not sufficient.
5. Only after the coordinator records actual native RED should source return to its owner for the minimal fix and another independently evidenced run. No source fix, test execution or gate transition is authorized/performed by this handoff.

The inherited cross-environment constructor restriction is **separately unresolved**. No workers, multiple Node environments or new environment-support gate are added. POSIX created-inode provenance, journal/crash/durability design, FilePersistence routing, full native/platform/editor acceptance and release No-go are unchanged and outside this narrow regression.

## SHA-256 manifest

Working bytes inspected here; not compiled-artifact hashes or runtime evidence. The original BLOCK report hash is an unchanged-input guard. This handoff's own hash is supplied separately.

| Path | SHA-256 |
| --- | --- |
| `tests/unit/comments/native-safe-receiver.test.ts` | `b38215dfd07b211a4004c887a04ae3e90fa1bd28bce7323502f817e7fb46c7ad` |
| `tests/fixtures/native-safe-receiver.cjs` | `b555b5aff46dcdb8cc970c991b98b31dd4ba387379f3be5b47b149067daa071b` |
| `native/store-cleanup/store_cleanup.cc` | `061b8f5ef6ce9ec8c7d977fd26a0fe5e9b604e5021f8d5ba268156dd3bfe8430` |
| `src/store/nativeCleanup.ts` | `ebf7d208fdff98f52a41770b14e008006d84f800247630d3a6bd5721b005c416` |
| `src/store/nativeSafeWrites.ts` | `8984b5ec5e780ec27b83b4c477b74901af7cb5f0f056ba3e5228a7dafcfd53e1` |
| `.github/workflows/verify.yml` | `cddaf9959e5d94e49cb610589fdd276aaf245da26f570e45022f76ce001e2e64` |
| `docs/reports/T-006-native-safe-write-independent-review-20261204.md` | `33439860d31e5abbd5a80d8b3fd829f6b5685c6c6fecf125b00b4fedd66e6934` |

**Status: four new tests UNEXECUTED; awaiting independent test review and actual-addon CI RED. Existing source-review verdict remains BLOCK.**

## Coordinator static review and formatting checkpoint

The coordinator read both complete test files and this handoff, including the real-artifact checks, pre-call marker, exact bigint comparisons, safe-rejection alternatives, output bounds, owned-child cleanup and unchanged 5-second test default. The original handoff bytes were preserved outside the checkout as `evidence/execution-20261204/native-safe-receiver-author-original.test.ts` and `native-safe-receiver-author-original.cjs`, matching the original manifest above.

An explicit Prettier check flagged the two new files; only formatting was applied. Current working-byte hashes are:

- `tests/unit/comments/native-safe-receiver.test.ts`: `33813c83d76b37e74ffa5c450ece2faeac2a40e6653fabbe3c8a1234f4de6538`.
- `tests/fixtures/native-safe-receiver.cjs`: `cff8f03c50aa61dc5e1a44da59f2e39a9264970d374787009f8945c5da2dcd0f`.

The fixture passed explicit Node syntax checking; repository strict host/test/Svelte checks and ESLint pass with the new parent test. The CJS fixture lies outside the project's current ESLint/format glob, so its explicit syntax/format checks are separate, not falsely included in those globs. No assertion, rejection criterion, timeout or native implementation changed. Existing full repository format passes after a separate whitespace-only correction to the previously committed IPC fixture's string-union type. The final typecheck saw creation of a Markdown review report during execution, with no source/test/config input drift.

Read-only local discovery found no registered Visual Studio VC-tools component and no Windows SDK library directories at the standard locations. That is not a native compiler attempt or proof about every possible custom compiler. Fresh GitHub identity/repository/origin verification succeeded for the intended account/repository with push permission; credentials remained memory-only and no push had occurred at this checkpoint. Use CI's existing real native rebuild for the first actual receiver execution. **All four cases remain behaviorally UNEXECUTED; no actual native RED/GREEN is claimed.**
