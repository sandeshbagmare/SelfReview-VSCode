# T-006 native safe-write independent source review

Date: 2026-12-04. **BLOCK — frozen source review only.** This is not a build, behavioral/native acceptance, tester sign-off, protocol approval, product verification or release decision. Composite journal/persistence remains **BLOCK** and is not routed through these capabilities.

## What this change does

The change adds retained-directory/file operations to the existing Node-API 8 addon: exclusive creation, bounded reads and appends, no-replace moves, directory enumeration and explicit durability/close operations. It adds independent Promise-facing TypeScript types, shares the existing native-binary loader with legacy cleanup, and adds native prebuilds to the existing evidence-artifact upload list.

## Frozen scope and method

- Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-006-safe-write-20261203`.
- Branch: `feature/T-006-safe-write-20261203`.
- Initial observed HEAD: `d477dc0ce6dcba0dea5321b18c84367ea25ca118`. Final observed HEAD advanced independently to `d7bd13d7aa213c1e134b65e4b1a4464727442d63` (`test(ui): retain progress across lifecycle stalls`); its delta contains only the macOS UI diagnostic report and the two UI test scripts, not the frozen native/types/loader/workflow inputs. This review performed no Git mutation and did not review that UI delta.
- Production base: `80f573d63c4ec4a91398298b88569380ae59e564`; intervening test commit: `0ad878fbcd75817a774ca39d80168b1749d71b60`.
- HEAD contains no changes from the production base in the three tracked production/workflow paths reviewed here. The reviewed implementation is **working-file content**, including the untracked `nativeSafeWrites.ts`, not a committed or built candidate. The four supplied working-byte hashes matched on inspection, the pre-report recheck and the final implementation recheck; see the manifest below.
- Read `AGENTS.md`, `PROJECT.md`, `TASKS.md`, `STATUS.md`, the focused owner scope decision, the entire 105-line native author report, the entire 104-line BLOCK design report and the entire 55-line safe-write specification. Read the complete 1,165-line native file, the complete 327-line new TypeScript module, the complete 34-line cleanup wrapper and the workflow. Also inspected the relevant storage contracts, production import/call sites, native build configuration, loader/build scripts and the installed Node-API wrapper implementation.
- Compared the exact tracked delta against `80f573d`: native source **749 insertions / 0 deletions**; cleanup wrapper **5 insertions / 47 deletions**; workflow **1 insertion / 0 deletions**. The new 327-line TypeScript file is additional untracked source. The native legacy implementation is textually retained; the additions are includes, the safe-write implementation and its initialization/export.
- Assumed the specified local Store workload and noncooperating same-user namespace, hardlink and retained-descriptor interference. Neither a cooperative lock nor POSIX mode 0700 excludes another process running as the same user. Preventing another process from deliberately deleting its own files/evidence is outside the stated contract.
- Performed static reads, read-only Git inspection, working-byte SHA-256 checks and primary API/source inspection only. No build, tests, native-binary loading, install, compiler discovery, CI action, Git mutation command, source/test/workflow/board/spec edit or nested delegation was performed. Unrelated changed tests and ongoing macOS UI diagnostics were not reviewed.
- Concurrent coordinator work changed STATUS and added/changed other report/test paths during this review. STATUS was reread for authority at the end and still records No-go, an unbuilt native candidate and no persistence routing; the manifest pins that reread. The new design-resolution report, wrapper tests, process-test changes and UI diagnostic were not reviewed or adopted as this review's evidence. All 15 manifest hashes and the branch matched on the final manifest recheck; HEAD advanced separately as recorded above. Those concurrent files were left untouched.

Only this report is owned/written by this review. No separate external evidence directory was needed.

## Must fix

### 1. High — the native identity getter unwraps an unchecked foreign receiver

**Locations:** `native/store-cleanup/store_cleanup.cc:725, 746–752, 771–772, 954–960`; installed `node_modules/node-addon-api/napi-inl.h:4885–4894, 4963–4967`.

- **What this is:** `SafeHandle` receives a Node-API type tag, and `moveNoReplace` checks that tag on its target argument. The `identity` accessor does not check the tag of its receiver before reading `directory_` or `file_`.
- **Problem:** The Node-API wrapper first calls `napi_unwrap` and casts the resulting pointer to `SafeHandle*`; it does not establish the native type. Borrowing the getter and applying it to a valid legacy `DirectoryHandle` from the **same addon and environment** therefore interprets the legacy object's different C++ layout as a safe handle. This is undefined native memory access, not a typed validation failure. It can read outside the intended object storage or terminate the host; no particular observed crash/result is claimed.
- **Fix:** Validate the receiver's safe-handle tag before any native unwrap/member access, including accessor dispatch. Use a checked callback/unwrap boundary rather than relying on TypeScript types, JavaScript `instanceof`, or the target-argument check. Keep invalid receivers as non-mutating typed failures. Apply the same rule to any future native accessor.
- **If we skip it:** A caller with access to both legitimate binding objects can reach a memory-unsafe path without forging an OS handle, identity, path, external pointer or worker transfer. This blocks bounded native source acceptance even while persistence routing is disabled.

**Concrete reproducer for the coordinator, not executed here:** after rebuilding the frozen C++ source, run in an isolated process with an existing supported writable directory and its correct bigint identity:

```javascript
const { statSync } = require("node:fs");
const directoryPath = process.argv[2];
const binding = require(process.argv[3]); // absolute path to rebuilt addon
const expected = statSync(directoryPath, { bigint: true });
const safe = binding.openSafeDirectory(directoryPath, expected.dev, expected.ino);
const legacy = binding.openDirectory(directoryPath, expected.dev, expected.ino);
if (!legacy) throw new Error("fixture identity changed");
const getter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(safe),
  "identity",
).get;
Reflect.apply(getter, legacy, []);
```

Expected boundary: reject before interpreting legacy native state. The source currently reaches the unchecked cast/member access. This finding is deliberately about the **getter**, not a claim that every class method bypasses V8's method receiver signature. Primary Node source shows class accessors created without that signature, while ordinary class methods receive one: Node `v20.9.0` `src/js_native_api_v8.cc:916–936` and Node `v24.22.3` `:1012–1029` [P1–P2].

## Required contract restriction — still BLOCK, not a newly discovered guarantee

### 2. POSIX createChild is not an owned/empty-directory bootstrap primitive

**Locations:** `native/store-cleanup/store_cleanup.cc:775–809`, especially `:793–805`; `src/store/nativeSafeWrites.ts:39–40`; author report `:68–72`; BLOCK design report `:9, 14`.

- **What this is:** POSIX `createChild` performs `mkdirat`, then `openat`, then captures and checks the opened directory's identity and attachment. The author correctly discloses the gap; the implementation does not return a directory descriptor from the creation syscall.
- **Problem:** Pause after successful `mkdirat(parent, "txn", 0700)` and before `openat`. Another same-user process renames that just-created directory away and puts an existing ordinary directory at `parent/txn`. Resume. `openat` opens the substitute, its same-device identity is captured, and both subsequent checks compare against that newly captured substitute identity. The call can succeed and return mutation authority over a directory it did **not** create. No symlink is necessary, and an empty-directory check would not prove creation provenance.
- **Required restriction:** Treat the result only as **the currently opened, no-follow directory after an exclusive mkdir attempt**, not proof of ownership, emptiness, trusted initialization or a newly created journal namespace. Under the current same-user substitution model, it must **not** bootstrap a trusted Store/transaction/journal directory or justify initialization, deletion, pruning, adoption of existing entries, or absence-of-pending-work claims. Keep that integration unavailable/fail-closed unless an independently reviewed, actually enforced exclusion of substitution across the mkdir/open interval exists, or an accepted bootstrap contract can operate without created-inode provenance. Merely reusing the returned identity as the expected identity, adding another post-check, using random names, relying on 0700, or holding the cooperative lock does not establish the missing property.
- **If we skip it:** A future protocol can treat a substituted directory and its unknown contents as a new trusted workspace. The absence of a directory-delete method does not solve this: the returned object already exposes file creation and namespace mutation. Existing accepted directories must instead have independent authority/identity and content validation before adoption; this report does not design or approve that protocol.

This is an acknowledged unresolved capability/contract boundary, not a claim that the author promised atomic POSIX provenance. No waiver is made. The weaker method may be described accurately as a low-level operation, but its suitability for the required bootstrap remains **BLOCK**. Windows `FILE_CREATE` returns the created handle in the same operation; that does not repair the POSIX branch or constitute Windows behavioral proof.

## Should fix / explicitly unsupported inherited case

### 3. Legacy global constructor still prevents cross-environment acceptance

**Locations:** `native/store-cleanup/store_cleanup.cc:169–185, 262, 394, 1157–1161`; contrast safe-handle per-environment state at `:717–744`.

- **What this is:** The new safe-handle constructor is kept in environment-specific instance data. The preserved legacy class still stores its constructor in one process-global `Napi::FunctionReference`, and every addon initialization assigns to that reference.
- **Problem:** Load the same binary in environment A, then a worker/environment B, then call A's legacy `openDirectory`. B's initialization has replaced the shared constructor reference with B's JavaScript function; assignment, use or later teardown can touch a reference from the wrong thread/environment. Node's documented context-aware addon rules prohibit such persistent JavaScript references in global static state [P3]. No worker-object transfer is needed for this schedule.
- **Fix:** Before claiming multi-environment support, put the legacy constructor in the same properly owned per-environment module data while preserving the legacy ABI, or reject unsupported additional environments before touching shared JavaScript state. Have the coordinator independently exercise load/use/teardown orderings and invalid receivers. Do not infer whole-addon isolation from the new safe class alone.
- **If we skip it:** Multi-environment loading remains outside acceptance and can destabilize the process or legacy cleanup. This is **inherited from `80f573d`**, not a newly introduced main-thread loader regression. It is recorded because legacy compatibility and cross-environment handling were explicitly in review scope; it is not evidence that the current single-environment product has reproduced this failure.

## Remaining native and wrapper inspection

The following are source observations, **not runtime PASS results**. No additional blocking defect was established in these paths by this static pass; the restrictions and evidence gaps remain binding.

| Boundary | Frozen-source observation and remaining limit |
| --- | --- |
| Exact identity | Native `:30–40, 422–430, 576–612` uses lossless unsigned bigint decoding and bigint return values, never a JS number for device/inode identity. Zero inode/file-index values are rejected. Windows combines high/low 32-bit file-index words and rejects non-NTFS bootstrap at `:1144–1150`; this is not a 128-bit ReFS identity implementation. |
| Native names and arguments | `:470–523` bounds UTF-16 before conversion, rejects NUL/unpaired surrogates, bounds leaves to 255 UTF-8 bytes, and rejects traversal, separators, streams, controls, Windows punctuation/device stems, trailing dot/space and COM/LPT superscript forms. Numbers must be finite bounded integers. Root bootstrap alone accepts an absolute path (`:1117–1152`); its final handle is identity/type checked. This is not a promise that every intermediate bootstrap pathname component was opened no-follow. |
| Retained parents and revocation | `:673–710, 758–769` retains parent resources without cycles, verifies parent lineage and bounds child depth to 64. `:1107–1113` revokes a closed directory and therefore later descendant operations. Checks before/after a syscall are not an atomic attachment lock: moving a retained parent during a call can produce an applied/uncertain error after mutation of that retained object. The primitive cannot promise that no such mutation occurred merely because it returned ESTALE. |
| No-follow/type gates | POSIX `:660–669` uses `O_NOFOLLOW`, `O_CLOEXEC`, `O_NONBLOCK` and directory/type flags, followed by descriptor stat checks. Windows `:629–657` uses a retained `RootDirectory`, no-follow reparse opens and synchronous handles; `:576–612` requires successful attribute queries, disk type and the requested file/directory type. No failed query becomes permission to follow/open a weaker target. |
| Windows rights/NT arguments | `:645–653` requests explicit attributes/data/SYNCHRONIZE rights, adds directory-create rights for directories and DELETE for move sources. Numerically these yield source `0x00110183` and child directory `0x00100187`; directory data-bit aliases are the documented list/add-file/add-subdirectory rights [P4–P5]. The options include `FILE_SYNCHRONOUS_IO_NONALERT`, and object names are bounded counted UTF-16 strings with only `OBJ_CASE_INSENSITIVE`. Files are deliberately opened writable even for the read wrapper so flush/access-denied behavior needs real tests. |
| Windows rename record | `:963–986` dynamically resolves `NtSetInformationFile`, uses class 10, a native-aligned HANDLE-containing structure, zeroed storage of `sizeof(record) + nameBytes`, retained target root and `ReplaceIfExists=FALSE`. The allocation includes the native structure size even for a one-character name. No Win32 fallback or replace flag is present [P6]. Successful syscall return still requires the subsequent identity checks. |
| POSIX no-replace move | `:965–1009` uses Linux's raw `SYS_renameat2` with flag 1 or Darwin's `renameatx_np/RENAME_EXCL`; no plain-rename or link/unlink fallback exists. Unsupported declarations/APIs/filesystems fail. A swapped POSIX source can itself be moved; reopening/type/identity mismatch returns an applied error without unlinking it. `sourceIdentity` is the pre-opened source identity, **not** proof of the actual moved entry on an error. The caller must inspect the retained names and verify its durable expected identity and exact bytes [P7]. |
| Exclusive file creation | `:816–834` and `relativeOpen` use POSIX `O_CREAT|O_EXCL` or Windows `FILE_CREATE`, retaining the returned file descriptor/handle. Only these files are marked owned. Existing files are never opened with truncate/overwrite, and failure artifacts are not automatically deleted. An owned descriptor does not prove its original leaf still names that inode after another process moves/replaces the leaf. |
| Bounded reads | `:836–899` limits reads to 16 MiB plus a single growth-detection byte, compares size/identity and timestamps before/after, and immediately attempts to close a newly retained read handle on failure. POSIX uses `pread` with EINTR retry; Windows resets the retained file position. Size/timestamp checks are **not** an immutable snapshot, especially for writes through other descriptors/hardlinks. Independently verified accepted/candidate bytes remain a protocol requirement. |
| Bounded append/write errors | `:901–949` checks ownership/poison state and a 16 MiB resulting-size limit, never truncates, loops short writes and poisons on an uncertain write/verification error. Windows supplies the end-of-file offset on every iteration; POSIX uses `O_APPEND` and retries write EINTR. `bytesWritten` is only the confirmed prefix; an error can have written more than reported. No successful durability or journal-framing claim follows from write success. Filesystem/concurrent-writer behavior still needs the stated platform evidence [P8]. |
| Bounded enumeration / NT record bounds | `:1012–1074` requires 1–4096 entries, rejects overflow rather than returning a prefix, and bounds total scan attempts. Windows requests one entry, checks returned byte count against the buffer/header, zero next-offset, even filename byte length and in-buffer bounds before copying; UTF-16 decoding errors fail. POSIX closes the independent stream through RAII and rejects names that cannot round-trip UTF-8. Unknown names are returned as untrusted input, not silently filtered. No atomic snapshot/pagination guarantee exists [P9]. |
| Sync and close | `:1076–1113` checks file/directory flushes and post-barrier attachment/identity; Darwin file sync also requires `F_FULLFSYNC` or fails. `Resource` at `:525–567` reports explicit close errors, consumes POSIX descriptors without unsafe close retries and preserves a non-invalid Windows handle for an explicit later close attempt. Destructor/temporary-resource closes cannot report errors to callers and are not durability barriers. A later idempotent close does not erase an earlier unknown result. Linux/Darwin reasoning must not silently become a guarantee for every POSIX OS [P10–P12]. |
| Error/uncertainty propagation | `:433–468, 789–809, 825–833, 939–943, 972–1009, 1097–1112` distinguishes preflight, unknown syscall effect and successful syscall followed by failed verification. Collision failures are conservatively unknown. TypeScript `:59–91, 169–192` preserves native details and conservatively marks unexpected mutating wrapper failures uncertain. These flags cover one primitive call, not transaction rollback, durable commit, or an ordinary revision conflict. |
| Capability surface and scheduling | The TS read wrapper exposes no mutation methods, and native `:907` separately rejects writes to non-owned files. TS `:275–289` checks the target wrapper and native `:954–960` checks the target tag; neither fixes finding 1. All Promise methods call synchronous native I/O; they are not worker-dispatched and make no extension-host latency guarantee. No missing binary/API triggers a Node-fs or subprocess fallback. |

### Loader, legacy cleanup and workflow compatibility

`nativeSafeWrites.ts:139–167` retains the same platform/architecture binary location and bundled/source-relative lookup algorithm as the base cleanup loader. It does not import persistence. `nativeCleanup.ts:8–34` maps shared-loader failures back to the same `StorePersistenceError` / `store.nativeCleanupUnavailable`, preserves the nullable legacy open result, and keeps the Promise unlink/close interface. An old binary without `openSafeDirectory` remains eligible for legacy cleanup but fails the new bootstrap explicitly (`nativeSafeWrites.ts:314–325`). These are source compatibility observations, not evidence of a successfully loaded old/new packaged binary.

The new module is imported into production through loader sharing, but no production caller invokes `openNativeSafeDirectory` or routes FilePersistence through the new operations. The current consumer remains `reviewController.ts:35, 394` -> `nativeCleanup.openDirectoryHandle` -> `storeAccess.ts:369–382`. The unchanged legacy POSIX `fstatat`/`unlinkat` gap remains at native `:318–329`; the new capability does not call or fix it. Existing Windows legacy query/close behavior is also not upgraded by the new methods. Retained originals/unknown leaves must not be retired through that legacy unlink path. Finding 3 qualifies multi-environment compatibility.

The exact workflow delta is `.github/workflows/verify.yml:96`: add `native/prebuilds/` to the existing `always()` artifact paths. Matrix, timeouts, checks, conditions, permissions and retention are unchanged. Uploading a binary is evidence collection, not build success, release publication or acceptance.

## Evidence boundaries and handoff

The author report explicitly records **no build/tests**. Its C# Windows probe references are feasibility inputs only; their results were not rerun, loaded as the C++ addon, or used here to declare native correctness. The raw external probe files were not independently re-reviewed in this pass. Source API matching cannot establish the addon ABI, compiler/header compatibility, real reparse behavior, short-write/flush/close failure handling, filesystem durability, minimum/stable editor loading or power-loss ordering.

The coordinator retains the following evidence work, without relaxed assertions or gates:

1. Correct finding 1, re-freeze changed bytes and obtain independent re-review. Exercise the getter on plain, legacy, file/directory, closed, proxy and other-native receivers in isolated processes; validate that wrong receivers cannot reach an unchecked native cast. Include intended multi-environment load/use/teardown behavior under finding 3.
2. Resolve/restrict the POSIX bootstrap contract in finding 2 before any trusted journal/persistence integration. Preserve the ordinary-directory substitution schedule, not only symlink tests. No native PASS can stand in for an accepted composite protocol.
3. Build and execute the actual addon on Windows/NTFS, macOS/APFS and Linux/ext4, with shipped architectures and packaged VS Code 1.90.0/current-stable hosts. Check missing/old binaries, absent NT/syscall entry points, unsupported filesystems and access/sharing failures without fallback.
4. Exercise no-replace collisions, cross-directory/device moves, source/parent/leaf/reparse substitution, retained-descriptor/hardlink writes, revocation and exact 64-bit identities, with independent raw-byte preservation assertions.
5. Inject partial/short/zero writes, effective-then-error mutations, ENOSPC/EDQUOT, read growth, sync/full-sync/close faults and post-syscall verification errors. Assert exact uncertainty fields and no retry, replacement, rollback, deletion, continued poisoned append or false acknowledgement.
6. Cover all read/list/name limits, malformed/undecodable enumeration records/names and complete-scan overflow. Recheck legacy cleanup/loader behavior, strict types, production import graph and unchanged gates. These proposed checks were **not run here**.

Crash/journal ordering, detached-name gaps, same-inode late edits and final active/recovery/terminal-record durability remain the separate BLOCK design report's unresolved protocol work. This report supplies neither a redesign nor a composite acceptance decision. No source review result authorizes currentRevision fabrication, missing-active initialization, publication, a board transition or release Go.

## Working-byte SHA-256 manifest

Actual working bytes, not Git-normalized blobs or compiled artifacts. Git warned that a future checkout operation can normalize the native source's LF bytes to CRLF. Re-freeze and re-review changed implementation bytes rather than carrying this review across a new hash. The report's own hash is supplied separately to avoid a self-referential manifest.

| Path | SHA-256 |
| --- | --- |
| `native/store-cleanup/store_cleanup.cc` | `061b8f5ef6ce9ec8c7d977fd26a0fe5e9b604e5021f8d5ba268156dd3bfe8430` |
| `src/store/nativeCleanup.ts` | `ebf7d208fdff98f52a41770b14e008006d84f800247630d3a6bd5721b005c416` |
| `src/store/nativeSafeWrites.ts` | `8984b5ec5e780ec27b83b4c477b74901af7cb5f0f056ba3e5228a7dafcfd53e1` |
| `.github/workflows/verify.yml` | `cddaf9959e5d94e49cb610589fdd276aaf245da26f570e45022f76ce001e2e64` |
| `docs/reports/T-006-native-safe-write-author-20261204.md` | `7454b224ecabbb9831426c7a55c553edb4b3310b685eb0c88fa38325fb4bf2f4` |
| `docs/reports/T-006-safe-write-design-review-20261203.md` | `e5a858744f0a26c3a97b3b05321005d24904dafa7a1c3543845b71d2804bb5bf` |
| `docs/superpowers/specs/2026-12-03-store-safe-write-design.md` | `04a5370bd173e4af6e9be770aef3bb16128744afc51c43ae005d1e97fb24de2d` |
| `AGENTS.md` | `b88d109dfbcc45d21b27cd730c6fdfd6d47686f9b6f8ded810f2652d495ef52f` |
| `PROJECT.md` | `59200f7c73ae43bc902cbdfe2764ea25bb692d1e0566b02a4d6bd5ae349f4d37` |
| `TASKS.md` | `1de073278d6b4e7aa7acc80a151663b4a6b98da1915e701e7bc213717a3949fd` |
| `STATUS.md` | `c47d5efbf0609c499cde6a85d65ef43e1861e851706e4e10c05eddcb0dc21264` |
| `docs/reports/T-026-owner-scope-decision-20261202.md` | `13e0c8860461e60429f2d0522e1ec27a2641be8269a883a3f395b87942049a9a` |
| `native/store-cleanup/binding.gyp` | `2ca01d1c2be3d8c45e740f9626508b0d902cbb8ba40fe871357773c31ac2623e` |
| `node_modules/node-addon-api/napi-inl.h` (installed inspection input) | `83f7520e9028cee918ca876def8cd982ee67906f2b587c60a9d8d79183b881eb` |
| `node_modules/node-addon-api/package.json` (installed version 8.9.2) | `f26c85879016dd0cd6c2599d4cc79d579383051a82fc2684837cff2e1b6a0d29` |

## Primary references inspected on 2026-12-04

API/source references below support static reasoning only. Repository line references above identify the reviewed implementation; none of these references is execution evidence.

- **P1:** Node `v20.9.0`, `src/js_native_api_v8.cc:916–936`, class accessor versus ordinary-method signatures: `https://raw.githubusercontent.com/nodejs/node/v20.9.0/src/js_native_api_v8.cc`.
- **P2:** Node `v24.22.3`, same source `:1012–1029`: `https://raw.githubusercontent.com/nodejs/node/v24.22.3/src/js_native_api_v8.cc`.
- **P3:** Node `v24.22.3`, `doc/api/addons.md:114–162`, context-aware initialization and global persistent references: `https://raw.githubusercontent.com/nodejs/node/v24.22.3/doc/api/addons.md`.
- **P4:** Microsoft, NtCreateFile parameters/options, relative roots, exclusive create and synchronous access: `https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/nf-ntifs-ntcreatefile`.
- **P5:** Microsoft, file/directory access-right aliases: `https://learn.microsoft.com/en-us/windows/win32/fileio/file-access-rights-constants`.
- **P6:** Microsoft, FILE_RENAME_INFORMATION layout, target root, non-replacement and allocation: `https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/ns-ntifs-_file_rename_information`.
- **P7:** Linux man-pages, rename/no-replace and potentially effective failures: `https://man7.org/linux/man-pages/man2/rename.2.html`.
- **P8:** Microsoft, NtWriteFile end-of-file offset and synchronous file-position behavior: `https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/nf-ntifs-ntwritefile`.
- **P9:** Microsoft, FILE_NAMES_INFORMATION record layout: `https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/ns-ntifs-_file_names_information`.
- **P10:** Apple XNU, file sync/full-device-cache distinction: `https://raw.githubusercontent.com/apple-oss-distributions/xnu/main/bsd/man/man2/fsync.2`.
- **P11:** Linux man-pages, close errors/retry and durability caveats: `https://man7.org/linux/man-pages/man2/close.2.html`.
- **P12:** Apple XNU, close error interface and descriptor-release implementation (relevant close paths inspected, not a complete kernel audit): `https://raw.githubusercontent.com/apple-oss-distributions/xnu/main/bsd/man/man2/close.2`; `https://raw.githubusercontent.com/apple-oss-distributions/xnu/main/bsd/kern/kern_descrip.c`.

**Verdict: BLOCK.** Fix finding 1 before bounded native source acceptance. Enforce finding 2's bootstrap restriction; do not waive the unresolved provenance requirement. Finding 3 remains an inherited cross-environment compatibility restriction until corrected or explicitly unsupported. No build/native behavior, composite protocol, product feature, test matrix or release sign-off is granted.
