# Preserve-before-publish Store writes

## Authority and observed defect

The owner selected **Native safe-write redesign** on December 3, 2026, rather than change the release data-loss gate. This authorizes correcting the persistence protocol; it is not a waiver or feature acceptance. Engineering choices below are not represented as separate owner decisions.

Base: `80f573d63c4ec4a91398298b88569380ae59e564`. Existing `FilePersistence.commit` rechecks content and then calls destructive `rename(temp, review.json)`. A separate process can write between those operations. The previously observational test allowed success with `externalPreserved: false`.

The strengthened real-process regression now requires the exact external bytes at the active path, an explicit revision conflict, and unchanged recovery bytes for that synchronized race. `03-safe-write-process-suite-red-01` proves the defect before any production changes: 1 behavioral failure / 4 passes, pinned Node 24.22.3/npm 11.20.0, no input drift.

## Required result and non-goals

Keep schema-2 JSON, existing active/session/recovery/legacy paths, operation receipts, local-only state, the queue and cooperative lock, revocable host authority, and no silent recovery. Do not implement exports, a viewer, arbitrary file editing, automatic conflict merging, stale-lock stealing or a new database.

No successful Store publication may destroy a pre-existing destination. Any actual displaced file must retain its exact contents under a non-overwritten name; this includes contents written through an already-open handle. Never acknowledge a stale comment operation as accepted. Errors after candidate visibility remain explicitly uncertain, not false rollbacks.

An unrelated process can itself delete/truncate files it owns; this protocol must not claim to prevent that. In particular, this is protection against destructive Store operations, not a privilege boundary against a same-user process deliberately deleting retained transaction evidence.

## Native capability

Extend the existing packaged Node-API 8 retained-directory capability, without new dependencies or runtime subprocesses. Every new operation uses validated basenames relative to an identity-checked retained parent, never an absolute-path fallback. Validate NUL, separators, dot/dot-dot, alternate-stream syntax and bounds at the native boundary. Close handles on every outcome.

Required semantics are exclusive create, bounded no-follow read with identity, directory durability, and **move without replacing any existing destination**. Source substitution must never cause an unrelated file to be deleted: retain the moved entry and validate it after the move. A symlink/reparse substitution fails closed without following it.

- Linux: descriptor-relative `renameat2(..., RENAME_NOREPLACE)`.
- macOS: descriptor-relative `renameatx_np(..., RENAME_EXCL)`.
- Windows: open the source relative to the retained parent; `SetFileInformationByHandle(FileRenameInfo)` with `ReplaceIfExists = FALSE` and a retained target root.
- Unsupported native APIs, filesystems, targets or missing binaries fail closed. No `exists` + ordinary rename, link/unlink imitation, copy-and-delete, or retry-with-replace fallback.

The existing cleanup capability is not permission to delete retained originals. Generated candidates and owned locks retain their existing authorization/identity rules; retained preimages and transaction records are never automatically garbage-collected by this change.

## Transaction protocol

1. Under the existing exclusive Store lock, validate all inputs and stage, flush and close all candidate bytes. Before detaching any accepted file, exclusively create and durably persist a bounded, strictly validated transaction manifest containing only generated relative names, expected raw fingerprints/absence, candidate fingerprints and target roles. Unsupported/corrupt journals block writes and are preserved.
2. To replace an existing target, move its **actual** current entry to a unique retained preimage name using no-replace semantics. Flush the parent. Read the moved file without following links and compare its raw fingerprint to the expected bytes. A pre-move check alone is insufficient.
3. On mismatch, attempt to restore that exact retained entry only with another no-replace move. If a new external target already exists, preserve both versions and stop. For the original regression (no second external writer), restore the external bytes to the active path and return `revisionConflict`; do not modify recovery or emit an accepted operation.
4. Publish the staged candidate into the now-empty target using no-replace semantics. A destination created at any point wins; do not remove it, replace it, automatically retry the mutation, or acknowledge success. Keep all retained originals and unresolved evidence.
5. Apply the same protocol to recovery, archives, initial creation, migration and reconciliation. After any candidate becomes visible, a later error is uncertain unless the outcome has been positively established. Do not reset accepted in-memory state or operation receipts on an assumed rollback.
6. Acknowledge only after the final active/recovery pair, accepted receipt and directory durability are verified. Finalize the manifest with an exclusive append/rename record, not destructive overwriting. Retain preimages and transaction evidence; disk-full stops safely rather than pruning unknown or original content.

There is a bounded interval in which a target name can be absent, while the cooperative lock is held. This is a recoverable transaction, not a claim of a universal single-syscall compare-and-swap. A crash must never turn that gap into empty-store initialization or a legacy import. On reopen, a durable pending record blocks guessing. It may be retired without content mutation only if all expected old files are demonstrably unchanged and no detach happened; partial/candidate/unknown states require explicit recovery. Preserve the existing post-active/pre-recovery crash rejection. A complete verified candidate pair can be recognized only from validated durable transaction evidence and exact fingerprints.

## Tests and release gates

Keep the new strict final-window regression and all existing lock, interruption, batch, migration, archive, uncertainty and revoked-authority assertions. Add independently authored cases for initial-target creation races; recovery/archive replacement races; a second writer during restore; parent and leaf replacement; in-place writes through a retained preimage handle; native unsupported/errors; and process termination before/after every destructive-equivalent phase.

Real native filesystem tests must execute on Windows/macOS/Linux and in both official VS Code 1.90.0 and stable hosts. Native mocks or missing-method failures are not behavioral evidence. No skips, reduced coverage floors, raised timeouts or false-success recovery. Require independent source review, the complete six-cell matrix, clean-profile packaging and the remaining focused-release gates. The release remains **No-go** until those pass.

## Primary API references consulted

- Microsoft Learn: `FILE_RENAME_INFO` and `SetFileInformationByHandle` (RootDirectory and non-replacement semantics).
- Linux man-pages project: `rename(2)` / `renameat2`, `RENAME_NOREPLACE` and its filesystem support requirement.
- Apple open-source XNU: `bsd/sys/stdio.h` (`renameatx_np`, `RENAME_EXCL`).

Native source tests, not these references or this document, determine acceptance.
