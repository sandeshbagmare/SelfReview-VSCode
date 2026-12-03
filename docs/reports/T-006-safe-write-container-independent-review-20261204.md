# T-006 observed-container independent composite-protocol review

Date: 2026-12-04. **PASS-for-design-only for the proposed `observed-container-v1` replacement contract. Implementation/composite enablement remains BLOCK; release remains No-go.**

## What this change does

The proposal uses identity-pinned, host-authorized ordinary directories as containers, but grants content-write capability only through successful atomic exclusive creation of new regular files. It retains the journaled no-replace transaction and adds parent-side discovery bindings, a fixed repository-root anchor, an eight-byte ordinal registry, and the synchronized retained-original guard.

**No new composite-design must-fix was established in the reviewed bytes.** Created-directory provenance is not necessary for the stated Store-caused non-erasure invariant. This finding does not approve the C++ implementation, close its unchecked identity-getter BLOCK, enable FilePersistence, accept behavior or durability, advance a board, verify a product feature, or authorize release. The original `T-006-safe-write-design-review-20261203.md` is preserved unchanged with its BLOCK verdict; this report assesses a separately proposed replacement, not a retrospective edit of that review.

## Scope, authority and exact inputs

Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-006-safe-write-20261203`. Observed HEAD: `5d6058e4c558e1fa107de0f8533b62fc22426198` (`feat(store): add retained native primitives for validation`). The production reference remains `80f573d63c4ec4a91398298b88569380ae59e564`; `0ad878fbcd75817a774ca39d80168b1749d71b60` identifies the original six-case test change, not the later descriptor test or current whole checkout. The current process test is a working-file input and is bound separately below.

References used throughout:

- **P:** `docs/superpowers/specs/2026-12-04-store-safe-write-protocol.md`, all 230 lines.
- **C:** `docs/superpowers/specs/2026-12-04-store-safe-write-container-alternative.md`, all 151 lines. C explicitly replaces P's owned-directory prerequisite, flat-parent ceiling and broad descriptor allowance; the remaining transaction requirements are retained.
- **DR / CR:** `docs/reports/T-006-safe-write-design-resolution-20261204.md` and `docs/reports/T-006-safe-write-container-resolution-20261204.md`, read in full. These are proposals, not independent evidence.
- **B:** the unchanged original BLOCK report, all 104 lines, and the historical December 3 design, all 55 lines.
- **N / NR:** the native author handoff, all 105 lines, and independent native source review, all 161 lines. Their claimed native limits are dependencies, not runtime results of this review.
- **T / F:** current `tests/unit/comments/process-boundaries.test.ts`, all 394 final lines, and `tests/fixtures/comments-store-process.ts`, all 102 final lines. The complete shared `comments-store.ts` fixture was also read.

Read AGENTS, PROJECT, TASKS, STATUS, the focused owner scope decision, architecture/storage and uncertainty contracts, the comments plan, prior parent-race report, and the safe-write RED and Windows feasibility reports. The focused owner decision governs over the older comments plan's broader feature/visual-baseline requests. Read all 327 lines of `nativeSafeWrites.ts`, all of `persistence.ts` and `storeAccess.ts`, `ReviewStoreImpl.ts:130–279`, and `reviewController.ts:345–424`. Native inspection was deliberately bounded to `store_cleanup.cc:673–838,954–1115` to check the capability/lineage, getter, move, enumeration and barrier boundaries; it was **not** a repeat C++ correctness review.

Assumed workload/model: the existing local schema-2 comment Store, cooperating Store processes plus noncooperating same-user file, source, parent, hardlink and descriptor interference. Cooperative locking and 0700 are not exclusion against that interference. The protocol does not authenticate a journal author or defeat another process deliberately deleting evidence or fabricating a self-consistent Store. This is the stated preservation boundary, not permission to overlook observed corruption, substitution or drift.

## 1. Non-erasure: directory origin is not the needed capability

**Design assessment: sufficient, conditional on the actual primitive contracts.** C:7–33 separates observed containers, newly minted owned files, and validated read-only evidence correctly.

The preservation argument is an induction over admitted mutations:

1. Directory creation replaces no entry and grants no ownership of existing contents. Capturing ordinary substitute B after mkdir therefore does not turn B's old files into writable or disposable Store objects.
2. Only successful `createExclusive` mints a content-write handle. Subsequent pathname rebinding cannot redirect that handle to an existing file. A collision, creation error, postcheck failure or partial frame is not permission to reopen/truncate a winner or continue through its bytes.
3. A no-replace move retains the actual source object under the vacant destination name without replacing a destination object. A substituted POSIX source can move, but the postcheck cannot turn the pre-opened identity into proof of what moved. The actual moved entry is retained and inspected; mismatches stop acceptance.
4. Restoration and retirement have the same property. There is no later unlink, directory removal, overwrite rollback, hardlink/copy-and-delete imitation, or automatic pruning that would invalidate the induction.

Thus the container's creation history is not required for **non-erasure**. It would be wrong to reimpose `OwnedTransactionDirectory` merely because mkdir/open is non-atomic. Conversely, exclusive files alone do not prove restart discovery, correct acknowledgement, or current host authority: the following composite requirements remain essential.

The actual TS surface has the needed distinction (`nativeSafeWrites.ts:16–57,197–229,238–303`): the read wrapper has no content-write methods, new owned files do, and there is no deletion or overwrite operation. There is no native seal, pagination, reopened-owned-file append requirement, or automatic transaction outcome in that interface. P:62–89 and C:120–133 respect those limits. This does not establish that the native implementation safely exposes them; NR's receiver finding remains independently blocking.

## 2. Bootstrap, discovery and monotonic history

**Design assessment: the parent-anchored addition supplies the missing discovery structure; it is not an ownership certificate.** C:35–66 explicitly rejects a child-only journal and does not rely on a UUID, empty scan or self-asserted manifest.

| Reproducible state schedule, assessed logically rather than executed | Required result under the composite |
| --- | --- |
| First bootstrap, no accepted Store: capture D (`.selfreview`) and I (`transactions-observed-v1`), then stop before the root anchor is durable. | No staged payload or data publication is permitted. A partial/torn anchor or unresolved reserved bootstrap evidence on reopen blocks; empty-looking leftovers are not proof of a virgin Store. |
| Existing valid active/recovery pair, or genuine legacy-only baseline, before the first anchor. | Validate the exact baseline and reserved claims. Invalid/future data, unmatched recovery, abandoned lock, or active absence accompanied by recovery/session/protocol evidence blocks. Legacy remains guarded and untouched. Directory origin adds nothing to this validation. |
| Substitute a nonempty ordinary D/I/route child after mkdir but before capture. | The captured identity is an observation of B. Register that observation externally to B before staging below it; only exclusive new files may be written. Existing names remain unowned, and required-name collisions refuse. An EEXIST error does not itself yield a captured capability. |
| Capture a route child, then crash before its parent binding, midway through that binding, or after the eighth binding but before PREPARE. | Missing edge with existing child, torn/unknown binding, and registered leaf without PREPARE are unresolved registration, not reusable slots. Preserve and block; do not initialize, overwrite the record, or skip to another ordinal. |
| Detach active into registered transaction J; move J aside and put an empty directory at its old name; crash. | Its unchanged parent binding still requires J's recorded identity. Reopen fails that identity/missing-child check rather than treating the replacement as an empty transaction. The same argument recurses through all routing parents. |
| Detach active, then replace all of D, including I, with an empty ordinary directory. | The fixed anchor in retained authority root R still binds the former D/I identities. Reopen rejects the replacement before any absent-active decision. A binding stored only in D would fail this schedule. |
| Inject an unknown reserved frame/edge/profile, corrupt a checksum, create an ordinal gap/fork, overflow enumeration, or interrupt the history scan. | Preserve the evidence and return invalid/pending/not-fully-inspected, never Clean. Unreserved foreign notes grant no authority and are not garbage; undecodable/unsafe names and reserved collisions cannot be normalized away. |

The fixed leaf is exactly `.selfreview-safe-write-v1.anchor` in the **host-selected** retained repository/worktree root. It binds R, D, I, the baseline and the profile; it is immutable evidence, not a command-supplied path. Its exclusive-create loser must stop that attempt. A later reopen may validate an existing anchor read-only, not claim that the loser created it. No stage or data-target effect precedes the durable anchor, complete durable route registration and PREPARE. These requirements cover the pre-PREPARE bootstrap states rather than silently treating all failures as a disposable empty directory.

History validation must apply P:118 and C:64–66,84 together: start at the anchored baseline, walk validated ordinals in byte order, maintain the single committed data tip, and accept a committed successor only against its already-established predecessor. Future/broken references, duplicate successors and unexplained gaps cannot be resolved by choosing the greatest revision/UUID/time. Aborts/conflicts/control terminals consume ordinals but do not advance the data tip. Only the current tip's active/recovery pair must equal live state; every older candidate is not a current-state requirement. Older archive validation remains required when accessed.

This is a monotonic, non-recycled registry, not a mutable index whose removal permits retry. Records are not creator-authenticated: a coordinated valid forgery of the anchor/bindings/history is not prevented. Ordinary child/path replacement without such forgery is detected by the outside identity binding. Replacing the entire supplied authority root and all its evidence requires host information outside R to detect and is not solved here; no stronger guarantee is claimed.

## 3. Bounded complete scans, not a hidden save ceiling

**Design assessment: the eight-byte registry removes the flat-parent defect without inventing pagination or retaining all history in memory.** Each internal node has at most 256 `d-ab` children and 256 `e-ab.frame` bindings: 512 protocol entries. Eight ordinal bytes provide 2^64 slots, including no-data controls, subject to disk, revision and resource limits. Ordinals must stay bigint/canonical lossless hex; exhaustion refuses before data mutation. The route depth remains below the native 64-level cap.

The frozen `entries(limit)` returns a complete bounded list or fails; it is neither a page nor an atomic namespace snapshot. Use complete scans within the native 4096-physical-entry ceiling, enforce the 96 declared-artifact leaf bound and 64-frame/64-KiB frame bounds, and reject incomplete/unstable observations. Foreign entries still count toward physical enumeration/resource limits. No scan result licenses an overwrite: exclusive creates and no-replace destinations remain necessary after every scan.

A depth-first ordinal walk needs only fixed-depth traversal state, bounded node listings, one frame/transaction validation context, and predecessor/current-tip summaries. Do not accumulate a transaction map, all documents, all ordinals, or a list of all pending paths. A fixed number of bounded listings is still bounded memory; a claim of literally one live listing can instead use bounded cursors/relisting, not a new native paging API. A cancelled/failed traversal is not complete. This is O(retained history) startup work, not constant-time startup or a promise that 2^64 saves are operationally practical.

The rejected calculation `4096 / 96 ≈ 42` applies to an unindexed flat artifact parent, not this nested registry. Nor is 4096 a total-save limit. No implicit pruning, slot recycling, stale-lock stealing, or newly exposed maintenance command is part of the accepted design argument.

## 4. Transaction, crash and contender schedules

P:32–56,95–166 and C:68–84,100–116 must be implemented as one protocol. PREPARE precedes snapshots/stages; STAGED precedes destructive intents; an intent precedes each move; verified actual observations and barriers precede its outcome; a verified terminal precedes in-memory acceptance, receipts and events. An effective syscall followed by error, flush/close failure or missing outcome remains uncertain. Native per-call flags are not whole-transaction rollback.

| Exact schedule / boundary | Required decision; no relaxed oracle |
| --- | --- |
| Pause `beforeActive`, after staging but before the first active mutation **and its first detach/publish intent**. Kill; leave abandoned lock. | Reopen first reports locked conflict and preserves the token. After the fixture operator removes that known-dead lock, only the full PreparedUntouched proof permits an untouched terminal and revision-0 reopen with exact old pair. This preserves T:283–306. |
| While at `beforeActive`, complete one external active edit, then resume; no second writer. | Capture the actual external object, detect mismatch, restore that same regular object no-replace, return `revisionConflict`, keep recovery exact, emit no accepted operation. Do not copy the earlier snapshot over it. This preserves T:184–203. |
| Persist DETACH_INTENT, then kill immediately before the move, or immediately after it before outcome. | The same record covers both states. Exact old target plus absent preimage permits only explicit proven-no-effect resolution, not PreparedUntouched. Missing target plus retained actual preimage is a recovery gap; ambiguity/both absent/substitution blocks. No fresh initialization or legacy import. |
| Publish active candidate; pause `afterActive` before recovery intent/mutation, then kill. | Candidate active/old recovery remain exact; reopening returns `corruptStore` with unavailable snapshot. Do not relabel this checkpoint as a missing-active gap or promote the candidate. This preserves T:308–329. |
| Pause `beforeRecovery`; externally edit recovery; resume. | Detach/postcheck detects the actual recovery edit. Restore its actual object only no-replace; leave active candidate unchanged; return nonretryable `ioFailure` / `store.commitUncertain`, not success or ordinary pre-publication conflict. This preserves T:205–230. |
| Substitute a source/leaf between pre-open and move, or create a target during publication/restoration. | Inspect actual names and identities. Retain a mismatching moved source; never use the error's pre-open `sourceIdentity` as actual-source proof. A new destination wins. Unsafe moved entries that the regular-file API cannot reopen/restore stay retained and uncertain; no weaker rename/unlink escape hatch. |
| Complete the candidate active/recovery pair, then kill before a valid terminal. | Normal load still requires recovery. Only an explicit trusted-host, journal-backed reconcile may revalidate the whole transaction and seal a result. No new revision/receipts or automatic partial reconciliation. |
| A verifies final pair, records RETIRE_INTENT, moves its own lock to a retained name; B acquires a new lock before A's terminal. | A becomes finalize-only and cannot mutate data again. B must rescan, see A pending, and perform no data effects; only a separately prepared no-data transaction may retire B's own lock. B must never touch A's retained lock or accept candidate visibility as A's terminal. A may finish scoped evidence and terminal only under still-live host authority. |
| Substitute a foreign lock immediately before A's retirement move. | Retain the actual moved entry, postcheck mismatch, restore it only no-replace if possible, and report uncertainty. Never call that successful ownership/release; never delete the new contender's token. |
| Revoke host trust/writability/root registration, or detect lineage/ownership loss, after durable intent but before the next primitive. | Admit no restoration, retirement, new frame or terminal finalization. An already-admitted call may settle; retain its observations/evidence, close capabilities, and return uncertainty. Intentional verified lock retirement is not a host-revocation exemption. |

PreparedUntouched additionally requires the complete valid registry/prefix, no destructive or retirement intent including a torn intent, exact identities/raw bytes/absence of every old guard, and no declared preimage/publication result. Its exclusive next-frame decision must lose safely to an old actor's already-created intent; no contradictory terminal can share that name. Staged-but-unused independent files remain retained. Control plans carry no data targets, revision or receipts, do not advance data ancestry, and cannot authorize a pending data operation; their successful terminal is CONTROL_CLOSED.

The strictly defined pre-intent, post-active and pre-recovery meanings are compatible with additional **separately named** missing-active, syscall/outcome and complete-pair/nonterminal crash cases. They are not replacements for the old assertions. Authority revocation and evidence-finalization failures must keep private uncertainty and safe scalar details; no fabricated `currentRevision`, receipt, successful event or implicit resubmission is authorized (`contracts.md:125–131`).

## 5. Current descriptor test: the required refusal is now explicit

C:102–116 corrects P:14's overbroad allowance. At the real `beforeRecovery` pause, the published active candidate is already visible, the old recovery is exact, and the writer's old active descriptor addresses the retained original. After the writer finishes truncate/write/sync and resume arrives, the **first resumed guard** must reread every current-transaction retained original by named identity and exact bounded raw bytes, including active's preimage, before any recovery intent or mutation. Drift/failure leaves the external bytes named and reachable, candidate active unchanged and recovery unmodified, with nonretryable commit uncertainty and no accepted receipt/event. A second such guard is required before terminal/acknowledgement. Baseline/candidate snapshots do not stand in for the edited original.

A genuine access/sharing/type/capability refusal before either data file mutates is the alternative tested safe branch: exact old pair remains, and subsequent descriptor writes still reach named active. Missing methods, a bypassed barrier, a loader failure offered as retention evidence, or timeout is not native behavioral closure. There is still no universal CAS against writes starting after the last actual guard. That limitation cannot excuse missing this completed synchronized pre-acknowledgement write.

The current correction at T:249–250,267 stores **one** `resultPromise`, races it against the barrier and awaits the same promise after resume. Inspection of the message dispatcher at T:154–156 confirms why a second `worker.next("result")` could otherwise wait forever after the losing first waiter consumed the only result. The prior `8755e4...` input was initially read, then the complete corrected test was reread and rehashed as `1bc8e3f2...` below. A read-only diff against HEAD confirmed the original six test bodies/oracles remain; the descriptor addition and stage-union formatting do not change their assertions or timeouts. No forthcoming corrected-test run is claimed here.

F:35–51 still intercepts raw path-based opens/renames. Native routing would bypass it. A separately reviewed test-only forwarding adapter and explicit guarded `filesystem.safeWrites` must pause the actual provider outside the recovery stage so the guard executes **after** resume. It must forward real calls, identities, handles, authority checks and failures, and prove the intended checkpoint was reached/resumed. No fs.rename emulation, synthetic success, optional raw-fs fallback or test-assertion change is authorized. The retention helper's 64-entry bound belongs to this isolated fixture, not the production registry or a supported-history limit. Final manifest verification caught a concurrent stage-union formatting-only change in F; the complete final fixture was reread, its diff inspected, and its hash updated below without changing the checkpoint assessment.

## 6. Root authority and durability are material integration obligations

**The root anchor is a narrow guarded-role change, not permission to bypass the current facade.** `storeAccess.ts:75–86` rejects the root anchor because it is outside `.selfreview`; `reviewController.ts:387–399` currently injects that guarded facade; `persistence.ts:70–92` still accepts the old optional filesystem/default raw fs. Merely passing `openNativeSafeDirectory` or an unguarded native root next to guarded reads would evade the existing authority boundary and is rejected.

The proposed design is acceptable only with the explicitly declared fixed root leaf and declared Store/registry roles in the same host-bound guard, using the same repository identity, registration generation and revocable authority for reads and native stages. No arbitrary root leaf, JSON-supplied path, exported raw descriptor or native mutation escape hatch follows from this review. The guard/API/constructor integration needs its own reviewed change before routing any existing active, recovery, archive, activation, initialization, migration or reconciliation path. If the fixed role or required rights cannot be granted, fail closed rather than silently reduce replacement detection. Existing public commands/JSON/result envelopes remain unchanged; if the current trusted-host recovery action cannot safely express explicit reconciliation, remain blocked rather than add a hidden command or automatic repair.

P:54,95 and C:72 require file contents, every changed source/destination namespace and the journal boundary to be flushed in the prescribed order. On Darwin, the final file sync including F_FULLFSYNC follows the namespace fsyncs at **each** claimed durable phase, including registration, intents and terminal publication; a full sync performed only before a later namespace barrier is insufficient. Errors/unsupported barriers never become successful durability. Revocation stops newly admitted finalization too. These are ordering requirements to prove against actual calls, not proof supplied by the native source or C# probe.

The Windows result-07 account is limited to feasibility on one standard-user NTFS environment; raw probe evidence was not independently rerun or re-audited here. It does not certify the ordered addon transaction, APFS/ext4, hardware persistence or packaged editor hosts. Required process-kill/race, partial-write, effective-then-error, close/flush, source/parent substitution, revocation and typed-uncertainty evidence remains mandatory. Durable persistence still requires a defensible platform/barrier argument and independent evidence. **An additional hardware-power-cut/VM execution matrix is not made an owner-approved release gate by this report.** Its classification/claim boundary remains for coordinator/owner decision; no genuine durability defect is waived and no hardware-power-loss acceptance is asserted.

## 7. Operability costs that must not be disguised by the capacity proof

1. **Disk amplification is substantial.** For a normal two-target save with an existing active/recovery pair, two old snapshots, two independent candidate snapshots and two publish copies add six document-sized payloads before journal/metadata overhead. With 16-MiB files that is 96 MiB of new payload per save; 1,000 such saves add 93.75 GiB before overhead. At 1 MiB per file the same calculation is about 5.86 GiB. P's more general twelve-file upper bound is 192 MiB new payload per transaction. These are design arithmetic, not measured workloads. Actual retained preimages also remain objects in history; no hardlink deduplication, prune or claim of unlimited saves reduces the cost.
2. **Startup and each complete reinspection grow with history.** A bounded-memory radix traversal still reads retained bindings/journal records and performs synchronous native I/O. N:25 and `nativeSafeWrites.ts:305–308` explicitly make no worker/responsiveness promise. The current review-flow performance requirement needs representative accumulated-history measurements, startup/inspection interruption checks and a concrete safe budget before product acceptance. The 2^64 address space is not that budget; neither an unbounded array nor silently inspecting a prefix is an acceptable optimization. Repeated contender controls also consume history.
3. **Fail-closed leftovers can require intervention despite no data mutation.** A torn root anchor, interrupted edge registration, full disk before an outcome/terminal, or unsealable control can block further writes with retained locks/evidence. No safe retry may erase those artifacts. The integration needs actionable existing-error/recovery guidance and independently proven refusal/retention at ENOSPC/EDQUOT, not a new implicit repair or cleanup command.
4. **Root/namespace rights and physical-directory limits are real support limits.** A repository allowing `.selfreview` writes but not the fixed root anchor cannot use this profile. Windows read-capability handles also request rights needed for flushing under the frozen contract. Foreign-file flooding, unsupported filesystems, unsafe entries and scan overflow can deny progress without granting cleanup rights. Explain and test those refusals rather than label them successful saves.

These are unresolved integration/operability evidence obligations already called out by the packet, not newly discovered counterexamples to non-erasure or permission to add a retention-management feature. No performance, capacity-in-practice, supported-environment or recovery-usability PASS is supplied.

## 8. Disposition and remaining blocks

- **Replacement protocol: PASS-for-design-only**, read as the composite of C's explicit profile replacements and all retained P requirements. Ordinary observed-container use is acceptable for this preservation proof; the recursively outside discovery bindings and fixed root anchor are indispensable for the stated restart requirement.
- **Native source: remains BLOCK.** NR:26–52's unchecked identity-getter receiver is not fixed by a checkpoint commit, file capabilities or this protocol. Its fix, changed-byte freeze and independent re-review remain required. NR:69–76's inherited multi-environment restriction is not solved here. The separate receiver-test work is not owned, run or accepted by this review.
- **Production routing/behavior/durability: remains BLOCK/unaccepted.** No reviewed guard-role integration, constructor/fixture migration, actual native race/fault/crash/descriptor proof or supported packaged matrix is supplied. Existing cleanup must not become a back door for deleting originals, locks or uncertain artifacts.
- **Product/release: no acceptance.** All retained safety/typed-uncertainty assertions, coverage/security/UI/compatibility/package evidence and manager Go remain. No board transition or new product command is authorized.

## Working-byte SHA-256 manifest

Paths are relative to this worktree. These are actual file bytes, not normalized Git blobs, binaries, execution receipts or proof of behavior. Full-file hashes identify even excerpt-reviewed source; the read scope above states what was actually inspected. Re-freeze/re-review changed relevant bytes. The older process-test hash is explicitly superseded, not assigned to the corrected file.

| Input path | SHA-256 |
| --- | --- |
| `docs/superpowers/specs/2026-12-04-store-safe-write-protocol.md` | `065452fb904b11b82670d4f8ff6ca95e33080f0de36d3b5ee5b1829eb0948f32` |
| `docs/superpowers/specs/2026-12-04-store-safe-write-container-alternative.md` | `656defb50a27e0280054ef3d1fea8632ce1356558bccbc0b8f3d5017e1e96854` |
| `docs/reports/T-006-safe-write-design-resolution-20261204.md` | `fe0b6acb0aab2ae372392f36930fa49ca36adef3c82fe03ed29e8faeb0fd7d7d` |
| `docs/reports/T-006-safe-write-container-resolution-20261204.md` | `16aec853fcd1c8ba0ea270ca084dc4ff0dd11055e1ed0e509c1be4e3bd0b8865` |
| `docs/reports/T-006-safe-write-design-review-20261203.md` | `e5a858744f0a26c3a97b3b05321005d24904dafa7a1c3543845b71d2804bb5bf` |
| `docs/superpowers/specs/2026-12-03-store-safe-write-design.md` | `04a5370bd173e4af6e9be770aef3bb16128744afc51c43ae005d1e97fb24de2d` |
| `docs/reports/T-006-native-safe-write-author-20261204.md` | `7454b224ecabbb9831426c7a55c553edb4b3310b685eb0c88fa38325fb4bf2f4` |
| `docs/reports/T-006-native-safe-write-independent-review-20261204.md` | `33439860d31e5abbd5a80d8b3fd829f6b5685c6c6fecf125b00b4fedd66e6934` |
| `src/store/nativeSafeWrites.ts` | `8984b5ec5e780ec27b83b4c477b74901af7cb5f0f056ba3e5228a7dafcfd53e1` |
| `native/store-cleanup/store_cleanup.cc` (bounded excerpts; dependency snapshot, not new C++ acceptance) | `061b8f5ef6ce9ec8c7d977fd26a0fe5e9b604e5021f8d5ba268156dd3bfe8430` |
| `src/store/persistence.ts` | `e87be3d7515950460382cf012e750620a469ee45c336099b79828580e43d0243` |
| `src/panel/storeAccess.ts` | `46aa9fdfaddd33d4b74833a76595ba19ca1821ef01d8568b48f019ef27749c6a` |
| `src/store/ReviewStoreImpl.ts` (excerpt) | `db6d42e3904ba49b9bb22ae620d7786dcd0d129761ae387ec422912acab30ba1` |
| `src/panel/reviewController.ts` (excerpt) | `ddc0f5e896414e49b79634660c33841b713aceb1fc5efb7ba9ec275e90e54124` |
| `tests/unit/comments/process-boundaries.test.ts` (corrected single-result-waiter version) | `1bc8e3f2e46c8963693122aad8649d56ec86ba24e805b80323d35c6d7884902a` |
| `tests/fixtures/comments-store-process.ts` | `d70d3be540e363930df3b0d0bb4d1fcdf79fad7828a1cb5bfdbe515636dafba6` |
| `tests/fixtures/comments-store.ts` | `4537f99287424f3ad4755cb52aba5a88906db5db9f1fda806de0e6df1d23602a` |
| `docs/reports/T-006-safe-write-red-20261204.md` (historical results only; its listed old test hash is not the corrected input) | `fc926e1d97ca8577a7ec08cf44ec1f80a5768ffee254187c65b17972ff7b0307` |
| `docs/reports/T-006-windows-safe-write-feasibility-20261204.md` | `e64425f259c0193b2b2a8167375533d20ba1edc725cf966eb624fb61bc098c3f` |
| `docs/reports/T-006-store-access-race-20261202.md` | `896671ac87ee2242084142590fc6a50fab3a3cf330307c99a8cd426877a87ea7` |
| `AGENTS.md` | `b88d109dfbcc45d21b27cd730c6fdfd6d47686f9b6f8ded810f2652d495ef52f` |
| `PROJECT.md` | `59200f7c73ae43bc902cbdfe2764ea25bb692d1e0566b02a4d6bd5ae349f4d37` |
| `TASKS.md` | `1de073278d6b4e7aa7acc80a151663b4a6b98da1915e701e7bc213717a3949fd` |
| `STATUS.md` | `c47d5efbf0609c499cde6a85d65ef43e1861e851706e4e10c05eddcb0dc21264` |
| `docs/reports/T-026-owner-scope-decision-20261202.md` | `13e0c8860461e60429f2d0522e1ec27a2641be8269a883a3f395b87942049a9a` |
| `docs/plans/architecture.md` | `01930dc331b0c6e9c19169c4a518aecd30cc9d3f916902c95e2ea260ea542e62` |
| `docs/architecture/contracts.md` | `982dedf2aad1c6c01a36cf1fa94e6cf7546996394f05444d78f6aa93ffca2d87` |
| `docs/plans/comments.md` | `0cf684f5418936909a008e0fe39231d23a4905dadcac659ba5fb1ffd37980fb1` |

## Work performed / not checked

Performed local source/document reads, static composite state-schedule analysis, read-only Git HEAD/status/test-diff inspection, SHA-256 hashing, and creation/read-back of this report only. No source, tests, boards, specifications, earlier reports or runtime artifacts were edited. No builds, tests, installs, CI actions, native-binary loading, Git writes or delegation were performed. The report's own final hash is supplied separately to avoid a self-referential checksum.

Not checked: executable implementation, actual filesystem/process-crash/durability results, raw external probe/runner receipts, performance/resource measurements, native receiver-test results, platform/editor compatibility, product behavior or release readiness. Logical schedule coverage above is not execution evidence.

**Verdict: PASS-for-design-only. Do not ship or enable from this report.**
