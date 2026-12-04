# Guarded lock bound: runtime checkpoint

2026-12-04. **The five new guarded lock-read cases pass after the one-line correction. The Store journal remains blocked and original five-second failures remain.**

## Verified correction scope

Separate test authoring and source review preceded canonical `04-journal-lock-budget-red-01`: **4 failed / 1 passed**, actual native execution, no input drift. Valid 36/0/1-byte owned-lock actions physically succeeded and preserved the data before failing the resource-bound assertions; the 37-byte negative received the old overbroad-read error. The different 36-byte token's typed denial and sticky revocation passed.

A separate implementer changed only the repeated mutation guard read limit, `MAX_DATA` to `36`, matching the existing `bindLock` maximum without excluding partial locks. Independent readback/review verified the effects hash `097d0c741ed4348b292c9de385bb0b4fb9ac0f40f4b3f0f003862b14e462b71b`, all other **332 canonical inputs unchanged**, and in-memory reversal matching the original hash. The unchanged five-case test is `1b511b453064148cfde12419e6358f477ae751375c57826b85a53130d8ec209c`. No check, exact identity/hash/token comparison, barrier, native operation or deadline was removed.

Fresh `04-journal-lock-budget-green-01` passes **5/5**, exit 0, no tracked-input drift, under pinned Node24.22.3/npm11.20.0, Windows/x64, forks, one worker/no file parallelism. The 37-byte case now executes the existing native EFBIG/read error and proves sticky revocation after external restoration. All five newly allocated roots in both RED and GREEN are retained; no old failed root is removed.

Native provenance is the explicitly selected CI distribution from run `47210238394`/artifact `15775494896`, normalized native source `5da7fe18…`, working source `59e66298…`, binary `eb32e4ad…`; no local compilation claim. This is Node/native guard execution, not packaged VS Code/Electron or whole-native acceptance.

## Subsequent gates: still failed

- `04-journal-functional-after-lock-bound-01`: **3 failed / 2 passed**. Every finding's full positive control now completes and passes its receipt/event/physical-journal assertions; all three scheduled tests nevertheless exceed their unchanged **5000-ms** deadlines. The two diagnostic health cases pass. Windows additionally rejects finding 4's actual ordinary-parent detach with **EPERM** before its required restore schedule. Neither that setup failure nor a timeout is semantic RED for findings 4–6.
- `04-journal-staging-isolated-after-lock-bound-01`: the single selected finding-5 test still times out at **5000 ms**, even without earlier timed-out cases overlapping it. All its original assertions remain. Its separate control completes in about **3.08 s**, then the scheduled case genuinely loads revision zero, reaches staging, completes/flushes/closes the external recovery edit, resumes and reaches active detachment before the deadline. Its final result/snapshot assertions are not reached. The other four tests are merely deselected for this diagnostic, not skipped from any acceptance gate.
- Existing trace analyzer reports **13,700** monotonic records, no unmatched settlements/overlapping same boundaries. Control native-wrapper interval union is **2596.7423 ms** of a **3080.5049-ms** writer span. **919** named reads total **1428.2207 ms**: 549 at bound 36 use 295.6194 ms; 147 at 65,536 use 386.8903 ms; 60 at 16 MiB use 290.2851 ms; the rest have smaller known-size bounds. Wrapper wall time includes observers/scheduling and is not isolated allocation/CPU cost or a performance pass. The scheduled writer is unfinished at process termination.

No unchanged full-matrix rerun, assertion change, raised timeout, optimistic attestation, source-finalization, Store activation or release action follows. Functional review findings 2–6, 55 old fixture/interface type diagnostics, original native/Store data-loss tests and the full product/platform gates remain open. At this checkpoint one tester is authoring additional focused real-native regressions and one source-only allocation assessment is active; no further production file is released. New focused tests do not supersede the original broader tests or their budgets.

## Evidence locations

The journal candidate is dirty/unaccepted in `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-006-journal-20261204`, registered branch `feature/T-030-store-journal-20261204`, dependency HEAD `1b83eb3`. Test/implementation/review handoffs remain under that worktree's `docs/reports/T-030-lock-read-budget-*`; they are not represented as committed files of this checkout.

Canonical run receipts/full stdout/stderr and before/after manifests: `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/<run-name>/`. The folder date is historical; actual run stamps are December 4. The external `execution-20261204/T030-lock-read-cost/guard-correction-readback.{cjs,json}` preserves the readback result and notes the preceding failed shell-inline reversal diagnostic. Post-bound trace summaries and asserted bound grouping are under `execution-20261204/T030-D1-case6-20261204/{after-lock-bound-staging-isolated,read-limits-after-lock-bound}.json`. These are local archive paths, not portable repository artifact links.

Release stays **No-go**; no scoped feature is newly Verified. This checkpoint accepts only the independently authored/reviewed narrow guard-bound correction, not a complete journal fix or deadline pass.
