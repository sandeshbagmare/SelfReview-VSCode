# T-029 Windows parent-replacement schedule diagnosis

Date: 2026-12-04. **Diagnosis only; no fixture or production fix. One authorized distribution-artifact matrix completed. No native-suite PASS or task acceptance. Probe lease consumed and released.**

## Scope and conclusion

Primary: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-006-safe-write-20261203`, branch `feature/T-029-native-safe-writes-20261204`, observed HEAD `83d8f22998e920f09cfb0b005a3e0b7fec439ab3`. The pushed test snapshot is `ef3252db4b955ad917576192613908aee973cbdb`. Existing production/tests/fixtures/configuration/boards/prior reports are untouched. New owned outputs are this report and the diagnostic `probe.cjs` / `result.json` under the external evidence directory below, plus its fresh retained temporary fixtures.

**The obstruction is an open descendant directory or file during Node's legacy Windows ancestor-rename schedule, not an unshared legacy root.** With a genuine safe root held, the same Node rename succeeds with no descendant handles, including when the legacy root is also held. Adding only the held native child directory is sufficient for EPERM. A retained file directly under the root is independently sufficient. Closing only the unneeded legacy root does not unblock the full schedule. No capability under test was closed to force a rename, and no failed attempt was retried.

This explains why the first fixture `fs.renameSync(work, captured)` fails before any subsequent native confinement/stale-lineage assertion is reached. It does not establish that native confinement passed, and the refusal must remain a fixture failure rather than a skip, positive-control pass or native behavioral RED.

## Complete saved-log inventory for the requested jobs

External evidence root (E): `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204`. All line numbers below refer to its unchanged raw `ci-47221239637-job-<job>.gh.log`, not a stripped/reformatted copy. No CI query or action was performed.

| Job / step | Six operation cases | Other failures and full totals |
| --- | --- | --- |
| Windows minimum `144663735405`, unit | Five pass; only parent-replacement fails. Six-case results at 428-434; exact fixture failure/marker at 514-516. | Two pre-existing active/recovery preservation assertions in `comments/process-boundaries.test.ts`, at 529 and 2271, each an exact Buffer mismatch. Total 3 failed / 700 passed, 703 tests; 2 failed / 47 passed files (4023-4024). |
| Same job, coverage | Five pass; only parent-replacement fails. Six-case summary at 4868; exact fixture failure at 5074-5076. | The same active/recovery Buffer mismatches at 5089 and 6831. Total 3 failed / 742 passed, 745 tests; 2 failed / 54 passed files (8583-8584). |
| Windows stable `144663735660`, unit | Five pass; only parent-replacement fails. Summary/results at 429-435; exact fixture failure at 513-515. | Active/recovery preservation Buffer mismatches at 528 and 2270. Total 3 failed / 700 passed, 703 tests; 2 failed / 47 passed files (4022-4023). |
| Same job, coverage | Five pass; only parent-replacement fails. Six-case summary at 4867; exact fixture failure at 5084-5086. | Active/recovery mismatches at 5099 and 6841, plus the three additional failing tests listed immediately below. Total 6 failed / 739 passed, 745 tests; 4 failed / 52 passed files (8636-8637). |
| Linux minimum `144663735208`, comparison only | All six pass in unit (579) and coverage (5031), including parent-replacement. | Full run remains failed: original active, recovery and retained-descriptor preservation cases; 3/703 unit and 3/745 coverage failures. This is not product or whole-matrix acceptance. |

The additional Windows stable **coverage** failures are not omitted or attributed to the native fixture:

- `tests/unit/comments/undo.test.ts:48`: “restores a root thread before the nearest surviving original successor when both immediate neighbours were deleted”; 5000 ms test timeout (8592-8601).
- `tests/unit/comments/undo.test.ts:330`: “restores complete root deletion with metadata, replies and original thread position”; 5000 ms test timeout (8605-8614).
- `tests/unit/git/errors.test.ts:245`: “does not let ambient Git index redirection select a different repository's index”; 5000 ms test timeout (8618-8627), with a second failure block for that same test reporting `EBUSY: resource busy or locked, rmdir 'C:\Users\RUNNER~1\AppData\Local\Temp\selfreview-scopes-fyyK2B\repo'` (8631-8633). Thus seven reported failure blocks cover six failing tests, not seven distinct tests. No root cause, waiver or fix for these other failures is claimed here.

In all four Windows unit/coverage operation failures, a verified actual-native case marker precedes `kind=failure, phase=fixture` and Node's `EPERM`, `rename`, `fixture/work -> fixture/captured`. Windows minimum marker binary SHA is `32a2ff86a1a73b82d081562fd0b4999822994b88d1fb39017771759f705f9997`; stable is `b0beb16aa25fc68daeb8f8d5c37219ebd4a47095fa3f70273f4e72014bf3c900`. Both print Windows-checkout C++ SHA `59e662982d821ed98b221fb0eafe99c8bebffb9902a532519a184f1a35da3d50`. These are **not** the separate earlier artifact binary used by the authorized diagnostic.

## Actual source and OS API boundary

The frozen `tests/fixtures/native-safe-operations.cjs` closes the initial native control file at 424, but retains the legacy root opened at 409. In parent-replacement, it opens the native branch directory at 278 and retains its file at 279-284 before the first host rename at 287. The second host rename is at 305; the first refusal means that second schedule and the native assertions after it have not been exercised by these Windows failures.

Actual `native/store-cleanup/store_cleanup.cc` inspection:

- Legacy root open (231-235): `FILE_READ_ATTRIBUTES | SYNCHRONIZE`, `FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE`, backup semantics and open-reparse-point.
- Safe root open (1143-1145): `GENERIC_READ | GENERIC_WRITE | SYNCHRONIZE`, the same three share flags, backup semantics and open-reparse-point.
- Relative child/file open (645-653): explicit read/write-data, read/write-attributes and SYNCHRONIZE; directories additionally request FILE_APPEND_DATA; source-move opens additionally request DELETE. All use the same three share flags, directory/non-directory type constraint, open-reparse-point and synchronous non-alert I/O. A read/sync-only capability's logical write refusal does not mean its Windows OS handle was opened without write access.
- All five `FILE_SHARE` sites (233, 334, 364, 651, 1144) include DELETE. Sites 334 and 364 belong to legacy unlink paths, not extra handles used by this schedule. “Legacy root is unshared” is disproved by source and by the isolated root-plus-legacy outcome.
- Safe directory `close()` revokes its capability and closes its resource (1118-1123). Closing branch/root or the retained descriptor before interference would remove the authority/descriptor boundary being tested, not repair this schedule.

Node `v24.22.3`'s bundled libuv `deps/uv/src/win/fs.c`, `fs__rename` (2333-2339 in the consulted upstream file), directly calls `MoveFileExW(source, destination, MOVEFILE_REPLACE_EXISTING)` and translates `GetLastError`; it does not request the extended POSIX rename flags. Microsoft's rename-information reference documents legacy open-descendant restrictions separately from the extended flag form. FILE_SHARE_DELETE permits compatible delete-access opens; it does not by itself prove that this ancestor-directory rename API accepts an open descendant.

The diagnostic captured exactly the Node-visible errors: `code=EPERM`, `errno=-4048`, `syscall=rename`, full source/destination, own error properties and stack. Node did **not** export the underlying NTSTATUS or Win32 GetLastError value here; neither a particular NTSTATUS nor DOS error 5 is presented as measured evidence. The observed blocker is isolated at the Node/MoveFileExW schedule boundary on the recorded Windows environment, not a universal claim about every Windows rename API/version.

## The one authorized probe

Command actually executed once from the primary directory, tool deadline 15000 ms, exit code 0:

```powershell
& 'C:/Users/bagma/AppData/Local/npm-cache/_npx/c9870267d9e0f935/node_modules/node/bin/node.exe' 'C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/T029-windows-parent-diagnosis/probe.cjs'
```

Process: Node `v24.22.3`, win32/x64; Windows `10.0.26300`, Windows 11 Home Single Language. The result's UTC interval is `2026-12-03T23:47:41.874Z` through `23:47:42.205Z` (December 4 local work date). Exit 0 / `completedMatrix=true` means the seven diagnostic observations and readbacks completed, **not** that the six tests or native implementation passed. Output explicitly records `nativePass=false`, `sixCaseSuitePass=false`, `journalAccepted=false`.

The probe requires the **original downloaded prebuild in place** at E/`native-ci-artifact-15775494896/native/prebuilds/win32-x64/store_cleanup.node`: 206336 bytes, SHA `eb32e4ad814995bb19c7904795292998ea2283cbf7e2f16f2e3d9c5ea373aaae`, receipt artifact `15775494896`, earlier run `47210238394`, candidate `a7b0d75c644fdcbe40bdf4ed3a39597bad2e42a6`. It checks the actual executable, receipt, binary, unchanged tests and C++ byte profiles; no copy into a local prebuild/compiler directory, addon rebuild, fake DLL, VM, worker thread or alternate implementation was used. Receipt archive digest remains not independently recomputed.

Before **each** rename comparison, a genuine safe root opens against independently observed BigInt dev/ino, its native identity matches, and an actual native control read matches exact file identity and bytes. Additional handles are independently identity/read checked before the comparison. Legacy has no identity getter: its real `openDirectory` constructor verifies the supplied dev/ino; no borrowed getter is used. Fresh groups differ only in which handles remain open, not payload topology. The initial control is closed as in the real fixture except for the explicit open-control discriminator. A full-fixture variant closes only the unnecessary legacy root.

Each group has exactly one Node rename attempt; the probe contains no retry-after-close. Genuine safe roots, branch directories and retained descendant files remain open until after the comparison/readback. Exact raw errors, before/after physical names, literal bytes, file hashes, lossless dev/ino identities, handle states at rename, post-rename native identity/read controls and final closure records are in E/`T029-windows-parent-diagnosis/result.json`. All seven physical readbacks matched; all final closures succeeded. All fixtures, including unsuccessful schedules, are retained.

### Discriminating outcomes

Fresh owned batch: `C:/Users/bagma/AppData/Local/Temp/opencode/T029-windows-parent-diagnosis-6xdWT3`. Each physical group directory below is relative to that batch. All devices are decimal BigInt `4067598877`; the table records root inode identities (full child/file identities are in the result).

| Group directory | Handles still open at the single rename | Root ino | Node result |
| --- | --- | --- | --- |
| `root-only-control-closed-QuYg5V` | Safe root only | `8725724278135483` | Returned; work became captured with exact original identities/bytes. |
| `root-plus-legacy-ntpVLP` | Safe root + legacy root | `4222124655510167` | Returned; same physical invariants. |
| `root-plus-child-directory-I19X0c` | Safe root + branch directory; no retained file | `1125899913608390` | EPERM; names/identities/bytes unchanged. Branch ino `1125899913608391`. |
| `root-plus-child-and-retained-file-CN6PLh` | Safe root + branch + retained descendant file | `562949960187086` | EPERM; unchanged. |
| `full-fixture-u8bW0N` | Safe root + legacy root + branch + retained descendant file | `281474983476437` | EPERM; unchanged. |
| `full-close-unneeded-legacy-ETEzVM` | Safe root + branch + retained descendant file; legacy/control explicitly closed | `281474983476444` | EPERM; unchanged. |
| `root-plus-open-control-x1a8wp` | Safe root + actual root control-file read capability; no held child directory | `281474983476451` | EPERM; unchanged. |

The child-directory-only row identifies an obstruction **without** the retained file or legacy root. The open-control row independently identifies an open file as sufficient. Root-only and root-plus-legacy are successful discriminator schedules, not substitutes for the real retained-descendant test.

## Smallest fixture-only candidate, not implemented or validated

Replace only the Windows **interference actor** for the two directory renames at the existing fixture-change points; leave both native capabilities and the retained file open, all protocol stages, asserted bytes/identities/effect flags, post-namespace file flushing, watchdogs and parent snapshot oracles unchanged. No source access/share-mode/ABI change is indicated. An external process using the same Node rename/.NET Directory.Move is not established as a solution merely by being a different process: the candidate must use the appropriate actual OS rename API.

Reuse the frozen external C# feasibility source's `NtCreateFile`, `NtSetInformationFile`, IO_STATUS_BLOCK and architecture-correct rename-buffer layout/provenance. A narrowly scoped test-only Windows actor would open the identified directory with its own DELETE-capable handle and read/write/delete sharing, validate expected identity/type/no reparse and a vacant same-volume target inside the owned envelope, then request **`NtSetInformationFile(FileRenameInformationEx=65)` with `FILE_RENAME_POSIX_SEMANTICS=0x2` and no replace-existing flag**. Its receipt must include raw NTSTATUS/DOS mapping and independently verified old/new names/identities. Replacement directory creation remains after the successful rename, at the existing stage; descendant replacement remains after the first confined mutation. This is actual external filesystem interference, never emulated Store effects or a production test hook. Prepare actor readiness during test setup if needed; do not move the actual interference earlier or increase any timeout. Refusal/unavailability remains SETUP/FIXTURE failure, never skip/pass.

**Provenance limit:** the supplied feasibility report and its frozen E/`windows-namespace-probe/NamespaceProbe.cs` / `result-07.json` are useful prior non-elevated NTFS evidence, but the inspected source uses class **10** for file moves (154-155) and `Directory.Move` for parent replacement (223-224), with only the root held at that rename. Its successful late-descriptor file move is a different schedule. No FileRenameInformationEx actor or retained-descendant directory-rename receipt was present in those listed files (or the seven C# snapshots inspected). Thus the exact extended-directory actor above remains a **candidate requiring a separately authorized real receipt and independent fixture review**, not a claimed previously verified solution. No second probe or actor execution was performed here.

After such actor feasibility is demonstrated under the exact held-capability schedule and existing budgets, the unchanged native oracles must run in fresh supported-platform CI. This diagnosis does not accept native runtime/whole-suite behavior, storage integration, durability, journal reconciliation, cross-environment behavior or product/editor compatibility. Existing persistence failures and all other coverage failures remain open.

## Relevant file-byte freeze

Repository paths in this table are relative to the primary directory above.

| Path | SHA-256 |
| --- | --- |
| `native/store-cleanup/store_cleanup.cc` | `1dd6fd15fb366cfa03704befdcf43f6d37b7c8be0bd4fb97f2e9536fc445f491` |
| `tests/unit/comments/native-safe-operations.test.ts` | `22bd16b632f06f5b3308248978698f1c5514a2ff647bb5aa8ba3b66b772795c4` |
| `tests/fixtures/native-safe-operations.cjs` | `ee2306d2f0c37bc84ededd0c17b8032f057b709eff40237a8efdba371f7efd63` |
| `docs/reports/T-006-windows-safe-write-feasibility-20261204.md` | `e64425f259c0193b2b2a8167375533d20ba1edc725cf966eb624fb61bc098c3f` |

The probe separately computed and required canonical-LF C++ SHA `5da7fe18baabff0e36b2f64fa01c7441a52850ce4a74cb0f5ebd66d2678fc1e9` and all-CRLF Windows-checkout SHA `59e662982d821ed98b221fb0eafe99c8bebffb9902a532519a184f1a35da3d50`. These are explicit transformations of the unchanged source, not reassigned raw-byte hashes or a local compilation attestation.

External paths in this table are relative to E above.

| Path | SHA-256 |
| --- | --- |
| `T029-windows-parent-diagnosis/probe.cjs` | `2c3257433d7ad06e174204a46ff27eeb76c43455b17670419f52ad6b2f505e76` |
| `T029-windows-parent-diagnosis/result.json` | `61486fd23636a43a19cdac546e48967f2fd3bcd1faabdaedb076fd07e8548e5d` |
| `native-ci-artifact-15775494896.receipt.json` | `4eccdf92b52719059e03b51970685635fe3a1a16f3e5f00ef0c2da08ce807a58` |
| `native-ci-artifact-15775494896/native/prebuilds/win32-x64/store_cleanup.node` | `eb32e4ad814995bb19c7904795292998ea2283cbf7e2f16f2e3d9c5ea373aaae` |
| `windows-namespace-probe/NamespaceProbe.cs` | `09b0fc73eced6d122e7b56053cee686ccfe2929428ce3d4ed71fd73b8c0f9858` |
| `windows-namespace-probe/result-07.json` | `8179e4fabb06c4f6b6e94622166b84ba02501917ca9fcf059146a5174d6f4897` |
| `ci-47221239637-job-144663735405.gh.log` | `e4ebfe4df8581b7711921b1c817ec939ca22c8a17b2044f7da797a99987ff18e` |
| `ci-47221239637-job-144663735660.gh.log` | `85efe89d599d42c0f557f726a4fc8f0837153d56067f915bfe673a47bc4bc29c` |
| `ci-47221239637-job-144663735208.gh.log` | `78a2a0abd54e4cff74517183b7857ee9b663c923c60f03f91612eeb48e86695d` |

The pinned Node executable in the actual command is SHA `86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6`. This report's own read-back hash is supplied separately to avoid self-reference. The executed diagnostic JS and raw result are frozen unchanged after the single run.

## Primary references and release of lease

Consulted December 4, 2026; API documentation is explanation/proposal support, not substitute execution evidence:

- [Node v24.22.3 bundled libuv Windows fs.c](https://github.com/nodejs/node/blob/v24.22.3/deps/uv/src/win/fs.c#L2333-L2339): actual MoveFileExW rename dispatch.
- [Microsoft MoveFileExW](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-movefileexw): legacy path rename and flags.
- [Microsoft CreateFileW](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew): access/share compatibility; share flags persist regardless of process context.
- [Microsoft FILE_RENAME_INFORMATION](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/ns-ntifs-_file_rename_information): open-descendant restrictions, DELETE access, target-relative buffer and extended POSIX flag. Its documented flag description is not itself proof that this exact retained-descendant directory schedule succeeds.
- [Microsoft NtSetInformationFile](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/nf-ntifs-ntsetinformationfile) and [FILE_INFORMATION_CLASS](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/wdm/ne-wdm-_file_information_class): user-mode Nt naming and class 65 (Windows 10 1709+), not access-check-bypass classes.

The single serial probe ran once, without network, installation, build, policy change, elevation request, global PID kill, nested process/thread test or delegation. All native and host filesystem mutations were confined to newly allocated approved temporary envelopes; only new evidence/report files were written outside them. No fixture fix, second probe, npm command, CI action/query or Git mutation was performed. Final read-back/hash/scope checks are metadata only. This report and evidence are released for review; the execution lease is no longer held. No test is relabelled green and no board state is advanced.
