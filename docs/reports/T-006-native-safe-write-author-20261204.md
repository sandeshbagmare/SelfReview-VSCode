# T-006 retained-directory native safe-write author handoff

Date: 2026-12-04. **Source candidate only; not built, tested, approved or accepted.** The composite transaction/journal design remains **BLOCK**. This does not fix or route `FilePersistence`, authorize publication, or change the release No-go.

## Scope and provenance

Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-006-safe-write-20261203`, branch `feature/T-006-safe-write-20261203`. Production base is `80f573d63c4ec4a91398298b88569380ae59e564`; the initial test-only HEAD was `0ad878fbcd75817a774ca39d80168b1749d71b60`. During authoring, HEAD independently advanced to documentation commit `d477dc0ce6dcba0dea5321b18c84367ea25ca118`. Its delta from the initial HEAD contains STATUS and reports only, not the production paths below. No commit, push, CI invocation or nested delegation was performed here.

Read AGENTS, PROJECT, TASKS, STATUS, the safe-write specification, the design review, the relevant architecture/contracts, the existing native cleanup implementation/loader/callers, and the Windows probe results/source. The supplied existing real-child-process RED is `03-safe-write-both-windows-red-01`: two behavioral failures/four passes at external raw-byte assertions. It was not rerun here, and no missing-method or missing-binary failure is offered as behavioral RED.

Owned path delta:

- `native/store-cleanup/store_cleanup.cc`: additive safe-write capability in the existing Node-API 8 addon; existing cleanup entry points and unlink implementation retained.
- `src/store/nativeCleanup.ts`: retain its API, result and unavailable-error mapping; share the existing packaged-binary lookup through the new module.
- `src/store/nativeSafeWrites.ts`: new independent types, structured errors and explicit Promise wrappers; no persistence runtime/type import and no routing change.
- `docs/reports/T-006-native-safe-write-author-20261204.md`: this handoff.
- `.github/workflows/verify.yml`: **only add `native/prebuilds/` to the existing always-upload artifact path list; no other workflow/settings/gates change.** These are evidence artifacts, not release publication or approval.

Apart from the one workflow path above, no tests, package/lock/config files, scripts, persistence implementations or boards were edited by this author. The shared worktree's other changes are not this delivery.

## Exact interface

`NativeStoreIdentity` is `{ readonly dev: bigint; readonly ino: bigint }`. Neither component passes through a JS number. `openNativeSafeDirectory(path, expected): Promise<NativeStoreDirectory>` is the only safe-write bootstrap accepting a filesystem path. A missing/incompatible addon fails closed, without a Node-fs/subprocess fallback.

All native methods below are synchronous on the calling thread. The TypeScript methods return Promises to fit future persistence callers; they do **not** dispatch to a worker or make extension-host responsiveness claims.

| Capability | Promise API / result | Decision |
| --- | --- | --- |
| Directory | `identity` | Captured retained directory identity; readable after close for diagnostics, not proof of current attachment. |
| Directory | `openChild(name, expected): Directory` | Basename-relative no-follow open; compare expected identity, require same filesystem, verify retained lineage. |
| Directory | `createChild(name): Directory` | Exclusive creation, then retain/inspect the actual opened child; POSIX mode 0700 subject to umask. Existing names are never adopted on a creation error. See the POSIX creation boundary below. |
| Directory | `createExclusive(name): OwnedFile` | Atomic exclusive file create and retained descriptor; POSIX mode 0600 subject to umask. Never truncates, opens an existing file for writing, or deletes a failure artifact. |
| Directory | `readNoFollow(name, limit): { bytes, identity, file }` | Retain a regular file, take a bounded read, return a read/sync/close-only wrapper. Failed reads close the newly retained file immediately. |
| Directory | `moveNoReplace(sourceName, targetDirectory, targetName): Identity` | Same-filesystem, retained-directory no-replace move of a regular file. Return post-move identity only after matching the reopened destination to the pre-opened source handle. No implicit file/namespace durability. |
| Directory | `entries(limit): readonly string[]` | Complete scan of at most `limit` entries, with `1 <= limit <= 4096`; overflow is E2BIG, never a silently truncated prefix. No snapshot/pagination guarantee. |
| Directory | `syncNamespace(): void` | Explicit namespace barrier on the retained directory. |
| Directory | `close(): void` | Idempotent after successful close; explicitly revokes future directory/descendant operations. |
| ReadFile | `identity`, `read(limit): { bytes, identity }`, `sync()`, `close()` | No mutation methods in the wrapper. Native ownership checks also reject write attempts on read handles. |
| OwnedFile | All ReadFile methods, plus `writeAll(bytes)` and `append(bytes)` | `writeAll` is permitted only for a first write to an empty exclusively created file. Both methods append without truncation, loop on short writes, and poison further writes on uncertain errors. Append framing/checksums belong to the separate journal protocol. |

Reads allow `0 <= limit <= 16 MiB` and inspect identity/size before and after reading, including an extra-byte growth check. POSIX also compares modification/change timestamps; Windows compares the available last-write timestamp. Owned writes are bounded to 16 MiB total, validate the resulting size, and retry POSIX EINTR on read/write only. These checks are not an immutable-content snapshot or proof against concurrent writes through another descriptor/hardlink.

Basenames are bounded to 255 UTF-8 bytes (and at most 255 UTF-16 units before conversion). Native validation rejects NUL/unpaired surrogates, separators, dot/dot-dot, colon/alternate streams, control characters, Windows invalid punctuation, trailing dot/space, reserved device stems/extensions and COM/LPT superscript-digit forms. Listing returns untrusted names without silently filtering unknown entries; undecodable names fail closed. Child depth is bounded to 64 to bound retained-lineage verification. The bootstrap path is bounded, absolute and identity checked; POSIX non-root trailing-slash forms and Windows device/extended namespace paths are rejected rather than weakened to a path fallback.

## Native source decisions

- **Retention and authority:** new handles use RAII resources, shared parent retention without cycles, per-environment constructor cleanup and Node-API 8 type tags for cross-directory move arguments. Child attachments and retained identities are checked before use and after successful namespace mutations/barriers. The repository anchor is its retained identity, not a re-resolved pathname; renaming/replacing that original pathname cannot redirect operations to its replacement. Explicit parent close revokes subsequent operations. Higher-level host authority still must close/revoke capabilities and stop scheduling forward writes; this addon does not implement the host permission policy.
- **Linux:** `openat`/`mkdirat`/`fstatat(AT_SYMLINK_NOFOLLOW)` and retained descriptors; regular-file opens include O_NOFOLLOW, O_CLOEXEC and O_NONBLOCK (avoid blocking on substituted special files). Publication/retirement uses `syscall(SYS_renameat2, ..., RENAME_NOREPLACE=1)` only. Missing syscall declarations or unsupported syscall/filesystem behavior fails closed. No plain-rename or link/unlink imitation.
- **Darwin:** equivalent retained-relative opens; `renameatx_np(..., RENAME_EXCL)` only. File durability requires `fsync` **and** `fcntl(F_FULLFSYNC)`; namespace durability requires directory `fsync`. Unsupported/full-sync errors are surfaced, including EINVAL/ENOTSUP, never ignored. The transaction architect must order these independent barriers, including any final device-cache barrier; these primitives are not a power-loss proof.
- **Windows:** root bootstrap uses an identity-checked writable directory handle and requires retained-handle `GetVolumeInformationByHandleW` to identify **NTFS**. Other Windows filesystems are explicitly unsupported: in particular the existing 64-bit dev/ino contract must not silently stand in for ReFS's 128-bit identities. Zero inode/file-index identities are rejected on all platforms. This volume-query guard is source only, not an additional successful probe claim. Every subsequent leaf/child open uses `NtCreateFile` with retained `OBJECT_ATTRIBUTES.RootDirectory`, only OBJ_CASE_INSENSITIVE, FILE_OPEN_REPARSE_POINT and FILE_SYNCHRONOUS_IO_NONALERT. Explicit rights include READ_DATA, WRITE_DATA, READ_ATTRIBUTES, WRITE_ATTRIBUTES and SYNCHRONIZE; directories add APPEND_DATA (directory creation rights), source moves add DELETE. The source-move mask is the probe's `0x00110183`, child-directory mask `0x00100187`. Attribute/type queries must succeed; reparse points and non-disk/non-regular targets fail closed. Files are opened writable for explicit FlushFileBuffers support, including read-capability files; read-only targets can therefore fail access checks instead of falling back.
- **Windows move:** dynamically resolve `NtSetInformationFile`, use information class **10 / FileRenameInformation**, retained target RootDirectory and ReplaceIfExists=FALSE. The structure uses native HANDLE alignment and sufficient storage even for one-character basenames. No Win32 `SetFileInformationByHandle(FileRenameInfo)` attempt/fallback. Owned append uses synchronous `NtWriteFile` with FILE_WRITE_TO_END_OF_FILE on **each** short-write iteration. Directory/file durability uses checked `FlushFileBuffers`; no swallowed access-denied exception.
- **Source substitution:** POSIX can move a different leaf between pre-open and rename. Post-move no-follow/type/identity verification catches a changed source identity; any error after a successful rename is marked applied and leaves the actual moved entry retained. A substituted symlink is never followed, overwritten or deleted. The caller must reopen the retained name and compare identity and bounded exact bytes to its durable expected preimage; a native successful return alone never authorizes acceptance.
- **Lifetime:** failed construction/open/read paths release retained handles, while on-disk created/moved entries remain untouched. Explicit close errors propagate. Windows retains a non-invalid handle after a close failure for a later close attempt; POSIX close is not retried against a potentially reused descriptor. Destructors release resources but cannot report close errors or substitute for explicit durability. Retained parent resources remain alive while dependent wrappers exist; an explicit parent close still revokes access.
- **Compatibility:** the legacy cleanup `openDirectory`/`unlink`/`close` ABI and `openDirectoryHandle` Promise interface remain available. The old POSIX check/unlink race is **not** repaired or made safe by this addition. None of the new safe-write APIs calls it. Future persistence must retire uncertain candidates/locks via no-replace moves, not use legacy unlink for originals or unknown leaves.

## Error contract

`NativeSafeWriteError` carries `code`, `operation`, `applied`, `mayHaveApplied`, optional OS `nativeCode`, confirmed-prefix `bytesWritten`, and pre-opened `sourceIdentity` on attempted move errors. The booleans apply to **one primitive invocation**, never the whole transaction:

| applied | mayHaveApplied | Meaning |
| --- | --- | --- |
| false | false | Validation/authority/preflight failure before this invocation's mutation syscall. Earlier transaction mutations are not rolled back. |
| false | true | A mutation/flush/close syscall failed or progress is uncertain. This deliberately includes native collision failures; do not infer no effect solely from an OS error code. |
| true | true | The requested mutation/write/barrier completed, but a subsequent verification failed. This is not durability, unchanged content or a commit acknowledgement. |

No error performs overwrite rollback, deletion, implicit mutation retry, or original/evidence pruning. Unsupported APIs are explicit ENOTSUP. Unexpected wrapper errors during mutating calls conservatively retain uncertainty. After an uncertain append/write, only inspection/sync/close are permitted on that owned file; a caller cannot continue appending to an assumed-good journal.

## Boundary that must not become an unstated safety claim

POSIX does not return a directory descriptor from `mkdirat`. `createChild` necessarily performs exclusive mkdir followed by no-follow open and retained identity/attachment checks. Its returned identity is the **directory actually opened**; it is not atomic proof that this is the inode mkdir created if another same-user process substitutes an ordinary directory before the first capture. There is no directory ownership/deletion capability here, and this source does not waive that distinction. An integrating bootstrap/journal protocol that requires atomic created-directory provenance must remain **BLOCK** until that requirement is resolved; do not use this method as such proof. No raw-path workaround or claimed parent-race acceptance is supplied.

Likewise, timestamp/size checks and stable identities cannot prevent or prove absence of a concurrent same-inode edit. Retain originals plus independently durable accepted/candidate bytes, bind identities in the journal, and perform protocol verification/authority checks. Full scans are bounded but not atomic directory snapshots. A successful low-level operation does not authorize initializing a missing active file, accepting a candidate pair, ignoring a pending journal, or classifying an uncertain result as an ordinary revision conflict.

## Evidence inspected; validation not performed

Probe directory: `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/windows-namespace-probe/`.

- `result-02.json`: the real Win32 root-relative rename attempts returned 87. READ_ATTRIBUTES-only directory flush failed with 5; writable directory modes succeeded. Its failed retention/publication are not suppressed.
- `result-03.json`: real NtSetInformationFile class 10 collision/preserve/publication and writable-directory flush feasibility on non-elevated NTFS. That earlier source used absolute source opens; it was not copied into the product capability.
- Updated `NamespaceProbe.cs` and `result-07.json`: actual source-relative NtCreateFile plus target-relative NT rename, both collision byte strings preserved, retained original-parent behavior under path replacement, late-descriptor edits reaching retained preimages without changing the candidate, and writable-directory flush success, on non-elevated NTFS. The successful explicit access mask includes SYNCHRONIZE; the supplied failed generic-only experiments are not claimed to work. The probe does not test reparse rejection.

These are API feasibility inputs, **not** addon compilation, packaged-binary, minimum/stable VS Code, all-OS, race-exhaustion or power-cut proof. No claim that the independent Windows probe verified this C++ implementation is made.

Performed only source inspection/read-back, read-only Git provenance/scope inspection, SHA-256 hashing, and `git diff --check` (no whitespace error; Git warns this native working-copy LF file will be normalized to CRLF when it next touches the checkout). No compiler discovery, install, build, typecheck, lint/formatter, test, CI trigger, commit or push was run. No binary was loaded to claim a pass. Author inspection is not independent review or tester sign-off.

Required coordinator handoff: independent source review first (including the POSIX creation boundary and bootstrap contract), actual three-platform native builds and tests, short-write/effective-then-error/close/flush faults, names/type/reparse/parent/source substitution, cross-directory moves/collisions/unsupported filesystems, descriptor/hardlink races, bounded scans/reads, legacy cleanup/loader regression and import graph, followed by packaged official minimum/stable editor tests. Actual device/power-cut ordering remains separate. No gate is lowered or marked passed here.

Primary API references used for source decisions: Linux man-pages `rename(2)`, `open(2)`, `fsync(2)` and `close(2)`; Apple XNU `bsd/man/man2/rename.2`, `fsync.2`, `close.2` and `bsd/kern/kern_descrip.c` (descriptor release before final close error); Microsoft Learn `NtCreateFile`, `NtSetInformationFile`, `FILE_RENAME_INFORMATION`, `NtWriteFile`, `NtQueryDirectoryFile`, `FILE_NAMES_INFORMATION`, `FlushFileBuffers`, `GetVolumeInformationByHandleW` and naming conventions. Local probe results above are kept distinct from API documentation.

## Frozen working-byte SHA-256 manifest

These are actual working-file bytes, not binaries or claims of a built artifact. Git newline normalization can change a future checkout's byte hash; re-freeze/review any changed bytes. This report cannot contain its own stable SHA; its separate hash is supplied with the handoff.

| Path | SHA-256 |
| --- | --- |
| `native/store-cleanup/store_cleanup.cc` | `061b8f5ef6ce9ec8c7d977fd26a0fe5e9b604e5021f8d5ba268156dd3bfe8430` |
| `src/store/nativeCleanup.ts` | `ebf7d208fdff98f52a41770b14e008006d84f800247630d3a6bd5721b005c416` |
| `src/store/nativeSafeWrites.ts` | `8984b5ec5e780ec27b83b4c477b74901af7cb5f0f056ba3e5228a7dafcfd53e1` |
| `.github/workflows/verify.yml` | `cddaf9959e5d94e49cb610589fdd276aaf245da26f570e45022f76ce001e2e64` |
| `docs/superpowers/specs/2026-12-03-store-safe-write-design.md` (input) | `04a5370bd173e4af6e9be770aef3bb16128744afc51c43ae005d1e97fb24de2d` |
| `docs/reports/T-006-safe-write-design-review-20261203.md` (current input) | `e5a858744f0a26c3a97b3b05321005d24904dafa7a1c3543845b71d2804bb5bf` |
| `windows-namespace-probe/result-02.json` (evidence input) | `25525ba282cd04195fa745eda426a90d1431a5f7a3af60fb84dfec5794e49ab4` |
| `windows-namespace-probe/result-03.json` (evidence input) | `cc639245940608df35f7526cdd27f329165d02cb22fdbb30108327fb4829a3a2` |
| `windows-namespace-probe/result-07.json` (evidence input) | `8179e4fabb06c4f6b6e94622166b84ba02501917ca9fcf059146a5174d6f4897` |
| `windows-namespace-probe/NamespaceProbe.cs` (updated evidence input) | `09b0fc73eced6d122e7b56053cee686ccfe2929428ce3d4ed71fd73b8c0f9858` |
