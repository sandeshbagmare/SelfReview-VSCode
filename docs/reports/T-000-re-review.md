# T-000 scoped re-review

Range: `9c1a41ad903002e4c7d85033067a8aff884b00c0..8903f0a` in `feature/T-000-source`.
Scope: original documentation findings and breakage introduced by their fix only. Product tests and implementation were not re-reviewed.

## Original finding verdicts

1. **ADDRESSED - missing canonical evidence and dependency register.** `DEPENDENCIES.md`, original acquisition logs/check summaries, UI probes/results, screenshots and recording are now tracked. Independently read all 23 artifact blobs from commit `8903f0a`: every byte count and SHA-256 matches `docs/reports/acquisition-artifact-manifest.json`. All relative targets in SKILLS and the UI feasibility report resolve. Scoped `.gitattributes` preserves the recorded bytes. Historical failed checks remain present, and no feature or release approval was introduced by these additions.

2. **NOT ADDRESSED completely - one current-state contradiction remains.** TASKS and TESTING now describe recovered source/committed foundation; STATUS aligns its slot state with the board; the ledger now records the successful minimum-runtime bootstrap. However, `STATUS.md:40` still says `Inherited foundation changes are uncommitted and not independently approved` in FOUND-001 while `STATUS.md:12` says they are committed as `7c5ed387f3143ca1d0f47649c4d591c1c98cea6d` and clean at handoff. This is the remaining instance of original finding 2. Replace FOUND-001's uncommitted/recovery wording with the committed candidate's pending boundary fixes and independent approval. Do not change the review gate.

## New breakage in fix diff

None found in the scoped documentation/evidence changes. `git diff --check 9c1a41a 8903f0a` exits 0. Source, product manifests/lockfile, licence, icon and build files are unchanged. The reviewed source-record worktree is clean.

Verdict: finding 1 closed; finish the one-line FOUND-001 reconciliation to close finding 2. No product or release sign-off.

Not checked: product tests, builds, network authentication and UI probes were not rerun; this re-review verifies preservation/linkage and current-state consistency only.

## Final targeted follow-up

Reviewed follow-up commit `326661efade330a01ca232b56c1ab32dd3f11d37`, which changes only the FOUND-001 row in STATUS.md. The row now records committed clean foundation checkpoint `7c5ed38` and keeps important validation findings pending architect fixes and independent review. The stale uncommitted/recovery claim is removed. The committed diff changes no other file, and `git diff --check 326661e^ 326661e` exits 0.

Original finding 2: **ADDRESSED**. Original finding 1 remains **ADDRESSED**, with the earlier independent 23-blob hash/link verification unchanged. No new breakage was found in this one-row fix.

Final acquisition-documentation verdict: **ready to merge**. This approves the acquisition documentation only; product acceptance, remaining validation fixes, independent testing and release readiness remain gated. No product checks were rerun and no source/board file was modified by this follow-up.
