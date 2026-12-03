# Safe-write alternative: observed containers, exclusively owned files

Date: 2026-12-04. **Architecture proposal, not independent approval or persistence enablement.** Preserve all earlier specifications and BLOCK reports as history. This document proposes replacing the `OwnedTransactionDirectory` prerequisite in `2026-12-04-store-safe-write-protocol.md`, not pretending that POSIX mkdir/open proves created-inode provenance. The original data-preservation, crash, no-pruning and independent-evidence gates remain.

## 1. Decision and exact authority distinction

**Created-directory provenance is unnecessary for Store-caused non-erasure under the stated model.** A host-authorized, no-follow, identity-pinned ordinary directory may be used as a container for **new atomically exclusive regular files** even when Store did not create the directory. This grants no ownership of its existing contents, no emptiness assumption, and no deletion/truncation/overwrite permission. It is consistent with reading a pre-existing host-selected `.selfreview` after validating its data, without authenticating who originally created every directory.

Use three distinct facts:

| Fact | What it permits | What it never permits |
| --- | --- | --- |
| `ObservedContainer` | Read within a fixed host-authorized role; mint a new file with `createExclusive`; perform scoped no-replace moves using retained lineage. | Calling existing entries owned, adopting their bytes as a newly created journal, or deleting/clearing the directory. |
| Live `OwnedFile` returned by successful exclusive regular-file creation | Initial bounded write through that returned handle, explicit sync, then closing the write wrapper and retaining/reopening read-only evidence. | Writing through a later same-named replacement; treating every file in its directory as owned. |
| Validated pre-existing record/data | Read-only evidence, fixed-role validation and conservative restart decisions. | A write-capability credential, arbitrary path authority, or proof of its author's identity. |

The frozen `createChild` result supplies only the first fact. The new protocol **intentionally accepts that weaker fact for new-file use**; it does not promote it to the second. Existing registered children are opened with `openChild(name, recordedIdentity)`. Existing host-selected role directories may be explicitly observed using the already-injected read-only bigint stat and then opened relative to the retained parent with that expected identity. A stale/misdirected stat cannot redirect the relative open; mismatch fails. This is not a new native method or path-based mutation fallback. A creation error grants nothing: do not catch EEXIST and pretend that the creation returned a capability.

Actual active/recovery/archive entries may be detached only as fixed, host-selected Store roles under the journaled preserve-before-publish protocol. An unexpectedly substituted source is retained, postchecked and rejected—not retrospectively declared owned. A regular verified actual object may be restored no-replace. An unsafe moved entry which the frozen regular-file API cannot reopen/restore stays retained and uncertain; there is no plain-rename escape hatch.

## 2. Safety argument and its limits

Let the protected set be all pre-existing/unknown file objects, plus actual originals displaced during this transaction. Induct over the only admitted mutations:

1. `createChild` creates no file contents, replaces no existing entry and grants no directory ownership. Capture of an ordinary substitute does not change that.
2. `createExclusive` either returns a new regular-file handle or fails without acquiring an existing file for writing. Store writes only through handles minted this way. Rebinding a leaf does not rebind an already-open handle. A collision is not an instruction to open/truncate/reuse that name.
3. Every move is native no-replace. It may remove the source **name**, but retains the actual source object at the vacant destination and replaces no destination object. POSIX source substitution can relocate a foreign leaf; the postcheck must reject it without deleting it. There is no unlink, overwrite rollback or directory removal afterward.
4. Restoration and retirement have the same no-replace property. If another entry wins the old name, preserve both. Do not treat a failed syscall as proof of no effect.
5. Read, observation, journal parsing, sync and close grant no further content-write or deletion rights. Unknown contents and invalid evidence can deny progress but cannot be “cleaned up.”

Thus directory creation origin is not needed for this non-erasure property. Empty scans, 0700, random names and cooperative locks are neither proof of origin nor needed to manufacture it. Snapshots remain independent regular files, never hard links to the mutable original or the separately published candidate. New files subject to concurrent interference fail verification/poisoning checks; Store never truncates them to repair the interference.

This is an object/capability preservation argument, **not** an atomic namespace lock, a universal external-writer CAS, or cryptographic journal-author authentication. Native lineage checks are before/after observations: an already-admitted call can act on the retained object while another process moves that object. It must report uncertainty when attachment verification fails; it must not be redirected into the replacement directory. No successful save may be claimed after detected logical-root/lineage change. A same-user process deliberately deleting all evidence/names or fabricating an entire self-consistent Store is not prevented by this protocol or the existing editable JSON Store. No new creator-authentication gate is imposed; malformed/inconsistent records still block, and records never grant arbitrary mutation authority.

## 3. Concrete minimal restart/discovery addition

A journal **only inside its own replaceable container is insufficient**. Counterexample: detach active into child J; another process moves J aside and puts an empty ordinary directory at the same name; crash. Scanning the new empty child must not imply no pending detach. This is a discoverability problem, not a need to own J.

Use immutable **parent-side regular-file bindings** and one fixed root anchor. Every binding is created exclusively, independently of the child whose identity it records. All are ordinary private protocol metadata; no database, public command or new native method is introduced.

### 3.1 Fixed root anchor

Let R be the host-authorized retained repository/worktree root object. Proposed fixed private leaf in R: `.selfreview-safe-write-v1.anchor`. It binds version/profile, R identity, the observed `.selfreview` identity D, the observed `transactions-observed-v1` index identity I under D, and the validated baseline state (existing exact active/recovery pair, genuine new state, or guarded legacy input). The body is a bounded canonical/checksummed regular-file frame; never rewrite it. It is readable evidence, not a creator certificate.

This one fixed parent-side file is necessary if replacement of the whole `.selfreview` container is in scope. Putting its only binding inside `.selfreview` would not detect replacement of that container on restart. **Integration must explicitly authorize only this fixed private root-leaf role in the guard**; the current `.selfreview`-only facade must not be silently bypassed. If that role cannot be authorized or durably created, the proposal remains blocked for that restart requirement; do not enable a silently reduced replacement-detection guarantee. Root-directory write permission is therefore an explicit operability cost. No arbitrary repository-root writes follow from possessing the native root capability.

For first bootstrap, open/capture D and I as observed containers, validate existing Store data and any reserved protocol claims, then mint/write/sync the root anchor exclusively and sync the changed parent chain. No staged data file or active/recovery mutation precedes the durable anchor. Ordinary unreserved files may coexist; neither D nor I is claimed empty/owned. Invalid/future active data, unmatched recovery, abandoned locks, or unresolved reserved journal claims block. If active is absent, recovery/session/protocol evidence must not be mistaken for a virgin Store. A valid pre-existing active/recovery pair can be read without creator provenance.

If the anchor already exists, read/validate it; never open it for writing. If the observed create loses a race, stop the current attempt rather than reuse the winner as this attempt's owned file. On reopen, missing/mismatched D or I against a valid anchor is recovery-required, never fresh initialization. R is the supplied authority anchor, not something inferred from journal text. Replacing the entire authority root and all its evidence is a different host selection; detecting that across restarts needs trusted information outside that root and is not solved by directory provenance or a flat log inside it.

### 3.2 Bounded radix registry, not a flat 42-save limit

Within I, register transactions by a **uint64 ordinal encoded as eight bytes**, serialized under the existing Store lock. Use bigint or canonical 16-hex encoding, never an imprecise JS number; refuse exhaustion before data mutation. The transaction still has its generated UUID, and its key binds root-anchor identity, ordinal and UUID together. Each routing level consumes one ordinal byte. For byte `ab`, its parent contains at most:

- child container `d-ab`;
- immutable exclusive regular-file binding `e-ab.frame`, storing root-anchor identity/digest, parent identity, byte/depth and observed child identity; the eighth-level binding also binds ordinal, transaction UUID and plan digest.

There are eight levels. The eighth child is the observed transaction container. On a new edge, capture/open the child, then create and durably finish its **parent-side** binding before staging anything below it or admitting any data effect. Successful mkdir followed by capture of a substitute is acceptable: the binding states the substitute's **observed identity**, not that Store created it. Unknown pre-existing entries remain unowned. A collision, missing binding with an existing child, malformed reserved entry or incompatible binding is preserved and blocks the current operation; do not guess an edge, clear it, or overwrite it. A fresh explicit observation is distinct from pretending that failed creation succeeded.

All legitimate data effects require a fully registered root-to-leaf path and durable PREPARE/STAGED/intent records. Therefore a child replaced after capture is detected from its parent binding, recursively up to the fixed root anchor. A crash during edge/anchor bootstrap leaves no published data mutation; incomplete registration is pending/unknown bootstrap, not permission to initialize empty. A complete registered leaf without PREPARE is likewise recovery-required, not an empty slot to reuse.

Only the needed route is created: no 256-child preallocation. Each internal node has at most 256 child names and 256 binding files (512 protocol entries); use the frozen **complete** `entries(4096)`, not invented paging. A leaf has at most 96 declared protocol artifacts; unreserved foreign entries are inert, and reserved collisions/invalid claims block. More than 4096 physical entries or undecodable names fails closed. The maximum retained descendant depth is roughly ten beneath R, below the frozen 64-level bound.

The registry capacity is **2^64 registered transactions, including no-data controls**, not 4096 saves and not `4096 / 96 ≈ 42`. Data revision and disk/quota bounds remain separate. Next ordinal is one above the greatest validated registered ordinal, counting aborts; do not allocate by UI revision or timestamp. Unexplained gaps, incomplete leaves and forks block rather than being skipped. Never recycle a slot or prune history.

Startup walks all registered branches in byte order. Memory is bounded by an eight-level traversal stack, one bounded listing and one transaction's record validation; work is O(retained registry/history), not a promised constant-time startup. Process one frame at a time and retain only the validated predecessor/tip summaries needed for the serial chain. Resource exhaustion or interrupted scan yields “not fully inspected,” never `Clean`. Foreign-file flooding may deny progress but cannot cause automatic deletion. There is no append-to-reopened-owned-file assumption and no hidden new native enumeration API.

## 4. Transaction protocol retained, with precise profile changes

Retain the preceding protocol's independent old/candidate snapshots, separate publish copies, framed immutable record files, raw-byte fingerprints, lossless identities, declared fixed target roles, intent/outcome records, native no-replace moves and terminal-before-receipt rule. Use a distinct `profile: "observed-container-v1"` bound to the root anchor and registry path; never silently reinterpret another version/profile. The 64-frame / 64 KiB-per-frame bounds and independent-reference data bounds remain explicit. Reopening any existing frame is read/sync/close only; advancing a journal creates a **new exclusive frame file**.

Every durable phase includes required file/parent barriers. Darwin's final file `sync` (fsync plus F_FULLFSYNC in the frozen API) follows the relevant namespace fsyncs, including terminal publication. The C# NTFS feasibility result does not prove this ordered transaction, other filesystems, power-cut persistence or packaged compatibility.

| State / event | Required decision |
| --- | --- |
| Root/edge capture before first staging | Validate actual identity and attachment; register that observed identity outside the child. No created-directory claim. Do not stage until registration and PREPARE are durable. |
| `PreparedUntouched` | Complete validated registry/prefix; no detach/publish/restore/retire intent or torn intent; exact expected old active/recovery identities/raw bytes; no declared preimages or publish results. Ignore no relevant evidence merely because it is unknown. Unreserved foreign notes are not transaction artifacts or owned files. Only this proof permits an untouched terminal/reopen of the old pair. |
| Durable detach intent without outcome | Inspect both original and preimage names/identities. Old exact + preimage absent is only a possible no-effect state requiring explicit resolution, not `PreparedUntouched`; old absent + actual preimage retained is a gap requiring recovery; both present/absent, changed or unreadable is ambiguous. Never initialize/migrate from those states. |
| Actual captured source differs | Preserve it. Restore a verified regular actual object only no-replace; a new target wins. Before candidate visibility a proven conflict may return `revisionConflict`; after active visibility return `store.commitUncertain`, even if the actual external recovery was safely restored. No byte-copy rollback over another path. |
| Complete candidate pair, no valid terminal | Normal startup remains recovery-required. Only an explicit trusted-host reconcile can revalidate actual guards, retained originals, pair and journal and create a new exclusive resolution/terminal frame. No guessed success, new revision or fabricated receipts. |
| Foreign frame/name appears during live append | Exclusive creation must fail or later validation must detect it. Never read the colliding file and continue as if this process had created its intent/outcome. Earlier effects remain uncertain. |
| Authority/lineage lost or native effect uncertain | Stop new forward writes; retain artifacts and uncertainty, close capabilities. A possibly effective error is not rollback. Retire locks/candidates only through journaled no-replace moves, never legacy unlink; intentional lock retirement permits finalize-only evidence operations, not more data effects. |

Old terminal histories are not requirements that every old candidate equal current active. Validate a single predecessor-linked committed chain and its current tip against the live pair; a conflict/abort/control terminal does not advance the data tip. Root/binding/record checksums are corruption/consistency checks, not authentication of who created a file. Startup may use validated existing state as the Store already does, but it never turns a record's claimed owner/path into a live file-write capability. Unknown/mismatched reserved evidence remains blocked.

## 5. Required interference cases: proof obligations

| Schedule | Why origin-free use preserves the required invariant |
| --- | --- |
| Substitute ordinary nonempty child after mkdir, before first capture | Host-authorized relative open captures B. Parent binding records B. New files require atomic exclusive creation; B's old regular files/notes are never opened for content writes or removed. If a required name collides, refuse. The protocol neither asserts that mkdir created B nor that B's contents are owned. |
| Inject files after a scan | Scans are not locks. Each create is exclusive and each destination move no-replace, independent of the scan. Every actual effect has its own durable intent and postcheck. Reserved-frame collisions cannot be adopted as the current actor's successful append. Unknown names remain untouched. |
| Substitute a source after pre-open | Frozen POSIX rename may move a different entry. Postcheck is not a CAS: retain the actual entry, inspect named identities, stop uncertain/conflicting; do not write it, delete it, or use pre-opened `sourceIdentity` as proof of what moved. |
| Replace/detach a child after its binding is durable | Parent-side identity mismatch/missing child blocks subsequent mutation and restart acceptance. An admitted call may already have affected the retained original container; error/uncertainty is retained. The replacement is never followed as the old child. Pending work is not hidden by an empty replacement. |
| Replace all of `.selfreview` after active detaches | Fixed anchor in R still names the former D/I identities; reopen rejects the replacement rather than initializing a new empty review. A root binding stored only inside D would fail this proof. |
| Hostile leaf names, streams, symlinks/reparse/special files, malformed records | Use frozen basename, no-follow/type/size checks and exact host role decoding. No path from JSON is executable authority. Enumeration errors/overflow block completeness; no normalization into an allowed name, traversal, weaker open or cleanup. Unsafe moved entries remain retained. |
| Corrupt/torn registration or journal | Preserve it, block; do not overwrite a root/edge/frame, truncate to a good prefix, or infer that the missing tail means no syscall. |

The preservation proof does not promise progress against unlimited same-user injection or that a detached directory cannot be moved by another process. It promises no redirection into a replacement, no Store deletion/overwrite of unknown originals, conservative uncertainty and the specified byte/acknowledgement checks. A literal requirement that an object can never move out of R **during** an already-admitted relative syscall would contradict the frozen non-atomic lineage checks; created-directory provenance or a flat journal would not fix that. No such stronger guarantee is silently claimed.

## 6. Descriptor semantics and the current tester case

The broad statement in the preceding protocol that post-detach descriptor writes need not invalidate later acknowledgement is **insufficient for the newly specified checkpoint case**. Replace it in this proposal with:

> No universal post-detach CAS is promised. Nevertheless, every actual retained original of the **current transaction** is re-read and compared to its captured identity/raw-byte reference **after the `beforeRecovery` pause resumes, before any recovery intent/mutation**, and again before final COMMITTED/acknowledgement. Any observed drift or failed observation forbids acknowledgement. Never rely solely on the earlier successful detach validation or recheck only the recovery file. This is not a requirement to freeze every original in already-committed history.

This uses the existing `readNoFollow` and bounded file reads; no native method change. The adapter pauses **outside** the recovery-entry stage; forwarding that stage after resume first performs the retained-preimage guard, then (only if unchanged) creates the recovery intent. A pause installed after the guard would test the wrong window.

For `tests/unit/comments/process-boundaries.test.ts:232–283` as read on December 4:

- **Early refusal:** if a real access/sharing/type/capability failure prevents entry before any active/recovery mutation, return the tested `ioFailure`, preserve exact old pair, and allow the still-open old descriptor to update the still-named active object. A missing method/unused hook/timeout is not this behavioral proof.
- **Actual checkpoint reached:** active candidate is visible and old recovery is exact. The tester writes/truncates/flushes the original active descriptor while paused. It now addresses the named retained active preimage. The first resumed guard reads that actual preimage, detects changed raw bytes, leaves it named/reachable, leaves active candidate unchanged, performs no recovery mutation, and returns nonretryable `ioFailure` / `store.commitUncertain`; no accepted receipt/event. Do not “accept because the edit happened after detachment.”
- Recheck named identity and content, not just a retained descriptor which may lack a live name. No Store unlink/prune/byte-copy replacement may destroy the observed external bytes. Independent baseline/candidate snapshots remain unchanged, not substituted for the external edited object.

Writes beginning after the last real guard may still race acknowledgement; complete prevention requires writer exclusion/CAS not supplied here. That does not excuse missing the tester's completed, synchronized pre-ack write before the actual recovery stage. Byte observations, gate timing and the required refusal are concrete, not a weaker observational test.

Preserve `beforeActive` before first active namespace mutation **and first destructive intent**; `afterActive` after candidate visibility while recovery is unchanged; `beforeRecovery` before every recovery namespace mutation/intent, with the new post-resume retained guard. Keep both old crash assertions exactly, and add separately named missing-active/complete-pair-nonterminal crashes. The current path-based `fs.rename` fixture is bypassed by native routing; a separately reviewed test-only forwarding adapter must use actual native stages and explicit `filesystem.safeWrites` injection with the same guard/root/authority binding. No assertion is changed by this packet.

## 7. Minimal integration surface; no new native methods

Proposed host-only orchestration types, not binding additions:

```typescript
type ObservedContainer = { native: NativeStoreDirectory; binding: ValidatedHostRoleOrEdge };
observeContainer(parent, leaf, expectedIdentity, authority): Promise<ObservedContainer>;
registerObservedEdge(parent, child, edge, authority): Promise<NewExclusiveFileProof>;
reserveTransaction(rootAnchor, ordinal, planDigest, authority): Promise<RegisteredSlot>;
createFrame(slot, sequence, frameBytes, authority): Promise<NewExclusiveFileProof>;
revalidateRetainedPreimages(plan, retained, authority): Promise<Unchanged | ObservedEdit | Unknown>;
```

They compose only frozen `openChild` / observed `createChild`, exclusive regular-file creation/write, read, no-replace move, complete bounded listing, sync and close, plus the existing guarded read-only stat where required for host-selected existing directories. No `OwnedTransactionDirectory`, provenance token, native seal, pagination, directory deletion, unsafe fallback or write-to-reopened-frame API is assumed. Root anchor, registry links and declared role leaves must be explicit guard allowlist entries. Unsupported native APIs/filesystems, authority changes and failed observations remain fail-closed.

The earlier framed protocol's transaction verification, retirement and bounded data limits otherwise remain. Ordinary-directory origin is removed as a prerequisite; independent assessment of this **replacement contract** is still required. No native or persistence author receives permission to change frozen methods or enable writes from this document.

## 8. Disposition, alternatives and remaining real gates

**Selected for review: observed containers plus parent-anchored discovery.** The bare self-contained-child journal was rejected for the restart counterexample, not because of directory origin. A flat unindexed journal putting up to 96 artifacts per save in a 4096-entry parent would impose roughly 42 saves and is **not** selected as a fallback. The chosen radix layout gives explicit capacity without new native methods or pruning.

This proposal withdraws the earlier created-inode-ownership prerequisite **as a premise of the proposed replacement**, while leaving the original BLOCK/history unchanged. It does not mark the independent review's restriction closed: that review expressly permits a separately accepted bootstrap contract operating without created-inode provenance.

Remaining gates include independent replacement-protocol review; fixing/re-freezing/re-reviewing the native review's unchecked identity-getter receiver defect; correct scope/authority routing and test adapter; real native race/fault/descriptor cases and ordered barriers; bounded-scan/startup operability; supported-platform and packaged minimum/stable editor evidence; all retained release gates. The inherited multi-environment restriction must not be claimed solved. The NTFS probe is feasibility, not addon/power-loss acceptance. The earlier distinction between mandatory process interruption and stronger hardware power-cut analysis remains; no new gate or waiver is invented here.

Only the two new container-alternative packet files are owned. No source, tests, boards, older reports/specifications or runtime artifacts are edited; no commands, builds, installs, execution or delegation are performed.

## Exact references

- Prior proposal/history: `docs/superpowers/specs/2026-12-04-store-safe-write-protocol.md`, sections 1–8,10–11; `docs/reports/T-006-safe-write-design-resolution-20261204.md`; original `T-006-safe-write-design-review-20261203.md`. None is edited by this proposal.
- Frozen interface: `docs/reports/T-006-native-safe-write-author-20261204.md:21–72`. Independent source review: `docs/reports/T-006-native-safe-write-independent-review-20261204.md:25–64,83–102,110–119`, including its explicit allowance for an accepted origin-free bootstrap contract, complete-scan limits, non-atomic lineage and outstanding receiver defect. Source review is not native behavioral acceptance.
- Current descriptor oracle: `tests/unit/comments/process-boundaries.test.ts:99–115,183–330`; current native-bypassed IPC seam: `tests/fixtures/comments-store-process.ts:5–55`. Read-only inspection; no test execution/result for this proposal.
- Authority: `AGENTS.md:24–36`, `PROJECT.md:25–26,46–57`, `docs/plans/architecture.md:135–164`, owner scope decision `docs/reports/T-026-owner-scope-decision-20261202.md:14–23`; existing private uncertainty contract `docs/architecture/contracts.md:125–131`.
- Windows evidence boundary: `docs/reports/T-006-windows-safe-write-feasibility-20261204.md:15–37,67–69`; existing primary API links remain in that report and the prior protocol. No broad research or new probe is performed.
