# T-026 — 1.0.0 scope and release criteria

Date: 2026-12-02
Branch: `feature/T-026-package`
Base: `76da87d24d0bf140430555a9766b33ccda9e075b`
Status: **In progress** — scope criteria updated; no product acceptance or release Go.
Criteria commit: `60f8acf921afd4651d28a6d803ecd5f718e2b2fe` on `feature/T-026-package`.
T-005 status reconciliation commit: `b2ba038356a06bfa0f873c354b119b80336072c4`.

## Owner decision applied

1.0.0 targets the current Git-change review core (split/unified diff, changed-file tree, selected changed line) plus a working basic single-line inline-comment loop: create, show, persist locally, and reload after panel/extension restart. No new feature work beyond that completion is in scope. All 70 items remain tracked, but the count is not a release gate; unbuilt backlog is explicitly owner-approved post-1.0. Separate owner visual-baseline approval is waived. Real running-product UI evidence and all applicable quality/release gates remain.

The detailed controlling record is [T-026-owner-scope-decision-20261202.md](T-026-owner-scope-decision-20261202.md).

## Changed paths

- `AGENTS.md`
- `FEATURES.md`
- `PROJECT.md`
- `STATUS.md`
- `TASKS.md`
- `TESTING.md`
- `docs/plans/release.md`
- `docs/reports/T-002-harness-status-20261202.md`
- `docs/reports/T-005-backend-status-20261202.md`
- `docs/reports/T-026-owner-scope-decision-20261202.md`
- `docs/reports/execution-20261202-T-026-scope.md`

## Checks and evidence

- `git diff --check`: **PASS** after the current edits.
- Relative Markdown-link check across the current eleven documentation files: **PASS**.
- Independent documentation review round 1: **BLOCK**; findings covered stale task/test status, post-1.0 UI gates, owner baseline, conditional large-workload budgets and stale checkout/script claims. Those corrections were confirmed in round 2.
- Independent documentation review round 2: **BLOCK** on two additional `PROJECT.md` inconsistencies (stale T-002 status and unconditional loopback-server gate). Both are corrected; final independent re-review: **PASS**.
- Final independent review PASS applied to the scope criteria. Its SHA-256 manifest records the exact reviewed bytes before manager reconciliation of T-005 status: `AGENTS.md` `B88D109DFBCC45D21B27CD730C6FDFD6D47686F9B6F8DED810F2652D495EF52F`; `PROJECT.md` `2AD27989946F5CFB0D50F6719C3F73AC126C63BBBC5AF3C8C01965C23DDE0CF2`; `FEATURES.md` `4B9DA2E180E6E09812006F2F9B438625FF82C07B7ED2DB28CCDCC8FF0E7883C3`; `TASKS.md` `1316B93E0E23B7D09FE186E065AEF2AF3D7C6FADB309BE3831ACBAC930ACF498`; `TESTING.md` `5CB5A9B55CFFA60F4AE2A6DD77C196D6D6266F53CA29AB8E6DE6E15C7FE466FE`; `STATUS.md` `4345706058DEA7D70F4441C97A6C648C6066F3CC951A56B2246FAD645BC9C8E9`; `docs/plans/release.md` `7B9539DCD6B50EBDDDC53EF5E3D0563F53697C9F6623A9AEEB4E3194DC875858`; T-002 status `C15664DF600F8EA2C3F9043A6EFB372ECDCE08008B67026299A3FB4ADEBAD3B0`; owner decision `093A08D402638F09106BAF64CC3BA50177F4A1EACC08FECDA27AABAD2574BB62`. The report itself had reviewed pre-append hash `94AF76520EE39AE4D40D38B80F0CD8A2F6C546B97C98EA7CDB70287E8D73BFC3`. Later changes include whitespace-only cleanup and manager status reconciliation: T-005 backend task Verified and feature 13 now In progress, not Verified. No 1.0 scope criteria changed.
- T-005 board reconciliation: after reading the independent Slot 10 report and evidence JSON, T-005 is marked **Verified for backend task scope only**. Exact candidate `e0a54e9` passed six-cell CI; no feature ID is marked Verified, and T-005 remains not Done until merged. The new local status summary links the public run and labels the detailed tester report/artifact evidence as outside this checkout.
- Unit/build/UI tests: **not run for these documentation-only changes**. No product behavior is claimed Verified by this report.
- Current product evidence remains separate: T-005 backend task is independently Verified but its candidate is not integrated into the release branch and no feature/UI ID is accepted; T-003 stable Linux UI cell is canceled; T-006 full-unit candidate reported 739/741 passing. Root-only and full 14-case `scopes.test.ts` runs passed in isolation, but the full-suite timeout remains. The session-archive assertion separately reproduces as one selected failure because persisted bytes include `archivePreimage`; its source-vs-oracle resolution awaits independent Store review. Detailed T-003/T-006 records are outside this checkout. The current release decision remains **No-go** until the scope is independently tested and all applicable gates pass.

## Remaining work / concerns

- Complete and test the inline-comment UI path; fix retained suite failures without weakening assertions/timeouts; verify full coverage, security, accessibility, performance, six-cell CI, real VS Code UI and the exact clean-profile VSIX.
- Compare against the 0.1.3 listing and document any previously advertised capability absent from the release candidate; do not claim deferred features.
- This report's final status-record commit is separate from the scope criteria (`60f8acf`) and T-005 board reconciliation (`b2ba038`) commits. The branch is not merged, and release/publishing is not authorized until `STATUS.md` records Go.
