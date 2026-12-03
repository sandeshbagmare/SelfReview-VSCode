# T-006 observed-container architecture resolution

Date: 2026-12-04. **Proposed replacement contract; not independent approval. Composite/release remain BLOCK/No-go pending review and evidence.** Earlier specifications and BLOCK reports are preserved, not edited or retrospectively declared accepted.

## Outcome

New specification: `docs/superpowers/specs/2026-12-04-store-safe-write-container-alternative.md`.

**The earlier `OwnedTransactionDirectory` requirement was an unnecessary premise for non-erasure under the requested model.** Permission to use an observed, identity-pinned, host-authorized container for **new atomically exclusive regular files** does not require knowing who created the directory. It never grants ownership of existing contents, emptiness, trusted initialization or deletion rights. This proposal removes that premise; it does not reinterpret mkdir/open as created-inode proof. The independent native review explicitly leaves room for an accepted origin-free bootstrap contract; that acceptance is still for another reviewer.

## Concrete resolution

| Requirement | Selected design |
| --- | --- |
| Ordinary-directory substitution before first capture | Capture actual B through verified retained lineage. Register B's observed identity. Create only exclusive new regular files; collisions refuse. Existing files in B remain unowned and are never truncated, overwritten or deleted. No creator certificate or empty-directory proof. |
| Injection after scans / hostile names | Safety comes from exclusive create and native no-replace, not scan atomicity. Do not adopt a colliding frame as this actor's successful append. Postcheck actual moved entries; retain unexpected sources. Reserved invalid claims, unsafe types, malformed names/records and incomplete/overflowed observations block; no weaker open or cleanup. |
| Detach and restart | A child-only journal is insufficient: replacing that child can hide it. Add immutable exclusive **parent-side identity bindings**, recursively anchored by one fixed private regular file in the host-authorized repository root. Missing/rebound `.selfreview`, index or registered child then blocks rather than implying no pending work. This binds what was observed, not who created it. |
| Root authority | The one proposed root leaf `.selfreview-safe-write-v1.anchor` needs an **explicit narrow guard role** and root write permission; never bypass the `.selfreview` facade or authorize arbitrary root writes. If unavailable, remain blocked for the restart requirement rather than reduce it. Existing host-selected directories need no creator certificate. Replacing the entire supplied authority root/evidence is not detectable from that root alone. |
| Capacity / no pruning | Eight-byte uint64 ordinal radix routing: 256 possible child labels and 256 parent binding files per internal node; eight levels; one transaction leaf. Frozen complete `entries(4096)` suffices per node; no invented pagination. Capacity is 2^64 registered data/control transactions, subject to disk/revision/resource limits—not 42 or 4096 saves. Startup is O(retained history), bounded working memory, and never declares Clean after a partial scan. |
| Original transaction gates | PREPARE before staged files; independent old/candidate references; intent/outcome/terminal; actual preimage checks; no-clobber restoration/retirement; no unlink/prune; authority and uncertain-effect rules. Detached gaps never initialize. Complete candidate pair with nonterminal journal still requires explicit reconcile. Darwin final full file sync follows namespace fsyncs. |

The non-erasure proof is an induction over the allowed mutations: content writes go only to newly minted exclusive regular-file handles; no-replace moves retain the actual source object without replacing a destination; reads/sync/close grant no ownership; no later deletion/overwrite destroys the retained object. Source substitution may relocate an unknown leaf but cannot justify writing/deleting it. Native lineage checks remain non-atomic: detected rebinding yields applied uncertainty, not a false “nothing happened.” No whole-directory provenance claim is needed for those invariants.

## Descriptor oracle: explicit correction, no test weakening

The prior broad descriptor wording does not satisfy the new synchronized case. The replacement requires a full named-identity/raw-byte check of **all actual retained originals of this transaction, including active's preimage**, after `beforeRecovery` resumes and before any recovery intent/mutation, then again before COMMITTED/acknowledgement. This does not promise to freeze already-committed history.

- A real early access/sharing/capability refusal before data mutation may take the existing test's ioFailure branch, leaving the exact old pair and still-named active inode intact. Missing-method failures/timeouts are not behavioral closure.
- If the actual recovery checkpoint is reached, the completed old-FD write must be detected by the resumed retained-preimage guard: preserve its exact bytes at the retained name, keep candidate active unchanged, do not mutate recovery, and return nonretryable `ioFailure` / `store.commitUncertain`. Do not acknowledge merely because the write occurred after detachment.
- This is not universal post-detach CAS: a later write can still race the last real guard. That limitation does not excuse missing this deterministic checkpoint write. Preserve all original IPC meanings/crash assertions; native routing needs a separately reviewed forwarding stage adapter and explicit guarded `filesystem.safeWrites`. No tester-owned file changes here.

## Remaining gates—not an impossible mkdir prerequisite

1. Independent assessment of this replacement, its root-leaf guard role, parent binding/startup proofs, capacity and actual checkpoint placement before persistence enablement.
2. The native independent review's **unchecked identity-getter receiver must-fix**, re-freeze/re-review, inherited multi-environment restriction, and actual native/platform/package evidence. A protocol argument does not approve the frozen source.
3. Real integration/race/fault/descriptor/authority tests and all existing release gates; C# NTFS result 07 remains feasibility, not addon, transaction, all-filesystem or power-loss acceptance. Hardware power-cut analysis is not silently added as an owner gate, nor is genuine durability waived.

No flat fallback is selected because the observed-container model with anchored discovery meets the stated preservation argument. An unindexed flat 96-artifact-per-transaction layout in a 4096-entry parent would indeed create an unacceptable hidden ~42-save ceiling; it is explicitly rejected. No new native method, database, public feature or pruning mechanism is proposed.

## Exact read-only inputs / work performed

- Prior protocol/resolution and frozen native author handoff were read. Native independent review `T-006-native-safe-write-independent-review-20261204.md:25–64,83–102,110–119` identifies the real getter defect, allows an accepted origin-free bootstrap, and documents exclusive creation, non-atomic lineage and complete bounded enumeration.
- New descriptor case: `tests/unit/comments/process-boundaries.test.ts:99–115,232–283`; original race/crash expectations `:183–230,285–330`; current raw-fs IPC seam `tests/fixtures/comments-store-process.ts:5–55`. These were **read, not edited or executed**. The prior `0ad878f` reference does not falsely identify the later descriptor addition as part of that commit.
- `AGENTS.md`, current `STATUS.md` and existing authority/architecture references remain binding. `T-006-windows-safe-write-feasibility-20261204.md` retains exact probe boundaries and the original BLOCK copy provenance. Existing primary links remain there and in the preceding protocol; no broad research restart.
- Only the two **new container-alternative packet documents** were written and read back. No source/tests/boards/prior reports/specs were edited; no command execution, build, install, probe, commit, push or nested delegation. Author self-consistency review is not independent approval or behavioral acceptance.
