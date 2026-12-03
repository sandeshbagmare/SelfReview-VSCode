# Store safe-write protocol: architecture resolution

Date: 2026-12-04. Status: **design proposal for independent review; not approval or behavioral acceptance**.

Production reference: `80f573d63c4ec4a91398298b88569380ae59e564`; test-only reference: `0ad878fbcd75817a774ca39d80168b1749d71b60`. These are reference inputs, not a claim about the worktree's current HEAD.

This packet specifies proposed protocol resolutions to findings 1–3 of `docs/reports/T-006-safe-write-design-review-20261203.md`, and the cleanup portion of finding 4. That **BLOCK remains untouched and in force**. In particular, section 2's newly identified directory-provenance prerequisite is **not supplied by the frozen POSIX native API**, so this is not an executable-bootstrap or composite-closure claim. The December 3 design remains historical input; where this document differs, this is the proposed replacement protocol, not an assertion that either document is approved. Scope remains the existing Store, schema-2 documents, queue, cooperative lock, receipts, revocable authority and non-destructive legacy migration. No new public command, recovery UI, merge facility, database or retention-management feature is authorized.

## 1. Exact safety and linearization claims

1. Store never replaces an existing directory entry, truncates an existing data file, unlinks an original, or repairs a conflict by overwriting a later path. Actual displaced entries remain reachable under retained names, or are moved back to their original name without replacing anything. Retention is append-only; capacity exhaustion stops writes.
2. A cooperating Store operation's acceptance point is a valid, flushed terminal `COMMITTED` record after the final active/recovery pair and all planned archive writes have been verified and the required barriers have succeeded. In-memory acceptance, receipts and events follow that point, never candidate visibility alone. This is not a simultaneous two-file CAS against arbitrary editors.
3. For an existing target, successful detachment is the namespace handoff: the original inode/file object becomes the retained branch. Its post-move bytes must validate against the expected raw bytes before publication. An observed mismatch conflicts. An external path created in the gap wins the no-replace publication race.
4. **There is no universal detection or rejection of writes through pre-existing descriptors or hard links after detachment.** Those handles still address the retained original, not the new canonical file. Such writes are not promised to invalidate every later Store acknowledgement. Store preserves that actual object and never rewrites or deletes it. Independent old and candidate snapshots preserve the transaction's exact reference bytes. This is the explicit meaning of preservation, not immutable-inode or universal stale-writer detection. It does not weaken expected-revision checks between cooperating Stores.
5. “Immutable snapshot” means an independent regular file which Store seals and never opens for writing again, not a hard link to a mutable original or published candidate. It is not a privilege boundary against a same-user process deliberately rewriting/deleting evidence. Evidence changes observed during validation fail closed.
6. The synchronized final-window oracle is unchanged: a completed external edit before the first detach must produce `revisionConflict`, exact external bytes at active, unchanged recovery, and no accepted operation/event when there is no second writer. Restore the **actual moved object**, not a reserialized or earlier copied version. If another target appears before restoration, keep both versions and do not overwrite it. A recovery conflict after active publication instead retains the visible active candidate and reports `ioFailure` / `store.commitUncertain`.

## 2. Layout, bootstrap and independent snapshots

Keep `.selfreview/review.json`, `recovery/<uuid>.json`, `sessions/<uuid>.json`, `comments.json` and `review.lock`. Proposed private evidence lives in `.selfreview/transactions/<transaction-uuid>/`, on the same filesystem as every target. The protocol requires a proven transaction-directory capability, not merely a successful mkdir call. All descents and mutations use validated retained directory capabilities, not reconstructed absolute paths.

### Hard bootstrap restriction: observed is not created provenance

The frozen native handoff, `docs/reports/T-006-native-safe-write-author-20261204.md:68–72`, expressly says POSIX `createChild` does `mkdirat` then `openat`: an ordinary directory can be substituted before capture. Its identity proves **what was opened**, not what mkdir created. Treat its result as `ObservedDirectory`, never as `OwnedTransactionDirectory`, adoption permission, or deletion/cleanup authority. No adapter may relabel it through a cast, matching pathname, mode 0700, unpredictable UUID, an empty scan, repeated stats or a marker written after that unproven open.

Therefore v1 may stage/journal only in an `OwnedTransactionDirectory` whose created-container provenance is established by a separately reviewed platform/bootstrap mechanism and is bound to its retained identity and lineage. The frozen cross-platform `createChild` contract cannot mint that capability on POSIX. **Default POSIX new-transaction bootstrap must fail closed before writing PREPARE, snapshots or candidate files into an unproven child.** It must not inspect attacker-substituted ordinary files and then silently adopt their directory as a journal. Unknown/pre-existing contents remain untouched; unexpected child/entry observations block. Existing transaction directories may be reopened only against previously established provenance/identity evidence, never inferred from their self-asserted JSON.

This is an unresolved composite bootstrap blocker, not an instruction to extend or “fix” the frozen native API. The reviewed solution must also explain how that provenance is anchored for restart, rather than trusting a newly discovered directory's own manifest to establish its origin. Windows provenance must likewise be established by the reviewed contract, not assumed from a cross-platform method name or the file-move probe. A flat exclusive-file journal or different protected-container bootstrap would be a separate material protocol decision requiring review, not a hidden fallback here. The conditional state machine below applies only after this prerequisite is satisfied. It authorizes no present persistence enablement.

Only control-plane bootstrap may precede the prepare record: pin the host-selected repository identity; open/create the necessary empty Store/transaction/target-parent directories without following links; acquire `review.lock` exclusively; obtain identities; exclusively create the transaction directory. Existing entries are never replaced during bootstrap. A bootstrap failure publishes no Store data. If a valid no-data prepare can still be established under live authority, proven-owned controls may be retired and a no-data abort sealed; otherwise leave the lock/directory/partial evidence and fail closed. Do not delete a partial token or empty directory to make retry succeed.

**Before creating any old snapshot, candidate snapshot or publish-stage file**, create and durably finish `000000.frame` containing `PREPARE`, then flush its transaction directory and the containing directory chain. Missing/partial prepare is not a disposable empty directory: startup treats it as unresolved bootstrap evidence. There is no stage-before-manifest path.

The immutable plan has at most three write targets: active first, its candidate session's recovery second, and an existing archive write last when required. Archive-only operations use the same machine without inventing an active write. Read guards include the accepted old active/recovery pair, all write-target preimages and legacy input when migration uses it; deduplicate overlapping guards. Maximum six guarded inputs. Existing paths/IDs come only from trusted fixed roles and validated UUIDs.

After durable `PREPARE`, exclusively create:

- `old-<guard-index>.snapshot` for each present expected input, from the captured expected bytes, not a later read of a changing original;
- `candidate-<target-index>.snapshot`, retained and never published;
- `publish-<target-index>.stage`, an independent copy for publication, not a link to either snapshot.

Write fully, flush, seal, and verify each created file through its retained handle and current no-follow entry. Flush the transaction directory. A durable `STAGED` record binds all created file identities, byte lengths and SHA-256 raw-byte fingerprints to the plan. No data-target intent is admitted before `STAGED`. Incomplete staging never permits detachment. Legacy input is read/guarded but never moved or rewritten.

The transaction has at most twelve bounded snapshot/stage files: six old references, three candidate references and three publish copies. Each is subject to the existing 16 MiB data-file bound; worst-case new private payload is 192 MiB before journal overhead. Reusing identical captured byte values in memory is harmless, but on-disk hard-link deduplication is forbidden. The storage cost is explicit; no automatic pruning or promise of unlimited saves follows from this design. An oversized unexpected actual preimage is retained/restored without unbounded reading or copying.

## 3. Journal v1: bounded immutable frames

Use an append-only **sequence of exclusive record files**, not in-place JSON updates. Files are `000000.frame` through `000063.frame`; gaps, duplicate sequence numbers, unknown files purporting to be records, unknown versions and trailing/torn bytes are invalid. Per-frame maximum: 65,536 bytes; maximum 64 frames / 4 MiB journal and 96 total transaction-directory entries. The frozen native `entries(limit)` is a complete bounded scan, **not pagination or an atomic snapshot**: use limit 96 within a transaction and at most 4096 at the transaction parent. Overflow or unstable observations block, never ignore history. This creates an explicit retained-history scan ceiling until a separately reviewed scalable layout/API exists; no implicit paging, automatic pruning or unbounded-save claim is permitted.

Frame encoding is: 8-byte ASCII magic `SRWJNL01`, unsigned 32-bit little-endian payload length, 32-byte previous-frame SHA-256 (zero for genesis), canonical UTF-8 JSON payload, and 32-byte SHA-256 of all preceding bytes in this frame. Thus payload is at most 65,460 bytes. Require exact declared length, strict schema, canonical re-encoding equality, no duplicate JSON keys, bounded strings/arrays, valid UTF-8 and safe integers. Checksums detect corruption, not a malicious same-user forgery.

Every payload binds format version, transaction UUID, sequence, previous digest, operation/target index, actor lock identity and authority generation. `PREPARE` additionally binds plan mode (`data` or `control`), repository/worktree and parent-directory identities, transaction-directory identity, generated leaf names, expected presence/absence, expected file identities, lengths/raw hashes, candidate hashes, accepted session/revision, proposed revision/receipt-bearing document hash, and predecessor committed-terminal reference (or a validated pre-journal baseline anchor). A control plan has no data targets, proposed revision or receipts. Native IDs are lossless strings/opaque bytes, never JavaScript `number` inode conversions. Do not persist absolute paths or put private journal fields in schema-2 JSON.

Appending a frame requires the expected next sequence and previous digest; create its name exclusively, write it fully, flush its file, verify its entry, then flush the transaction directory and complete any final platform device-cache barrier. On Darwin, the frozen file `sync()` invokes `fsync` plus `F_FULLFSYNC`, whereas directory `syncNamespace()` invokes directory fsync only. Every claimed durable phase therefore ends with `sync()` on the retained record/reference file **after** the relevant directory fsyncs. Do this for intent boundaries as well as the terminal; a full file sync before a later namespace fsync is not the final device barrier. This is required call ordering, not power-loss acceptance evidence. A collision causes reread/stop, not deletion or overwrite. Only one uncompleted intent is permitted. Terminal records end the sequence; no later effect or frame is legal. Exclusive next-frame names also prevent a stale actor from appending an intent over another actor's terminal decision.

`PREPARE` is intent for the listed exclusive creations; `STAGED` records their verified outcome. Every move, restore or retirement has its own durable `*_INTENT` **before** the syscall, followed by observations, required file and source/destination-parent barriers, and durable `*_OUTCOME`. Outcomes record actual identities/locations/hash observations and whether an effect is proven, not merely a returned error number. An effective syscall followed by reopen, flush, close or record failure remains pending/uncertain. There is no “error means not moved” inference.

## 4. Minimal private capabilities and signatures

These are orchestration contracts for later integration, not changes to the frozen native interface. The exact native surface is the author handoff's section “Exact interface”; it remains source-only/unbuilt here:

| Frozen native primitive | Protocol use / restriction |
| --- | --- |
| `openNativeSafeDirectory(path, expected)` | Sole path-taking bootstrap; validate the trusted repository/parent identity. No source-path fallback for later mutations. |
| `openChild(name, expected)` / `createChild(name)` | Identity-checked retained descent / **observed** created-child capture. The latter does not establish transaction-directory provenance; section 2's gate remains blocking. |
| `createExclusive(name)` | Mint an actually exclusive owned regular-file handle; write no existing file. |
| `readNoFollow(name, limit)` | Return bounded bytes, identity and read/sync/close-only handle; absence, unsafe entry and failed observation are distinguished by the adapter, not guessed as empty. |
| `moveNoReplace(sourceName, targetDirectory, targetName)` | Return a postchecked identity or structured native error. No implicit durability and no whole-transaction outcome. |
| `entries(limit)` | Complete scan or E2BIG, `1..4096`; neither paging nor snapshot semantics. |
| File `writeAll(bytes)`, `append(bytes)`, `read(limit)`, `sync()`, `close()` | Only new owned-file wrappers expose writes; this protocol uses first-write exclusive frame files, not uncertain continued appends. Seal by completing/closing the write wrapper, then reopening/verifying the same identity through the read-only wrapper. No new native `seal()` method is assumed. |
| Directory `syncNamespace()` / `close()` | Namespace barrier / revocation; no hidden Darwin full-device sync. |

The scoped host adapter checks a live `AuthorityLease` before each primitive invocation; native methods themselves do not take that argument or implement host policy. Higher-level proposed signatures are:

```typescript
type Effect<T> =
  | { kind: "done"; observation: T }
  | { kind: "notApplied"; observation: T }
  | { kind: "unknown"; observations: readonly Observation[] };

requireOwnedTransactionDirectory(observed: ObservedDirectory, proof: ReviewedProvenance): OwnedTransactionDirectory;
executeStage(op: NativeStageOperation, lease: AuthorityLease): Promise<Effect<StageObservation>>;
transact(plan: TransactionPlan, lease: AuthorityLease): Promise<Verified | Conflict | Uncertain>;
inspectPending(root: ScopedNativeDirectory): Promise<Clean | PreparedUntouched | NeedsRecovery | Sealed | Invalid>;
reconcile(txId: UUID, action: "sealVerifiedCandidate" | "recordProvenNoEffect", lease: AuthorityLease): Promise<Verified | Uncertain>;
retireControl(plan: ControlPlan, lease: AuthorityLease): Promise<ControlClosed | Uncertain>;
```

`ReviewedProvenance` is a prerequisite, not a token the adapter may invent from `createChild`'s returned identity. `Observation` distinguishes absent, regular file, unsafe/nonregular entry and I/O-unknown; it includes available parent/entry identities, bounded size/hash facts and retained read capability where safe. `StageObservation` describes the **actual** effects and both names, not an assumed expected source. Native `applied` / `mayHaveApplied` facts apply to one primitive. In particular a collision error is conservatively may-have-applied in the frozen API; only subsequent actual observations may support a protocol `notApplied`, and earlier transaction effects are never erased by that classification. Unsafe moved entries that cannot be reopened remain retained/unknown. A boolean return is insufficient. No raw descriptors or arbitrary-path mutation escape hatch is exposed. Basenames use the frozen native validation and reject NUL, separators, dot/dot-dot, alternate-stream/device syntax, aliases and excessive lengths. Unknown/nonregular inputs are never followed or read indefinitely.

One orchestration boundary owns the plan, journal and capabilities. Existing active/recovery/archive/activation/initialization/migration/reconciliation writes must use it; the default production constructor cannot fall back to path-only `fs.rename`/`unlink`. Section 10 defines explicit constructor/test injection. No new dependency, subprocess or bundled provider is required.

## 5. Mutation state table

“Barrier” below means successful required file flushes and every changed source/destination directory flush, then the journal outcome flush. Unsupported or failed barriers are errors, not success with a warning. At most one native effect is admitted at a time.

| Durable state | Permitted next action and required postcondition | Error/crash disposition |
| --- | --- | --- |
| Bootstrap only | Establish exclusive transaction directory and `PREPARE`; no staged files or data-target mutation. | Keep partial evidence; no publication. No missing-active inference. |
| `PREPARE` | Create only declared independent files, flush/seal them, append `STAGED`. | No detach permitted. Eligible for untouched resolution only if section 6's complete proof holds. |
| `STAGED` | Invoke `beforeActive`, then append the first target's `DETACH_INTENT`, or `PUBLISH_INTENT` when expected absent. | This barrier is before **any first data-destructive intent**, not merely before candidate publication. |
| `DETACH_INTENT(i)` | No-replace move actual target to declared `preimage-i`; inspect moved entry no-follow, flush retained file and both parents. Append outcome with actual identity and byte-validation verdict. | The intent is durable even if the process died before the syscall. Determine observations using section 6; never call this `PreparedUntouched`. |
| `DETACH_OUTCOME(i, expected)` | Require moved identity/bytes to match the expected reference; original name must be absent at observation. Append `PUBLISH_INTENT(i)`. | If either source or destination was substituted or evidence changed, preserve entries; no guessed ownership. |
| `DETACH_OUTCOME(i, mismatch)` | Under live authority, append `RESTORE_INTENT(i)` and attempt the same actual preimage back to **its own** target, no-replace. This narrow restoration is allowed even after an earlier target's candidate became visible. | Restore may lose to another target; never remove it. Do not undo any earlier published candidate or substitute expected old bytes for the actual external entry. |
| `RESTORE_INTENT/OUTCOME` | Verify the restored actual identity, or both retained preimage and winning target; barrier and record facts. Before any candidate visibility, a known conflict may end `CONFLICT`. After active visibility, restoring the actual external recovery still ends the call `Uncertain` and leaves active candidate unchanged. | Unverified restoration is `Uncertain`; no overwrite, byte-copy rollback or false untouched outcome. This preserves the strict recovery-window byte assertion as well as uncertainty. |
| `PUBLISH_INTENT(i)` | No-replace move `publish-i.stage` into the target. Reopen target no-follow; require the staged identity and bytes equal the independent candidate snapshot. For active, invoke `afterActive` now, before any recovery intent; then flush file/parents and append outcome. | Existing target wins. A substituted stage stays wherever actually moved; never delete it to “repair” the source. Any unverified/effective publication is uncertain. |
| `PUBLISH_OUTCOME(active)` | `afterActive` has occurred. Invoke `beforeRecovery` before recovery's first intent, then process recovery and any archive target. | Candidate active/old recovery is a rejected partial transaction on restart, not a successful load. |
| All required publication outcomes | Reopen/verify current active/recovery and required archives against their planned identities/bytes; record `FINAL_VERIFIED`. Retire unneeded stages and the owned lock by section 7; reverify data pair. | Any later failure remains uncertain; do not promote in-memory state or emit receipts/events. |
| `FINAL_VERIFIED` plus verified retirement outcomes | Append/barrier terminal `COMMITTED` with final pair, archive observations, receipt-bearing document hash and predecessor reference; only then return `Verified`. | A complete candidate pair without this valid terminal is still nonterminal and needs explicit reconciliation. |
| Terminal `ABORTED_UNTOUCHED`, `CONFLICT`, `CONTROL_CLOSED` or `COMMITTED` | No further effects in that journal. Keep every reference/original/evidence entry. Only a data-mode `COMMITTED` can accept a revision. | Record corruption, invalid ancestry or changed named data fails closed; never infer a terminal from file contents alone. |

Named active/recovery checkpoints apply only to their roles: archive-only operations do not emit or repurpose `beforeActive`. Expected-absent creation goes directly to no-replace publication: an unexpected existing target is never detached merely to make room. Before the first publication, a known losing race can return `Conflict` only after actual effects and restoration/retention are established. After any candidate visibility, failure returns `Uncertain` unless explicit journal-backed reconciliation proves a terminal result. Recovery/archive conflicts never silently roll active back. A restored original may move from `preimage-i` back to its original name: its identity/location is recorded and its object survives; this is not deletion of a preimage object.

## 6. Startup scan, proofs and explicit reconciliation

Perform a read-only journal/control scan before **any** absent-active decision. An existing foreign/abandoned lock still gives the existing locked conflict; do not guess age, process death or staleness. Once a new exclusive lock is obtained, rescan before admitting any forward data effect. A contender that passed a stale pre-scan but then sees another pending transaction performs no data writes; it may retire only its own new lock using a prepared no-data control transaction, then return locked/pending. No-data control transactions cannot accept a revision or bypass pending data journals.

Validate journal ancestry and identities, not filename timestamps, UUID sort order or the highest revision. A new `PREPARE` names its predecessor committed-terminal digest. Older sealed transactions are retained history, not requirements that current active equal every old candidate. Validate the unique committed chain tip's current active/recovery pair; validate an older archive when accessed. Multiple committed successors, broken references, unknown formats or identity drift are conflicts/invalid evidence, not an invitation to choose a winner.

### PreparedUntouched proof

All must hold under the new lock, with a fresh scan immediately before the exclusive terminal append:

- A valid complete `PREPARE` and a fully valid contiguous frame prefix, with **no `DETACH`, `PUBLISH`, `RESTORE` or `RETIRE` intent recorded**, including no partial/torn intent file. No unrecognized frame or operation is omitted.
- Every guarded old input, especially the old active/recovery pair, is still at its original name with the recorded parent/entry identities and exact raw-byte length/fingerprint. Compare to the independent old snapshot where already staged. Expected absence is verified as absence. No byte-only identity substitution qualifies.
- No declared preimage, publish result or retired entry exists; inspect the complete bounded transaction-directory entry set. Known partial staging is retained, not used as accepted state. Any unidentified artifact or failed observation prevents this proof.
- The next-frame exclusive append still succeeds against the scanned sequence/digest. A concurrent old actor's intent append causes a collision and reread/stop, not a contradictory terminal.

Only this proof permits a no-content-mutation `ABORTED_UNTOUCHED` terminal and normal loading of the old pair. Leave unused staged files retained in place; they need not be renamed just to mark this abort. A fresh authorized lock may sign that resolution; it does not pretend to own the former lock. Release the fresh lock through its own prepared no-data retirement record, not by unlinking an unowned old token. If the old expected state was genuinely absent, initialization/migration may proceed **only after** this resolution and the entire scan establish that it was not a detached gap or a missing previously committed active.

### Durable detach intent without outcome

The record alone cannot distinguish “crash before syscall” from “moved before crash.” Observe both original and preimage entries through retained parents:

| Actual validated identities/bytes | Evidence classification; no automatic normal load |
| --- | --- |
| Old target exactly expected, preimage absent | Possible no-effect state. Only explicit `recordProvenNoEffect`, with the complete guard set unchanged and no publication/effect evidence, may seal an abort; intent presence excludes `PreparedUntouched`. |
| Old name absent, preimage is the expected/recorded actual object | Detachment is visible; keep the gap and preimage. Requires explicit recovery. Never initialize or import. |
| Both present, both absent, either substituted, unknown identity, changed bytes, or unreadable observation | Ambiguous/external interference; preserve all entries and block. Missing both names never licenses initialization. Do not manufacture a missing outcome or pick a file by revision. |

Matching bytes without matching identities do not establish no effect. A differently identified or modified actual preimage is retained even when it cannot validate as accepted data.

### Complete candidate, nonterminal journal

Normal startup returns recovery-required even when active and recovery both parse and match the candidate. The partial post-active/pre-recovery case specifically preserves the existing restart `corruptStore` rejection and unavailable snapshot; same-process uncertainty remains `ioFailure` / `store.commitUncertain`, without fabricated `currentRevision`.

Only a separately invoked trusted-host reconcile request may use a valid known-version journal to establish a result. This design adds no automatic reconciliation and no new UI. `sealVerifiedCandidate` requires the complete guard/target set, original retention, candidate reference files and current published identities/bytes to be verified; all pending native effects must be resolved by actual named-entry observations, and required barriers repeated. A later exclusive journal decision records observations and a terminal before success. It does not increment revision or generate new receipts. `recordProvenNoEffect` admits no candidate and requires all old guarded entries exact, no displaced originals, and all stage locations/effects accounted for. Neither action overwrites data.

A torn/unknown/invalid journal cannot be appended through or interpreted as a valid prefix authorizing recovery. Leave it untouched and recovery-required; a separately reviewed manual recovery process is needed. Any resolution of a valid nonterminal transaction must be serialized against the current lock and exclusive next-frame position; a fresh actor lock is explicitly recorded. Do not recover a subset of an active/recovery/archive transaction. If the available existing host recovery action cannot express explicit reconcile safely, leave the operation blocked rather than add a hidden automatic repair.

## 7. Retirement replaces cleanup unlink

There is **no production cleanup `unlink` for locks/candidates** in this protocol. The POSIX `fstatat` followed by `unlinkat` race is not fixed by another stat. A candidate abandoned inside its exclusive transaction directory is already retained; if a cleanup transition renames it, use the retirement operation below. Never revisit a consumed publish-stage name for deletion.

For an owned lock or candidate that must vacate a live name:

1. Under live authority, append/barrier `RETIRE_INTENT` binding the source parent/name, expected owned file identity/raw token or bytes, and a fresh retained name in the exclusive transaction directory.
2. Move the **actual** entry no-replace to that retained name. Verify the moved identity and bounded bytes against the owned handle/reference. Flush affected file/parents and record the actual outcome.
3. A foreign substituted entry is not deleted. Attempt to restore that exact entry to its prior name only no-replace; if another path won, keep both. Mismatch or unknown outcome cannot count as successful lock release or successful cleanup. Record/retain uncertainty.
4. After retiring a lock, admit no further data-target mutation under that lease. Only already-authorized evidence finalization, read-back and terminal sealing remain. A racing new lock is never touched. A contender must rescan journals before data effects, as section 6 requires.

An abandoned no-data control transaction has the same framing and intent/outcome rules, but no data targets, no revision and no receipts. Its only successful terminal is `CONTROL_CLOSED`; its typed result is `ControlClosed`, never Store `Verified`, and it does not advance committed data ancestry. This permits safe retirement of a newly acquired lock after a stale pre-scan, or of a proven-owned partial token when prepare can be established. Bootstrap failure without that evidence leaves the control entry intact. No automatic prune, stale-lock stealing, copy-and-delete, link/unlink imitation or deletion of “temporary-looking” files is permitted.

## 8. Authority and uncertainty

Authority includes host trust/writability/repository registration generation and the applicable native lock/parent identity bindings. Recheck before each new native mutation/frame creation. Intentional verified lock retirement transitions the lease to **finalize-only**: no further data-target operation, only scoped evidence/barrier completion. It is not unexpected ownership loss. Host revocation or unexpected ownership loss stops **all newly admitted forward writes**, including restoration, retirement and journal finalization, even under a finalize-only lease. An already-admitted native syscall may settle; its durable intent remains evidence. Close handles, retain observations/artifacts and return uncertainty for a started transaction. Do not erase a pending state because a later input is invalid, a scope changed or a lock-close operation failed. A close error after a terminal does not erase that record or authorize an abort rewrite; return uncertainty if success cannot be delivered honestly. Read-only inspection is not permission to resume mutation. Public errors keep existing result shapes, safe scalar details and draft retention.

## 9. Native platform mapping and Windows evidence boundary

Linux uses retained-directory-relative `renameat2(..., RENAME_NOREPLACE)`; Darwin uses `renameatx_np(..., RENAME_EXCL)`. Support is filesystem-dependent. Windows production is proposed to use **source-relative `NtCreateFile` plus user-mode `NtSetInformationFile(FileRenameInformation = 10)`**, source handle and retained target `RootDirectory`, with `ReplaceIfExists = FALSE`. The frozen Windows provider is NTFS-only; do not silently represent ReFS 128-bit identities through its 64-bit dev/ino contract. Do not substitute the previously assumed Win32 `SetFileInformationByHandle(FileRenameInfo)` root-relative path. Use correctly sized/aligned native structures for each shipped architecture, DELETE access to the source, appropriate parent rights, no-follow/reparse rejection, and final I/O completion rather than treating a pending status as success. Preserve NTSTATUS and mapped DOS error facts privately. This is an interface selection, not tested addon implementation. [P1–P4; N1]

Production relative opens must use the existing retained-parent `NtCreateFile` pattern: counted validated basename and `OBJECT_ATTRIBUTES.RootDirectory`, exclusive create where appropriate, open-reparse-point semantics followed by type/identity checks. No absolute-source fallback is allowed. Every new native mutation and every barrier is capability-relative. Native unsupported API/filesystem/rights/targets or missing binaries fail closed; no retry-with-replace fallback.

The coordinator's evidence directory is `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/windows-namespace-probe/`:

- `first-run-failure.json` identifies the V1 harness failure: it read a presumed missing destination after a failed rename. `NamespaceProbeV1.cs` and the failure remain evidence, not a product result.
- `result-02.json` records non-elevated, 64-bit NTFS. The tested Win32 root-relative calls returned error 87, with neither preserve nor publish succeeding. This disproves using that invocation as demonstrated capability, not every possible Win32 implementation.
- `result-03.json` plus `NamespaceProbeV3.cs:61–103,136–154` demonstrate the tested native rename invocation: an existing destination rejected with NTSTATUS `C0000035` / DOS 183 and both byte strings unchanged; vacant preserve/publish succeeded; retained original and published candidate were exact; file flush succeeded.
- The same results show directory `FlushFileBuffers` success with generic-write, generic-read/write and explicit directory-write rights; the read-attributes-only handle returned error 5. Do not turn that last failure into a blanket “standard-user directory flushing is impossible” conclusion, nor swallow it as successful durability.
- **Latest inspected completed result: `result-07.json:1–94`, with the inspected 293-line `NamespaceProbe.cs`.** It records non-elevated 64-bit NTFS, source-relative open and target-relative no-replace rename, collision rejection with both inputs unchanged, successful preserve/publish and exact retained original/published candidate. Its late-descriptor case writes through the already-open original after publication: the bytes reach the retained preimage while the candidate stays unchanged. Its held-parent replacement case moves/rebinds the original directory path: the relative move acts on the retained moved parent, the replacement's outside bytes stay exact, and flushing the retained parent succeeds.
- `NamespaceProbe.cs:65–97` uses `NtCreateFile` with explicit file rights including SYNCHRONIZE (`0x00110183`), not the earlier generic-only/synchronous-options invocation which failed. `:133–169` uses the retained target root with `NtSetInformationFile`; `:172–235` implements the descriptor and parent cases. Preserve the V1/V4/V5/V6 sources and their recorded harness/open failures; they are not silently converted to passes. Do not copy the evidence harness's fixture setup/path opens into production.

**Updated demonstrated scope: practical standard-user NTFS source/target-relative mutation and namespace-flush feasibility, including those concrete descriptor and held-parent replacement cases.** Result 07 goes beyond result 03's absolute source open, so “relative opens/held-parent behavior not demonstrated at all” is no longer accurate. It is still one evidence-only C# P/Invoke environment, not production authority enforcement, every leaf/parent race, a fully ordered journal transaction, crash/power-loss persistence, the packaged Node-API addon, minimum-editor compatibility or another filesystem/platform/architecture. Practical feasibility is demonstrated; the broader durability and integration acceptance obligations remain open. No probe is executed by this packet.

## 10. Explicit safe-capability injection and unchanged process-test meanings

Keep the constructor's `filesystem` injection explicit rather than silently ignoring existing fixtures. The proposed private dependency contract is:

```typescript
interface SafeStoreFileSystem extends StoreReadEffects {
  readonly safeWrites: ScopedSafeStoreEffects;
}
interface PersistenceOptions {
  readonly filesystem: SafeStoreFileSystem;
  // Existing repository/clock/ID inputs remain unchanged.
}
```

`ScopedSafeStoreEffects` carries opaque retained capabilities, the same root/parent identities and revocable authority binding as the `createStoreAccess` guard, and typed native stage execution. Production composition constructs that guarded bundle; passing an unguarded provider beside a guarded read facade is invalid. Neither raw Node `fs` nor the old path-mutation proxy satisfies the new contract. Missing/mismatched safe capability fails explicitly before mutation; no optional native-to-path fallback and no hidden selection of a different filesystem dependency is allowed. Migrating constructor consumers is a separately reviewed integration change, not performed or authorized as low-level-native enablement by this packet.

Existing unit fault-injection fixtures must explicitly adapt to this dependency and inject faults into the same guarded native stage/handle operations being used. Real-process fixtures need a **separately reviewed test-only adapter around the actual native stage provider**. The adapter forwards every real call, arguments, handle, authority check and result; IPC pauses only delay those real stages. It must not emulate mutation with `fs.rename`, swallow errors, synthesize success, disable the guard, or change an assertion to accommodate native routing. Each test proves the intended real checkpoint was reached and its real call resumed; timeouts, missing-native-method failures and unused path-proxy barriers are not behavioral closure.

Required checkpoint placement for `tests/unit/comments/process-boundaries.test.ts` and `tests/fixtures/comments-store-process.ts` at reference `0ad878f`:

| Existing IPC checkpoint | Native-stage meaning; invariant while paused |
| --- | --- |
| `beforeActive` | After private staging, **before the first active namespace mutation and before its first detach/publish intent is created**. Old active and old recovery remain exact. Killing here must preserve the existing revision-0 reopen assertion after operator lock removal and validated untouched resolution. Never rename a later preserve/publish step “beforeActive.” |
| `afterActive` | Actual active candidate publication has completed and is verified visible, before any recovery intent or recovery namespace mutation. Old recovery is still exact. The active outcome frame/barriers may still be pending; a kill must preserve candidate active/old recovery and the existing `corruptStore` rejection. |
| `beforeRecovery` | Active candidate remains visible; no recovery detach, publish or other recovery namespace mutation has occurred. Place it before recovery's first intent. The external recovery edit must survive exactly and must not produce an acknowledged partial commit. |

The adapter may expose additional **distinctly named** checkpoints after detach (active absent), between syscall/outcome, and after complete-pair visibility/before terminal. They add crash coverage; they do not replace or weaken any existing checkpoint/assertion. Missing active plus journal always follows section 6, never empty initialization. `beforeLock` remains before the real exclusive lock attempt, if that existing case is migrated. No tester-owned file is changed by this design.

The current implementation author's reported ownership is limited to native C++/native cleanup/new native-safe-write capability and the authorized artifact-path line. That handoff does not include persistence/journal routing, guard bypass, constructor/fixture migration or production enablement. Composite status remains BLOCK pending those separate integration and independent-test gates.

## 11. Required evidence versus stronger robustness analysis

Retained requirements are unchanged: exact external-byte/conflict assertions; both existing process-interruption assertions; recovery-window uncertainty; no unrelated cleanup loss; independent native source/race/fault/revocation testing; the full Windows/macOS/Linux × minimum/stable VS Code matrix; applicable coverage, security/UI/package gates and manager Go. All target roles, expected-absent creation, source/leaf/parent substitutions, restore collisions, partial writes, effective-then-error, close/flush failures and ENOSPC/EDQUOT need independent evidence. No skipped/relaxed oracle or missing-native-method failure constitutes verification.

The owner scope decision retains durable persistence/data-preservation obligations and rejects unresolved data loss. It does **not explicitly name hardware power-cut/VM execution as a separate release gate**; architecture storage language requires durability and the interruption/race integration spike. The earlier BLOCK's separate power-cut/VM suggestion is stronger robustness validation, not by itself an owner decision adding a new mandatory matrix. Conversely, this packet cannot waive a genuine durability defect or declare hardware power loss out of scope. The coordinator/owner must explicitly classify the durability claim and required evidence; until recorded, report that boundary unresolved and make no hardware-power-loss acceptance claim. Process-interruption gates remain mandatory regardless. [A1–A3]

## References

- **A1:** `PROJECT.md:25–26,46–57`; `AGENTS.md:24–36`; `docs/reports/T-026-owner-scope-decision-20261202.md:14–23`.
- **A2:** `docs/plans/architecture.md:135–164`, especially durable storage and the interruption/race spike at line 160.
- **A3:** `docs/architecture/contracts.md:125–131` and the unchanged `docs/reports/T-006-safe-write-design-review-20261203.md`, findings 1–4. This packet does not approve or edit those inputs.
- **N1:** `docs/reports/T-006-native-safe-write-author-20261204.md:21–72,90–105`, frozen interface/error/provenance boundaries and reported working-byte manifest. Read as a source-author handoff, not independent native review, built output or composite acceptance.
- **P1:** Linux man-pages, [rename(2)](https://man7.org/linux/man-pages/man2/rename.2.html) and [fsync(2)](https://man7.org/linux/man-pages/man2/fsync.2.html), as consulted in the original review.
- **P2:** Apple XNU, [rename(2)](https://raw.githubusercontent.com/apple-oss-distributions/xnu/main/bsd/man/man2/rename.2) and [fsync(2)](https://raw.githubusercontent.com/apple-oss-distributions/xnu/main/bsd/man/man2/fsync.2), including the stronger `F_FULLFSYNC` ordering consideration, as consulted in the original review.
- **P3:** Microsoft Learn, [NtSetInformationFile](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/nf-ntifs-ntsetinformationfile), user-mode naming note / FileRenameInformation; [FILE_RENAME_INFORMATION](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/ns-ntifs-_file_rename_information), RootDirectory / FALSE semantics; [NtCreateFile](https://learn.microsoft.com/en-us/windows/win32/api/winternl/nf-winternl-ntcreatefile), relative ObjectAttributes / dispositions / reparse handling. These three exact references were checked for this resolution, without restarting broad research.
- **P4:** Microsoft Learn, [FlushFileBuffers](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers), as consulted in the original review. The real probe above narrows feasibility; documentation and successful calls alone do not establish every durability claim.
