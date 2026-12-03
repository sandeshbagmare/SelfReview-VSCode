# T-029 native identity getter independent review

Date: 2026-12-04. **Verdict: source-only PASS-for-fix-scope for the exact current source hash below.** No new must-fix was found in this narrow correction. This is not compilation, native runtime GREEN, acceptance of all native behavior, persistence enablement, durability, product, matrix or release approval. Release remains No-go.

## What this change does

The correction keeps the native `identity` prototype getter but replaces its automatic member-accessor dispatch with an ordinary callback. That callback checks the original JavaScript receiver's native type tag before unwrapping it or reading `SafeHandle` state, while retaining captured BigInt identities for valid and closed handles.

This is a fresh review of working source SHA-256 `1dd6fd15fb366cfa03704befdcf43f6d37b7c8be0bd4fb97f2e9536fc445f491`. The earlier `061b8f5e...` source BLOCK is historical; its existence is neither approval nor the current review target. The original report is left unchanged.

## Scope and provenance

- Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-006-safe-write-20261203`.
- Observed HEAD: `b23a32691409a8ac24460fe094766827d27213ac`.
- Observed local branch: `feature/T-006-safe-write-20261203`. The registered T-029 branch is `feature/T-029-native-safe-writes-20261204`; its name-only local transition remains a coordinator operation after handoff, not something performed or claimed here.
- Production diff relative to HEAD: only `native/store-cleanup/store_cleanup.cc`, **14 insertions / 3 deletions**, in getter registration and implementation. Shared `STATUS.md` / `TASKS.md` changes are manager metadata, not production changes or this review's work. The existing untracked author report is also not this review's work.
- Sole owned output: this new report. No production, tests, fixtures, boards, prior reports or other documentation was edited.
- Read AGENTS, PROJECT, current TASKS/STATUS, the focused owner scope decision and the storage architecture contract. Read the complete 89-line getter author report, complete 1176-line current native file including the entire affected class, complete parent regression and fixture, complete `nativeSafeWrites.ts`, and the installed SDK definitions listed below. Read the separate observed-container review to preserve its design-only boundary, not to repeat or replace that review. Receiver-test call sites and wrapper identity consumers were searched.

Assumed use: the existing local Store binding in its supported single-environment scope, including direct borrowing of the actual native prototype getter onto an ordinary object, a legacy native handle or a proxy. This correction performs no filesystem I/O and adds no history-dependent work. It does not broaden environment or concurrency support.

## Current-source assessment

| Requirement | Exact source assessment |
| --- | --- |
| Check before native unwrap or member access | `store_cleanup.cc:724-728` selects `Napi::PropertyDescriptor::Accessor<&SafeHandle::identity>`, not `InstanceAccessor`. At `:774-780`, the static callback captures `info.This()` directly, checks `IsObject()`, then requires both `napi_ok` and a matching `kSafeHandleTag` from `napi_check_object_type_tag` on that same value. The first `SafeHandle::Unwrap` is at `:781`; the first handle-state read is at `:783`. The selected SDK dispatch does not unwrap first. |
| Native authority, not JavaScript appearance | The tag is the existing private native constant at `:718`, assigned by the existing constructor at `:749-754`. The callback does not use `instanceof`, a public property, prototype traversal, proxy-target extraction or an unchecked cast to establish the receiver's native type. The `Napi::Object` conversion at `:781` occurs only after successful tag validation. |
| Plain, legacy and proxy rejection | An untagged object, a legacy `DirectoryHandle`, or its proxy cannot satisfy the required matching-tag check on the original receiver. A failed status or nonmatching tag takes `safeError(env, "EINVAL", "identity")` at `:780` without an unwrap or state read. The null-unwrap guard at `:782` is additional defense after the tag check, not the primary type check. Actual outcomes still require the unchanged executable regression; this is source reasoning, not a claim that those cases now pass. |
| Typed, non-mutating error | Unchanged `safeError` / `setEffect` at `:433-448` supply `code="EINVAL"`, `operation="identity"`, `nativeCode=0`, `applied=false` and `mayHaveApplied=false`, then throw a `Napi::Error`. The installed exception wrapper catches that error and raises it to JavaScript. No resource mutation precedes this error. This meets the source-side structured-EINVAL alternative; no generic Error is being offered as a passing rejection. |
| Getter retained on the prototype | `:725-728` still passes a getter-only descriptor named `identity` into the same `SafeStoreHandle` class-definition list. Its attributes remain `napi_default`, without `napi_static`; no setter, method replacement, constructor relocation or getter removal is introduced. The old accessor used those same default attributes. |
| Exact valid and closed identities | `:783` reads the same captured directory/file `Identity` as before. `identityValue` at `:426-430` creates both components directly as BigInts from `uint64_t`, with no Number conversion. Existing `close` at `:1118-1124` revokes/closes resources but does not clear those captured identities or destroy the handle wrapper; the getter does not add an open/attachment check that would break closed diagnostic reads. Existing directory/file construction paths populate the corresponding identity. |
| No collateral ABI, method or effect change | The complete diff leaves legacy construction/exports, other method descriptors and bodies, object data members, native operations, effect/error helpers, fallback policy and TypeScript routing unchanged. The intentional behavior change is the invalid getter-receiver boundary. No acceptance of unrelated native behavior is inferred from that absence of changes. |

### Installed SDK dispatch and static signature/linkage feasibility

Installed `node-addon-api/package.json:447,476` identifies **8.9.2**. `binding.gyp:12-21` selects **NAPI_VERSION=8**, enables C++ exceptions and specifies C++17 for Xcode. These installed/configuration inputs were read, not installed or changed.

1. **Ordinary callback signature:** `napi.h:2153,2235-2239` defines the non-deprecated getter template parameter as `Napi::Value (*)(const Napi::CallbackInfo&)`. The new private static `SafeHandle::identity` has exactly that signature. It is an ordinary function pointer, not a pointer-to-member. Its inline class definition supplies the function body in this translation unit; no additional external definition or new exported callback is needed. Taking its address within `SafeHandle::Init` is permitted by member access, and the selected template does not use the member-pointer/MSVC fallback path.
2. **Descriptor conversion and lifetime:** `napi-inl.h:4293-4303` zero-initializes the descriptor and sets its getter to `details::TemplatedCallback<Getter>`, leaving setter/method/value unset and data null. `napi.h:2363-2366` / `napi-inl.h:4581-4589` supply conversion to the native descriptor. The explicit intermediate `napi_property_descriptor` at source `:725` is a value copy, not a dangling reference. `ClassPropertyDescriptor<SafeHandle>` accepts that native descriptor by value (`napi.h:2378-2384`), so the mixed DefineClass initializer list has a supported conversion without chaining two user-defined conversions.
3. **Class registration does not restore unsafe dispatch:** `napi-inl.h:4970-5057` copies descriptors and passes them to `napi_define_class`. It rewrites recognized static method wrappers, not this ordinary getter. The data-attachment paths at `:4596-4616,5025-5040` only own matching SDK wrapper data; this getter has no allocated accessor-data payload to retain or free. Making a C++ function static does not set the descriptor's `napi_static` attribute.
4. **Original receiver reaches the check:** `details::TemplatedCallback` at `napi-inl.h:210-220` constructs `CallbackInfo` and invokes the ordinary function directly. `CallbackInfo` obtains `_this` through `napi_get_cb_info` at `:4218-4238`; `This()` at `:4274-4279` wraps that same value. Neither step performs `ObjectWrap::Unwrap`, invokes a `SafeHandle` member, reads its native state or substitutes a proxy's target. `Value::IsObject` / `Type` at `:812-820,899-905` are value-type checks, not native unwraps.
5. **Why the old boundary was too late:** the old `InstanceAccessor` implementation at `napi-inl.h:4757-4773` selects `InstanceGetterCallbackWrapper`; that wrapper at `:4885-4894` unwraps before calling a member getter. `ObjectWrap::Unwrap` at `:4963-4967` uses `napi_unwrap` followed by `static_cast<T*>`. The new descriptor no longer enters that pre-check path. The correction itself adds no unchecked native cast.
6. **API version and exception boundary:** `napi-inl.h:1583-1595` places the same type-tag APIs behind `NAPI_VERSION >= 8`. `napi.h:44-50` maps the configured exception macro to `NODE_ADDON_API_CPP_EXCEPTIONS`; `WrapCallback` at `napi-inl.h:86-116` catches `Napi::Error` and throws its JavaScript exception. The selected SDK callback already supplies the native callback adapter and exception boundary.

**Static result:** no callback-signature, descriptor-conversion, linkage or SDK-dispatch blocker was found in these definitions. This is not a compiler/linker result; no compilation was attempted, and no claim is made about a new binary on any platform.

## Unchanged executable regression and actual baseline RED

The parent test remains SHA-256 `33813c83d76b37e74ffa5c450ece2faeac2a40e6653fabbe3c8a1234f4de6538`; the fixture remains `cff8f03c50aa61dc5e1a44da59f2e39a9264970d374787009f8945c5da2dcd0f`. Neither file differs from HEAD or the supplied packet.

- Parent `native-safe-receiver.test.ts:25-73,138-179` requires actual regular-file build/prebuild artifacts, freshness, matching bytes/hashes, an exact case marker, normal child exit, exactly one result and unchanged fixture names/bytes. Setup failure, timeout, signal, missing marker or malformed output cannot become a passing receiver result.
- Fixture `native-safe-receiver.cjs:59-87` loads the actual addon, opens both safe and legacy handles, performs the safe read and extracts the getter from the safe instance's prototype. Removing the getter fails setup rather than evading the oracle.
- Fixture `:92-117` plus parent `:210-225` require exact directory/file/read identities, BigInt components, unchanged bytes, closed-handle identities and legacy open/close/reopen/close. Fixture `:119-139` borrows the getter onto `{}`, the real legacy handle and `new Proxy(legacy, {})`. Parent `:228-253` requires a safe TypeError or structured, non-mutating EINVAL.

Retained evidence directory: `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204`. Read the complete sanitized three-OS summary and targeted native/error/storage/build/total lines in all three named raw logs. These are **pre-correction** receipts for CI **47196081510**, attempt 1, candidate **b23a32691409a8ac24460fe094766827d27213ac**. The run timestamps are December 3, 2026 UTC; this review's administrative date is December 4.

| Inspected baseline job | Actual receiver result | Unit total and separate storage failures |
| --- | --- | --- |
| Linux x64 / VS Code 1.90.0, job `144574446764` | Four cases: valid positive control passes; plain, legacy and proxy fail. Legacy returned rather than threw (`.log:625-631`); plain/proxy produced unstructured Error (`:605-618`). | 6 failed / 691 passed / 697 total: 3 native plus active-window, recovery-window and synchronized descriptor storage failures. |
| Windows x64 / VS Code 1.90.0, job `144574446857` | Four cases: valid positive control passes; the same 3 invalid cases fail (`.gh.log:412,477-510`). Legacy returned; plain/proxy did not meet typed rejection. | 5 failed / 692 passed / 697 total: 3 native plus 2 original storage failures. The descriptor case is a checked pre-mutation refusal, not proof of retention. |
| macOS arm64 / stable, job `144574447076` | Four cases: valid positive control passes; the same 3 invalid cases fail (`.gh.log:375,417-450`). Legacy returned; plain/proxy did not meet typed rejection. | 6 failed / 691 passed / 697 total: 3 native plus the same 3 storage failures as Linux. |

The summary records all six native builds, official-host steps and actual-UI steps as successful, but every unit and coverage step as failed. The three raw logs also show the receiver failures repeated under coverage; those coverage runs have 739 tests, not the 697 unit-only denominator. No observed crash is asserted. Neither successful baseline builds/UI nor these REDs prove this new source compiles or passes. The summary explicitly lacks an emitted runtime binary hash for the original invalid-return assertion; no binary attestation is invented here.

Read-only `git cat-file blob HEAD:native/store-cleanup/store_cleanup.cc` yielded SHA-256 `7a22f56f58aea653e20e1fccc6a5eb6781c843e91ab75f39ffe0bc30ab1ea7e8`, matching the summary's normalized Git source profile. Historical working-byte `061b8f5ef6ce9ec8c7d977fd26a0fe5e9b604e5021f8d5ba268156dd3bfe8430` is the old working/EOL profile, not that normalized blob, not the fixed `1dd6fd15...` bytes and not an addon hash. These hashes are not interchangeable.

## Preserved limits and remaining handoff gates

- **Inherited cross-environment restriction remains.** `DirectoryHandle` still uses the process-global constructor at `store_cleanup.cc:171-177,181-185,262,394`. This review does not accept worker/multiple-environment loading, teardown or isolation. The safe class's per-environment constructor does not cure that legacy limitation.
- **No revived created-directory prerequisite.** The separately reviewed `observed-container-v1` design does not require created-directory provenance for its stated non-erasure argument. This getter correction neither supplies mkdir-origin proof nor needs such proof. The design-only acceptance remains separate from actual journal implementation, root-role authority, anchored discovery, native/runtime and durability evidence.
- **No storage RED is repaired by this getter patch.** The original active/recovery losses and the Linux/macOS descriptor failure remain separate. T-030 is isolated in another worktree and is not reviewed, changed or accepted here. This report authorizes no persistence routing or raw-path fallback.
- The coordinator still needs an actual rebuild of the exact corrected source, source/binary provenance and unchanged receiver regression results on supported platforms, including the valid/closed and legacy controls. Re-freeze the actual build inputs if checkout/EOL normalization changes their working bytes. Existing independent native fault/race/crash, full-suite/coverage, editor/UI, durability, product and release gates remain; no skips, threshold reductions or new waivers follow from this review.
- The current source addresses the earlier getter finding **at source-review level for this exact hash only**. The historical BLOCK report remains historical and untouched. This bounded PASS does not retrospectively approve that old freeze or accept all native behavior.

## Working-byte SHA-256 manifest

Relative paths below are in the reviewed worktree. Hashes identify file bytes, not built artifacts. Board hashes identify the manager snapshot read during this review; manager metadata can change independently and is not part of the production freeze.

| Input | SHA-256 |
| --- | --- |
| `native/store-cleanup/store_cleanup.cc` — current reviewed correction | `1dd6fd15fb366cfa03704befdcf43f6d37b7c8be0bd4fb97f2e9536fc445f491` |
| `docs/reports/T-006-native-getter-fix-author-20261204.md` | `76e6a082f968f64f1bd2510bf3e00ad22669dbb5484ba8ea1da3f508f4033357` |
| `tests/unit/comments/native-safe-receiver.test.ts` — unchanged | `33813c83d76b37e74ffa5c450ece2faeac2a40e6653fabbe3c8a1234f4de6538` |
| `tests/fixtures/native-safe-receiver.cjs` — unchanged | `cff8f03c50aa61dc5e1a44da59f2e39a9264970d374787009f8945c5da2dcd0f` |
| `native/store-cleanup/binding.gyp` | `2ca01d1c2be3d8c45e740f9626508b0d902cbb8ba40fe871357773c31ac2623e` |
| `node_modules/node-addon-api/package.json` | `f26c85879016dd0cd6c2599d4cc79d579383051a82fc2684837cff2e1b6a0d29` |
| `node_modules/node-addon-api/napi.h` | `5e0eff20229ba021fa7c5ff6f62dfecc36f8c29f2da365b25cde3d6489d8b924` |
| `node_modules/node-addon-api/napi-inl.h` | `83f7520e9028cee918ca876def8cd982ee67906f2b587c60a9d8d79183b881eb` |
| `src/store/nativeSafeWrites.ts` — unchanged identity consumers/interface | `8984b5ec5e780ec27b83b4c477b74901af7cb5f0f056ba3e5228a7dafcfd53e1` |
| `src/store/nativeCleanup.ts` — unchanged scope guard | `ebf7d208fdff98f52a41770b14e008006d84f800247630d3a6bd5721b005c416` |
| `src/store/persistence.ts` — unchanged routing guard | `e87be3d7515950460382cf012e750620a469ee45c336099b79828580e43d0243` |
| `.github/workflows/verify.yml` — unchanged scope guard | `cddaf9959e5d94e49cb610589fdd276aaf245da26f570e45022f76ce001e2e64` |
| `docs/reports/T-006-native-safe-write-independent-review-20261204.md` — historical, unchanged | `33439860d31e5abbd5a80d8b3fd829f6b5685c6c6fecf125b00b4fedd66e6934` |
| `docs/reports/T-006-safe-write-container-independent-review-20261204.md` — separate design-only boundary | `8317579df63a8fb62f207fd74228d22c3b21c182dfd5e8323a049a51746790a4` |
| `AGENTS.md` | `b88d109dfbcc45d21b27cd730c6fdfd6d47686f9b6f8ded810f2652d495ef52f` |
| `PROJECT.md` | `59200f7c73ae43bc902cbdfe2764ea25bb692d1e0566b02a4d6bd5ae349f4d37` |
| `TASKS.md` — manager snapshot | `e4fbe4b4a9543e4bb5de9f01e9e519a7cd7d1b0a1add5d1a12f2604f5c7b76b7` |
| `STATUS.md` — manager snapshot | `3d27ccc1ad5264249d2e5efa613081e3e44e396e7083611895403f9797f1b3e6` |
| `docs/plans/architecture.md` — storage contract excerpt | `01930dc331b0c6e9c19169c4a518aecd30cc9d3f916902c95e2ea260ea542e62` |
| `docs/reports/T-026-owner-scope-decision-20261202.md` | `13e0c8860461e60429f2d0522e1ec27a2641be8269a883a3f395b87942049a9a` |

Evidence files below are relative to `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204`:

| Retained baseline evidence | SHA-256 |
| --- | --- |
| `ci-47196081510-three-os-red-summary.json` | `a0dc1eff1236294d98498d1bfd42c8e070d13102bbb39d34883db042b5f9fb2f` |
| `ci-47196081510-job-144574446764.log` | `e6df3f4e0fa97071dbfae2251fbe0cd0cc7a136c57621c8c495a3057a3228525` |
| `ci-47196081510-job-144574446857.gh.log` | `a446d87f70ad54f7867729891abb470c6d4718c4e28d26644e9ed4e20bb7909c` |
| `ci-47196081510-job-144574447076.gh.log` | `c26c10b579b3ec75695d79afcde753f919b31f879d187f02714ac727f977350f` |

## Work performed, verification and release of report ownership

Performed source/SDK/document/evidence reads, static callback/control-flow analysis, read-only Git status/HEAD/branch/diff/blob inspection, SHA-256 checks, `git diff --check` (exit 0, no whitespace errors), and creation/read-back of this report only. Git reports an LF-to-CRLF working-copy normalization warning for the native source; no Git operation that changes its bytes or refs was performed. The manager's concurrent STATUS update was reread; it is not a change to the reviewed source.

No build, compilation, native load, test, install, CI action, dependency change, formatter/linter, Git mutation or further delegation was performed. No runtime pass or whole-addon safety claim is supplied. The report's final read-back/hash and unchanged source/test/fixture recheck are supplied at handoff; its own hash is deliberately outside the report to avoid self-reference.

**Verdict: source-only PASS-for-fix-scope.** No concrete current-source must-fix was established in this narrow correction. This sole owned report is frozen and released after read-back/hash verification; branch/Git/CI decisions remain with the coordinator. Do not ship, enable persistence or mark a task Verified from this report.
