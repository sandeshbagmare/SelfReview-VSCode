# T-006 native safe-write architecture/security review

**BLOCK — DESIGN ONLY.** Exact-spec review updated 2026-12-04; requested filename retained. Production base: `80f573d63c4ec4a91398298b88569380ae59e564`, branch `feature/T-006-safe-write-20261203`. No behavioral acceptance, tester sign-off or safety waiver.

## Findings and smallest complete correction

**Builder check of D:** actual-destination retention, no-replace publication/restoration, unsupported fail-closed and all-write routing are correctly required. **Gap/journal recovery is stated, not fully specified.** Existing evidence is red, not acceptance [E].

1. **Journal ordering/state (D:34–41).** Staging currently precedes manifest creation: reverse that ordering, with explicit exclusive lock/journal/parent bootstrap rules. Specify manifest version, parent/file identities, names, expected absence/raw hashes, candidate hashes, bounded framed/checksummed sequence and terminal record. Each phase needs durable intent → mutation → file/namespace barriers → durable outcome. A crash between syscall and outcome cannot mean “not applied.” Scan journals before missing-active initialization/migration, regardless of lock removal; torn/unknown records block [R3].
2. **Crash table/barriers (D:41,45).** Define proof of “no detach,” not just matching hashes. Preserve `beforeActive` **before first detach**: after termination/operator lock removal, validated untouched preparation may retire and reload revision 0 unchanged. Preserve `afterActive` after candidate publication/before recovery mutation: retain candidate active/old recovery and reject `corruptStore`. New `beforeRecovery` likewise belongs before first recovery detach. Add a detached-name-gap case: missing active blocks, never initializes/imports. Specify whether a complete pair/nonterminal journal requires explicit reconciliation; never silently promote partial/candidate startup [R2–R3].
3. **Late descriptor writes (D:15,17,23,35–39).** Counterexample: moved bytes validate, an existing descriptor modifies the retained inode, then candidate/pair verification succeeds. Retention saves that inode, but does not prove rejection of every pre-ack stale edit or an immutable snapshot. Define the linearization/preservation claim explicitly; retain originals plus independent durable accepted/candidate bytes. Do not weaken the strict synchronized-race oracle. Reopen moved/published leaves no-follow and verify stable identities and bounded exact bytes; hashes alone do not identify a substituted source [S1, S8].
4. **Durability/cleanup (D:23,30,35,39).** Define standard-user Windows namespace durability; do not reuse swallowed `EPERM`. Flush retained file contents, not only parents. Linux needs directory fsync; Darwin needs `F_FULLFSYNC` treatment [S4–S6, S8]. Existing POSIX check/`unlinkat` still races leaf substitution: retain/retire uncertain candidates/locks rather than deleting a replacement. Stop new forward writes on authority revocation; preserve evidence/uncertainty [R4].

**Smallest implementation boundary:** extend the existing native capability, not product features. `Dir.child(leaf, mode): Dir`, `createExclusive(leaf): OwnedFile`, `readNoFollow(leaf, limit): ReadFile`, `moveNoReplace(sourceLeaf, targetDir, targetLeaf): Moved | NotApplied | Unknown`, `entries(cursor, limit): Page`, `syncNamespace()`, `close()`. Files expose identity/bounded read/sync/close; only owned new files expose write-all/journal append-frame. `FilePersistence.transact(plan): Verified | Conflict | Uncertain`; `inspectPending(): Clean | PreparedUntouched | NeedsRecovery | Sealed | Invalid`. Plan entries bind fixed roles/UUIDs, expected bytes/absence and candidates. Unknown native outcomes never become ordinary conflicts.

All native mutations must remain relative to pinned repository/parent handles. Use Linux `renameat2/RENAME_NOREPLACE`, Darwin `renameatx_np/RENAME_EXCL`, Windows source handle + target `RootDirectory`/`FileRenameInfo`/`ReplaceIfExists=FALSE` [S1–S3]. No check/plain-rename, link/unlink, raw-fs fallback, overwrite rollback, original deletion or pruning. Keep all existing write paths/legacy input safe; acknowledge only verified durable active/recovery and terminal journal, then receipts/events. No uncertain `currentRevision` fabrication [R1,R5].

**Required independent matrix (not run):**

| Boundary           | Required assertions                                                                                                                                                                                                                           |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native races       | External edits around capture/publication/restore; substituted sources/leaves/parents, symlinks/reparse points, descriptor/hardlink writes, revocation. Assert exact retained bytes/identities, no outside mutation; no lossy-success oracle. |
| Every phase        | Before/after-syscall and effective-then-error faults; partial write/flush/close, ENOSPC/EDQUOT, collisions, two processes; no false acknowledgement/loss.                                                                                     |
| Restart/durability | Preserve both old crash assertions above; add every detach/publish gap, torn journal, migration/archive/reconcile. Separate power-cut/VM ordering evidence; process kill is insufficient.                                                     |
| Runtime            | Packaged native backend: Windows/NTFS, macOS/APFS, Linux/ext4 × minimum/current-stable VS Code; shipped architectures, standard-user/sharing cases, unsupported fail-closed. Not fake seams alone.                                            |

**Alternatives:** Linux exchange/Darwin swap avoid the gap but publish before byte validation; exchange-back can displace newer external data. Same journal/retention/no-clobber recovery required [S1, S2]. Windows `ReplaceFileW`/backup is path-based, documents partial failures and lacks supported `REPLACEFILE_WRITE_THROUGH`: not this retained-directory/no-replace contract [S7].

## Exact references

### Repository locations

- **D:** `docs/superpowers/specs/2026-12-03-store-safe-write-design.md:1–55`, read in the new isolated worktree. Findings above review this exact document, not an earlier proposal. It preserves the original crash assertions in intent but leaves the operational state table and durability implementation open.
- **R1:** `src/store/persistence.ts:278–337, 500–552, 579–655`: archive/reconcile/active/recovery preflight followed by replacement; `:78–87, 470–497` contains in-memory pending state and Windows directory-sync exception.
- **R2:** Final reread: `tests/unit/comments/process-boundaries.test.ts:170–189` requires exact external active bytes, `revisionConflict` and unchanged recovery; `:218–241` preserves untouched pre-detach restart behavior, and `:243–264` preserves post-active/pre-recovery rejection. During review, a separate change added `:191–216`, requiring recovery-window external bytes, unchanged visible candidate and `store.commitUncertain`, plus `beforeRecovery` in `tests/fixtures/comments-store-process.ts:5–12,50–54`. The existing crash assertions were not weakened. The fixture still intercepts raw path-based calls: future native fixtures must preserve temporal meanings, not bypass barriers or count missing-method errors as behavioral evidence. No execution result is claimed for the added sixth case.
- **R3:** `src/store/ReviewStoreImpl.ts:171–248` initializes/migrates when active is absent; `src/store/persistence.ts:378–431, 500–552` owns lock/reconcile state. `docs/architecture/contracts.md:125–131` requires honest uncertain outcomes.
- **R4:** `src/store/nativeCleanup.ts:9–19, 62–76` exposes cleanup only; `native/store-cleanup/store_cleanup.cc:195–245, 284–379` opens a directory and implements cleanup, including POSIX check/unlink. `src/panel/storeAccess.ts:122–168, 262–383` retains path-based creation/rename and revocation/ownership rules.
- **R5:** `src/store/persistence.ts:339–374, 555–657`; `src/store/ReviewStoreImpl.ts:477–488, 501–544`; `src/panel/reviewController.ts:357–406`; `src/extension.ts:23–55`: affected lifecycle and production composition. `src/store/migrations.ts` is conversion-only. The legacy `src/services/CommentStore.ts:39–64` still contains overwrite logic but is not imported by the reviewed production composition; do not re-enable it as a bypass.
- **Authority:** `PROJECT.md:25–26, 46–57`; `AGENTS.md:24–36`; `docs/reports/T-026-owner-scope-decision-20261202.md:8–23`; `docs/plans/architecture.md:135–164`. These retain data-preservation and independent-evidence gates; older broader feature plans do not expand this task.

### Existing red evidence inspected, not rerun

**E:** `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/03-safe-write-process-suite-red-01/`. `result.json` records 2026-12-03, exit 1, Windows x64, Node 24.22.3/npm 11.20.0 and the lockfile hash below. `stdout.log:8–16` records one failure/four passes; `stderr.log:1736` locates the failure at that snapshot's `process-boundaries.test.ts:178:29`, the exact active-byte assertion. Later conflict/recovery assertions in that failing test were not reached, so their outcomes are not claimed. Before/after input manifests are byte-identical. That run pins test SHA-256 `6880cb66918023d17683fa3a2e19d9e760ab7896d55be3b1a89a5003d95e588d` and fixture `d002f0e9a0059d71fad38907e8c2a20689ac1465e08a679bb89e65fefb2e3af2`, preceding the sixth case; it does not verify the later hashes below. This is inspected existing evidence, not a new run or native-redesign acceptance.

| Evidence-relative path | SHA-256                                                            |
| ---------------------- | ------------------------------------------------------------------ |
| `inputs-before.json`   | `12f5a08f26f358c5ab3dd41069f681d30a0230479afac9519071bc0c187d3e20` |
| `inputs-after.json`    | `12f5a08f26f358c5ab3dd41069f681d30a0230479afac9519071bc0c187d3e20` |
| `result.json`          | `71bc93937dfc2b6f1386c3d96ef05d662c9b2f26cbe7afc493d595e914c44a6f` |
| `runtime-probe.log`    | `7528b8585c9b2628b0c98aca231d212db6aa00c3827b097f9df4d1059d9a470d` |
| `stderr.log`           | `4235ebfc198ca25f88aa4fe687839a5973d705976ac284ad5580cfcd11aa82c7` |
| `stdout.log`           | `a3bc6d8d899eff05af8fc4eef5432684b5d1eeb25acb9a39befa8597dece0157` |

### Primary API references, consulted 2026-12-03

- **S1:** Linux man-pages, [rename(2), DESCRIPTION/BUGS](https://man7.org/linux/man-pages/man2/rename.2.html): directory-relative names, no-replace/exchange, unaffected open descriptors, filesystem support and potentially effective failures.
- **S2:** Apple XNU, [rename(2) source](https://raw.githubusercontent.com/apple-oss-distributions/xnu/main/bsd/man/man2/rename.2): `renameatx_np`, `RENAME_EXCL`, `RENAME_SWAP`, symlink and unsupported-filesystem behavior.
- **S3:** Microsoft, [FILE_RENAME_INFO, Members](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_rename_info) and [SetFileInformationByHandle](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-setfileinformationbyhandle). The consulted structure documentation explicitly permits a directory handle for relative target names; FALSE rejects an existing destination.
- **S4:** Linux man-pages, [fsync(2), DESCRIPTION](https://man7.org/linux/man-pages/man2/fsync.2.html): a file flush alone does not ensure its directory entry is durable.
- **S5:** Apple XNU, [fsync(2) source](https://raw.githubusercontent.com/apple-oss-distributions/xnu/main/bsd/man/man2/fsync.2): device-cache reordering and `F_FULLFSYNC`.
- **S6:** Microsoft, [FlushFileBuffers, Remarks](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers): file flushing, write access and administrative requirement for volume-wide flushing. The conclusion that a standard-user directory-entry barrier remains to be established is this review's inference, not a claim that Windows durability is impossible.
- **S7:** Microsoft, [ReplaceFileW, flags/return values/remarks](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew): backup option, partial states, metadata merging and unsupported write-through flag.
- **S8:** Microsoft, [CreateFileW, sharing/caching/symbolic-link behavior](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew): sharing violations, reparse handling and write-through metadata discussion. Specify and validate how that discussion applies to the selected handle-relative rename/barrier sequence; do not assume equivalence.

### Reviewed-input SHA-256 manifest

Paths below are relative to `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-006-safe-write-20261203/`; hashes identify actual input bytes, not build artifacts. Production/authority files were initially read at the same HEAD in the core worktree and checked against the isolated worktree; the differing native-source checkout bytes and strengthened process test were reread there. Controller review was bounded to the R5 excerpt; stderr review used the failure excerpt and exact assertion reference. The spec and lockfile hashes are included separately from the existing test run's tracked-input manifest.

No implementation, tests, installs, builds, commits, pushes or delegation were performed by this review. The isolated worktree initially contained the tester's modified process test and untracked spec; later concurrent test/fixture edits were detected and reread, as distinguished in R2/E. Only this report was written; its earlier core-worktree copy was relocated, not left as a second deliverable. Existing plans/spec/tests were not edited by this review.

Final observed task HEAD advanced independently to `0ad878fbcd75817a774ca39d80168b1749d71b60` (`test(store): reject destructive final-window saves`). Its entire path delta from the production base is the two test/fixture files recorded below; production is unchanged. The spec remains the exact untracked input identified by its hash. This observation is not a commit or acceptance performed by the review.

| Path                                                           | SHA-256                                                            |
| -------------------------------------------------------------- | ------------------------------------------------------------------ |
| `PROJECT.md`                                                   | `59200f7c73ae43bc902cbdfe2764ea25bb692d1e0566b02a4d6bd5ae349f4d37` |
| `AGENTS.md`                                                    | `b88d109dfbcc45d21b27cd730c6fdfd6d47686f9b6f8ded810f2652d495ef52f` |
| `TASKS.md`                                                     | `1de073278d6b4e7aa7acc80a151663b4a6b98da1915e701e7bc213717a3949fd` |
| `STATUS.md`                                                    | `247ef41c9c87ca2ab9f44d0a534f841f36ca8f4bc8227a60d690db03645d21b1` |
| `docs/reports/T-026-owner-scope-decision-20261202.md`          | `13e0c8860461e60429f2d0522e1ec27a2641be8269a883a3f395b87942049a9a` |
| `docs/plans/architecture.md`                                   | `01930dc331b0c6e9c19169c4a518aecd30cc9d3f916902c95e2ea260ea542e62` |
| `docs/architecture/contracts.md`                               | `982dedf2aad1c6c01a36cf1fa94e6cf7546996394f05444d78f6aa93ffca2d87` |
| `docs/plans/comments.md`                                       | `0cf684f5418936909a008e0fe39231d23a4905dadcac659ba5fb1ffd37980fb1` |
| `docs/reports/T-006-store-access-race-20261202.md`             | `896671ac87ee2242084142590fc6a50fab3a3cf330307c99a8cd426877a87ea7` |
| `src/store/persistence.ts`                                     | `e87be3d7515950460382cf012e750620a469ee45c336099b79828580e43d0243` |
| `src/store/nativeCleanup.ts`                                   | `f739e55cf86f7c8af89bc8fb8915445d79d12adc969bb45ebaabf4627e15a320` |
| `native/store-cleanup/store_cleanup.cc`                        | `1cd20793b8229141573c92dbb9d9334995491df34fb6052452aba0b0b7d9ab9a` |
| `src/panel/storeAccess.ts`                                     | `46aa9fdfaddd33d4b74833a76595ba19ca1821ef01d8568b48f019ef27749c6a` |
| `tests/unit/comments/process-boundaries.test.ts`               | `372b66f854ece0e81027d4d91f6671a6ce1d9b7459888ca6a695c0279812fd84` |
| `tests/fixtures/comments-store-process.ts`                     | `dfe3ec6177b01ea347f35e21f82fa75986c1b3a89d35c45700fd1a933add8666` |
| `src/store/ReviewStoreImpl.ts`                                 | `db6d42e3904ba49b9bb22ae620d7786dcd0d129761ae387ec422912acab30ba1` |
| `src/store/migrations.ts`                                      | `dfdef1eadf3c292d559013b675b841b3795307830f35f39e429f30cb7849c760` |
| `tests/unit/comments/persistence.test.ts`                      | `b84385e9a20695fc2e03d77f52dcc994e4a5d9ab0b062cb5f3ed57ef74584d66` |
| `tests/unit/comments/transactions.test.ts`                     | `df49f567c636b037f34409b213ea16749df33b2f1a5a321cdbfbb60b5fdb1abe` |
| `src/panel/reviewController.ts`                                | `ddc0f5e896414e49b79634660c33841b713aceb1fc5efb7ba9ec275e90e54124` |
| `src/services/CommentStore.ts`                                 | `f35e1307b8f44b7e44f831f23af9086e03d20b09b7fcf05d8e2a4655aad9c995` |
| `tests/unit/integration/storeAccess.parentRace.test.ts`        | `120f2feeca9b43ccdc7851ed1fcda228c696c2c11f77926b23e18447169383f6` |
| `tests/fixtures/integration/storeAccess.ts`                    | `08e36eaa28420f6158ddc6ac2fdbf917eee4e1661f6e047a592ded0ca86dff83` |
| `src/extension.ts`                                             | `bfe13dca69db2a9fc06e07fae56b536511b3561cbc294ca03ea1b0e45d539f18` |
| `docs/superpowers/specs/2026-12-03-store-safe-write-design.md` | `04a5370bd173e4af6e9be770aef3bb16128744afc51c43ae005d1e97fb24de2d` |
| `package-lock.json`                                            | `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993` |

Initial core-worktree inputs with different byte hashes: `native/store-cleanup/store_cleanup.cc` — `0d0e96a752dd28cbd391a55872e6a6fe970731d5b21192c64fb9d72ab65e3e96`; original observational `tests/unit/comments/process-boundaries.test.ts` — `cf9e0184fa0622e7a91cb9b1746efcfceb09e7bc0158366a091d228b11edd00f`.

Core-worktree existing untracked plan preservation checksum (content not reviewed): `docs/superpowers/plans/2026-12-03-store-cleanup-handle-relative.md` — SHA-256 `f443c16018478fb113db02ace0360cad2a9eada12220de69e62ad8ddf2719f29`.
