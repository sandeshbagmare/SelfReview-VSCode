# T-029 native identity getter correction author handoff

Date: 2026-12-04. **Source candidate only; not built or executed after this change, not independently approved.** No native GREEN, product fix, persistence acceptance, matrix acceptance or release approval is claimed. The release remains No-go.

## Task mapping, ownership and provenance

- The coordinator's December 4 administrative mapping assigns native primitives/getter correction to **T-029, slot 2**, a prerequisite of the T-006 vertical slice. **T-030, slot 5** owns the separate journal work in a different worktree; no journal source is owned or integrated here. This report retains its expressly assigned historical T-006 filename.
- Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-006-safe-write-20261203`.
- Observed branch during authoring: `feature/T-006-safe-write-20261203`. Initial HEAD: `b23a32691409a8ac24460fe094766827d27213ac`; initial working tree was clean. No commit is created for this patch by its author.
- The coordinator plans to rename only the local primary ref to registered `feature/T-029-native-safe-writes-20261204` **after source-owner freeze/release**. That is a future manager operation, not the current branch name or an operation performed here. No checkout, ref rename, history rewrite, staging, commit, push, remote-branch deletion or CI action was performed. The historical remote/b23 baseline and CI evidence are not replaced by this handoff.
- Owned/written paths are only `native/store-cleanup/store_cleanup.cc` and this new report. Tests, fixtures, TypeScript, other native files, old reports, boards, packages, dependencies, workflow, build scripts and outputs are outside this patch.

Read AGENTS, PROJECT, TASKS, STATUS, the storage architecture/safe-write contract, the native author and independent BLOCK reports, the actual receiver test/fixture/handoff, the supplied CI receipt, and the installed accessor/dispatch/unwrap SDK definitions before changing production source. The local board snapshot still used the historical T-006 mapping when first read; the later administrative instruction supplies the T-029/T-030 mapping above. No board was edited.

## Actual pre-change RED, not a crash claim

The retained sanitized receipt is `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/ci-47196081510-1796330083416.json`, SHA-256 `ceb47f189fbf8c0b6ff3874215cf0a308eaa2dd4c47bc64107d1e740e6640eb9`. Its recorded observation time is **2026-12-03T20:34:41.021Z**; this report's administrative date is December 4. It binds run **47196081510, attempt 1** to exact candidate `b23a32691409a8ac24460fe094766827d27213ac`.

- Each of the six listed OS/editor cells records **Build native storage guard: success**. This is pre-change build evidence, not six passing jobs or evidence that this patch compiles.
- Completed Linux/VS Code 1.90.0 job/check run **144574446764** records an actual behavioral failure at `tests/unit/comments/native-safe-receiver.test.ts:232`: `[BEHAVIORAL legacy]: expected 'returned' to be 'threw'`. The invalid borrowed getter **returned successfully**. No observed crash is claimed.
- The same job records rejected plain/proxy cases with an unstructured `Error` failing the independent rejection oracle at test line 253. Those results are not acceptable typed rejections.
- The unchanged parent test requires real matching build/prebuild artifacts, a matching case marker, normal child exit, a result record and unchanged fixture contents before returning that result. The unchanged fixture loads the actual addon and calls real legacy open plus safe read methods before the borrowed-getter result. This is distinct from setup/import/missing-method failures or VM-wrapper tests.
- The old test handoff's UNEXECUTED text remains historical and untouched. This later receipt is the supplied authorization for the narrow production correction. Full raw logs, control-test totals, emitted binary provenance and further CI collection remain coordinator work; no additional pass counts are inferred here.

The two original active/recovery final-window Store data-loss REDs are **separate and unrepaired** by this accessor change. Descriptor-preservation coverage is also separate. No FilePersistence routing or journal integration changes here.

## Root cause and exact installed API selection

Installed `node-addon-api` is **8.9.2** (`node_modules/node-addon-api/package.json:447,476`); `native/store-cleanup/binding.gyp:12` enables C++ exceptions and **NAPI_VERSION=8**. These installed files were inspected, not changed or reinstalled.

| Installed SDK location | Relevance to this correction |
| --- | --- |
| `napi-inl.h:4885-4894,4963-4967` | `InstanceGetterCallbackWrapper` calls `T::Unwrap` before the member getter; `ObjectWrap::Unwrap` calls `napi_unwrap` and casts its pointer. A receiver check inside the old member getter would be too late. |
| `napi.h:2153,2235-2239`; `napi-inl.h:4293-4303` | Non-deprecated `Napi::PropertyDescriptor::Accessor<Getter>` accepts an ordinary function-pointer getter and produces a getter-only native descriptor with default attributes and no callback-data allocation. |
| `napi-inl.h:210-220,86-116` | That accessor dispatch creates `CallbackInfo` and calls the ordinary callback without any implicit ObjectWrap unwrap. The existing SDK exception boundary translates a thrown `Napi::Error` to a JavaScript exception. |
| `napi.h:2363-2366,2378-2384`; `napi-inl.h:4581-4589,4970-5043` | The descriptor converts to `napi_property_descriptor`, and `ClassPropertyDescriptor<SafeHandle>` accepts that native descriptor in the existing DefineClass list. No unsafe cast or separate exposed binding is required. |
| `napi-inl.h:1583-1595` | Node-API 8 provides the object type-tag/check APIs. The correction checks the raw check-status and matching-tag boolean explicitly before attempting unwrap. |

## Bounded production delta and rationale

All source locations below refer to the new frozen working bytes.

1. **`store_cleanup.cc:724-728`:** replace only the identity descriptor's automatic member-getter dispatch with `Napi::PropertyDescriptor::Accessor<&SafeHandle::identity>`, passed as a native descriptor to the same class-definition list. The callback is now static: its address is an ordinary function pointer, not a pointer-to-member dispatch. The accessor remains named `identity` on the same instance prototype, getter-only, with the same default attributes and no `napi_static` flag. It is not removed, relocated to the constructor, hidden or replaced by a method.
2. **`:774-780`:** capture the original `info.This()`, require an object, and call `napi_check_object_type_tag` on **that original value** using the existing safe-handle tag. Failure status or a nonmatching tag throws the existing structured `safeError(env, "EINVAL", "identity")`; its default effect supplies `applied=false` and `mayHaveApplied=false`. No JavaScript marker, `instanceof`, prototype traversal or proxy-target extraction grants native type authority.
3. **`:781-783`:** only after the tag check succeeds, call the installed `SafeHandle::Unwrap`, reject a null result, then read captured directory/file identity. There is no SafeHandle member invocation, unwrap or native-state read before that check in this callback/dispatch path. Raw status checking also avoids relying on a generic SDK error as the invalid-receiver oracle.
4. **Preservation:** the existing `identityValue` helper at `:426-430` still constructs both components directly as BigInts. The getter still reads captured identity rather than live-resource validity, preserving the intended directory/file and post-close diagnostic identities. No filesystem operation, close/revocation rule, error/uncertainty helper, legacy constructor/export, other method descriptor or primitive implementation is changed.

This explains the source change; it is **not independent source approval or behavioral proof**.

## Checks performed and checks deliberately not run

Performed only source/SDK/evidence reads, read-only Git provenance/diff inspection, SHA-256 checks and `git diff --check`. The whitespace check returned exit 0 with no whitespace errors. Git warned that the native working-copy LF bytes will be normalized to CRLF the next time Git touches the checkout; future checkout/build bytes must be identified rather than assumed to retain this working-byte hash.

The provenance recheck still shows current branch `feature/T-006-safe-write-20261203` and HEAD `b23a32691409a8ac24460fe094766827d27213ac`. The native diff is **14 insertions / 3 deletions**; all 13 unchanged-input guards below match their pre-edit hashes. Shared working status also contains concurrent manager-owned `STATUS.md` and `TASKS.md` changes. Their read-only diff confirms the supplied T-029/T-030 registration and native-RED administrative update; they were not authored, reverted, staged or otherwise changed by this task. They are distinct from the two owned-path changes.

The new untracked report was separately inspected with `git diff --no-index --check` against `/dev/null`: exit 1 for the new-file difference, with no whitespace diagnostics. That is not recorded as a build/test result or as an exit-0 command.

No test or fixture execution, native loading, compiler attempt/discovery, build, install, syntax/type/Svelte/lint/formatter command, CI invocation, dependency change, Git mutation or nested delegation was performed. Standard local VC-tools/Windows SDK absence is an inherited discovery reported by the coordinator, not a new comprehensive compiler search or a compile result here. There is **no post-change runtime GREEN**.

## Frozen working-byte manifest

These are working-file SHA-256 values, not built-artifact attestations. The source hash before editing was `061b8f5ef6ce9ec8c7d977fd26a0fe5e9b604e5021f8d5ba268156dd3bfe8430`. This report's own hash is supplied separately at handoff to avoid self-reference.

| Path | SHA-256 |
| --- | --- |
| `native/store-cleanup/store_cleanup.cc` (new candidate) | `1dd6fd15fb366cfa03704befdcf43f6d37b7c8be0bd4fb97f2e9536fc445f491` |
| `src/store/nativeCleanup.ts` (unchanged guard) | `ebf7d208fdff98f52a41770b14e008006d84f800247630d3a6bd5721b005c416` |
| `src/store/nativeSafeWrites.ts` (unchanged guard) | `8984b5ec5e780ec27b83b4c477b74901af7cb5f0f056ba3e5228a7dafcfd53e1` |
| `.github/workflows/verify.yml` (unchanged guard) | `cddaf9959e5d94e49cb610589fdd276aaf245da26f570e45022f76ce001e2e64` |
| `tests/unit/comments/native-safe-receiver.test.ts` (unchanged guard) | `33813c83d76b37e74ffa5c450ece2faeac2a40e6653fabbe3c8a1234f4de6538` |
| `tests/fixtures/native-safe-receiver.cjs` (unchanged guard) | `cff8f03c50aa61dc5e1a44da59f2e39a9264970d374787009f8945c5da2dcd0f` |
| `docs/reports/T-006-native-safe-write-author-20261204.md` (unchanged guard) | `7454b224ecabbb9831426c7a55c553edb4b3310b685eb0c88fa38325fb4bf2f4` |
| `docs/reports/T-006-native-safe-write-independent-review-20261204.md` (unchanged guard) | `33439860d31e5abbd5a80d8b3fd829f6b5685c6c6fecf125b00b4fedd66e6934` |
| `docs/reports/T-006-native-receiver-test-handoff-20261204.md` (unchanged guard) | `aba08b91d1abbb4f43d3cb9f845d16875dd72b51a7c58ba0394540de7c1338dd` |
| `native/store-cleanup/binding.gyp` (unchanged SDK/config input) | `2ca01d1c2be3d8c45e740f9626508b0d902cbb8ba40fe871357773c31ac2623e` |
| `node_modules/node-addon-api/napi.h` (unchanged installed input) | `5e0eff20229ba021fa7c5ff6f62dfecc36f8c29f2da365b25cde3d6489d8b924` |
| `node_modules/node-addon-api/napi-inl.h` (unchanged installed input) | `83f7520e9028cee918ca876def8cd982ee67906f2b587c60a9d8d79183b881eb` |
| `node_modules/node-addon-api/package.json` (unchanged installed input) | `f26c85879016dd0cd6c2599d4cc79d579383051a82fc2684837cff2e1b6a0d29` |
| `src/store/persistence.ts` (unchanged routing/implementation guard) | `e87be3d7515950460382cf012e750620a469ee45c336099b79828580e43d0243` |

## Remaining limits and release of owned paths

- Independent re-review must inspect the pre-unwrap dispatch boundary, descriptor/prototype shape, matching-tag/null handling and unchanged contracts against these exact bytes. This author does not close independent finding 1.
- After that review, the coordinator must rebuild the actual addon in CI, retain exact source/binary provenance and raw results, and execute the unchanged receiver regressions. Require valid directory/file and closed-diagnostic BigInt controls, legacy open/close compatibility, and safe rejection of plain/legacy/proxy receivers with unchanged files. Neither this diff nor the pre-change successful builds proves the new descriptor compiles or the tests pass.
- The inherited **process-global legacy constructor / cross-environment limitation remains explicit and unresolved**. No worker/multi-environment support, teardown safety or isolation is added or claimed. It must not be inferred from the safe class's per-environment constructor storage.
- The POSIX mkdir/open created-inode provenance limitation and all filesystem/durability/concurrency contracts are unchanged. This patch authorizes no trusted directory adoption, pruning, deletion, journal bootstrap or persistence enablement. Separate T-030 protocol/integration work and both original Store data-loss REDs remain outside this patch.
- All applicable independent native/platform/editor, full-suite, UI, packaging and release gates remain. No board transition, acceptance decision or release action is made here.

**Source-owner freeze/release:** the two owned paths are handed back for independent review; no further source edits are intended by this author. The manager retains branch/Git/CI authority and the planned local-ref rename. This handoff is not source self-approval or native/product sign-off.
