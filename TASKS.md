# TASKS

The owner-approved 1.0.0 scope is the current focused review flow plus basic single-line inline comments; all 70 roadmap items are not a completion quota. See [the scope decision](docs/reports/T-026-owner-scope-decision-20261202.md). Unbuilt feature tasks T-007–T-022 are explicitly post-1.0; T-023–T-027 harden, document, package and publish the included scope. Planning documents and bootstrap evidence do not satisfy test gates.

| ID | Phase | Task | Feature IDs | Slot | Branch | State | Depends on | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-000 | 0 | Acquire existing source and toolchain | none | 2 | feature/T-000-source | Verified | none | Clone original history; inspect clean status, manifest, licence and lockfile; install pinned audited dependencies. Preserve all user work. |
| T-001 | 0 | Strict host/webview foundation and contracts | none | 2 | feature/T-001-foundation | Verified | T-000 | Svelte webview activates; strict TS, lint, format, CSP and validated messages; GitService, RemoteProvider and v2 schema contracts merged. |
| T-002 | 0 | Four-layer test harness and CI | none | 10 | feature/T-002-harness | Verified | T-001 | Unit coverage 85% overall and 95% diff/staging/export; official host runner; Electron/browser artifacts; 3 OS and latest/min VS Code CI matrix. |
| T-028 | 1 | Amend reviewed Store/Git shared contracts | none | 2 | feature/T-028-contracts | Verified | T-001,T-002 | Trusted mutation context; strict document/submissions and typed activity schema; legacy anchor provenance; undo codes; side-specific cancellable Git reads. Preserve accepted envelopes/model/limits; no service implementation. |
| T-003 | 1 | Git repository detection and current review scope | 27 | 3 | feature/T-003-scopes | In test | T-001,T-002,T-028 | Detect the current Git workspace and produce correct changed-file data for the focused review flow in throwaway repos; preserve empty/root commit and malformed-URI cases. Advanced scope selection and multi-root support are post-1.0. |
| T-004 | 1 | Diff model and split/unified core | 1-3,6 | 4 | feature/T-004-diff-core | In progress | T-003 | Faithful current file tree/status/counts, split/unified rendering and line selection; parser fixtures at 95% coverage; independent current-product visual evidence. Syntax highlighting and other unbuilt diff depth are post-1.0. |
| T-005 | 1 | Versioned comment store and migration | 13 (inline persistence prerequisite) | 5 | feature/T-005-comments | Verified | T-001,T-002,T-028 | Preserve legacy data; atomic validated local storage; basic single-line comment persistence/reload; corruption never clears data. Advanced comment workflows are post-1.0. Verified for backend task only; feature 13 and its UI remain unverified pending T-006 integration. |
| T-006 | 1 | Integrate and verify the working vertical slice | 1-3,6,13,27 | 2 | feature/T-006-integration | In progress | T-003,T-004,T-005 | Integrate current diff and comment services; prove selected-line comment create/show/persist/reload plus loading/empty/error states in real VS Code. No reply/edit/undo/resolve UI is required for this release. |
| T-007 | 2 | Context, word diff and navigation | 7-9,12 | 4 | feature/T-007-diff-depth | Post-1.0 (owner-approved) | T-006 | Owner-approved post-1.0 feature work. |
| T-008 | 2 | Image/binary and large review rendering | 10,11 | 4 | feature/T-008-large-files | Post-1.0 (owner-approved) | T-007 | Owner-approved post-1.0 feature work; do not claim these capabilities unless independently implemented and tested. |
| T-009 | 2 | Range/file/general comments and composer | 14-16,18,19,23,24 | 5 | feature/T-009-composer | Post-1.0 (owner-approved) | T-006 | Owner-approved post-1.0 feature work. |
| T-010 | 2 | Comment list, summary and activity | 25,26 | 5 | feature/T-010-summary | Post-1.0 (owner-approved) | T-009 | Owner-approved post-1.0 feature work. |
| T-011 | 2 | File/hunk staging and discard | 29,30,32 | 3 | feature/T-011-hunks | Post-1.0 (owner-approved) | T-006 | Owner-approved post-1.0 feature work. |
| T-012 | 2 | Selected-line staging and unstaging | 31 | 3 | feature/T-012-lines | Post-1.0 (owner-approved) | T-011 | Owner-approved post-1.0 feature work. |
| T-013 | 2 | Commit history and per-commit review | 33-35 | 6 | feature/T-013-commits | Post-1.0 (owner-approved) | T-006 | Owner-approved post-1.0 feature work. |
| T-014 | 2 | Message editing and guarded push | 36,37 | 6 | feature/T-014-history | Post-1.0 (owner-approved) | T-013 | Owner-approved post-1.0 feature work. |
| T-015 | 3 | Remote adapters and authentication | 39,40,46 | 6 | feature/T-015-remotes | Post-1.0 (owner-approved) | T-014 | Owner-approved post-1.0 feature work. |
| T-016 | 3 | Description editing and safe sync | 41-45 | 6 | feature/T-016-description | Post-1.0 (owner-approved) | T-015 | Owner-approved post-1.0 feature work. |
| T-017 | 3 | Export formatters, filters and prompts | 47-55 | 7 | feature/T-017-export | Post-1.0 (owner-approved) | T-005,T-010 | Owner-approved post-1.0 feature work. |
| T-018 | 3 | Bridge ingestion and public commands | 56-58 | 7 | feature/T-018-bridge | Post-1.0 (owner-approved) | T-017 | Owner-approved post-1.0 feature work. |
| T-019 | 4 | Theme tokens, custom editor and motion | 63-66 | 8 | feature/T-019-themes | Post-1.0 (owner-approved) | T-006 | Owner-approved post-1.0 feature work. |
| T-020 | 4 | Onboarding, shortcuts, accessibility and settings | 67-70 | 8 | feature/T-020-experience | Post-1.0 (owner-approved) | T-019,T-010 | Owner-approved post-1.0 feature work; applicable accessibility/security checks for shipped flows remain required. |
| T-021 | 4 | Full tab and local browser viewer | 59,60,62 | 9 | feature/T-021-viewer | Post-1.0 (owner-approved) | T-018,T-019 | Owner-approved post-1.0 feature work. |
| T-022 | 4 | Self-contained static review export | 61 | 9 | feature/T-022-static | Post-1.0 (owner-approved) | T-021,T-017 | Owner-approved post-1.0 feature work. |
| T-023 | 5 | Independent regression, security and resilience | current scope | 10 | feature/T-023-regression | Backlog | T-002,T-003,T-004,T-005,T-006 | Full suite/coverage green, dependency/CSP/path audit, storage corruption and current-scope failure cases; file findings to owning slot. |
| T-024 | 5 | Real UI and quality passes | current scope | 11 | feature/T-024-live-ui | Backlog | T-023 | Record/review the current diff and inline-comment flows; verify supported performance, accessibility and beginner use. Real evidence required; separate owner visual-baseline approval is waived by the scope decision. |
| T-025 | 6 | Documentation and listing | current scope | 12 | feature/T-025-docs | Backlog | T-024 | Accurate README/quickstart/troubleshooting and real screenshots for shipped flows only; do not advertise post-1.0 features. |
| T-026 | 6 | Package 1.0.0 and clean-profile smoke | current scope | 12 | feature/T-026-package | In progress | T-025 | Version/changelog/manifest/privacy/licence checked; six-cell candidate checks pass; exact VSIX clean install completes current core/comment workflow; manager Go. |
| T-027 | 6 | Publish and verify release channels | all | 12 | feature/T-027-publish | Backlog | T-026 | Release credentials only in env/secrets; Marketplace/Open VSX 1.0.0 verified; v1.0.0 tag and GitHub release with VSIX/notes/images; marketplace install rechecked. |

## Task and branch authority

Only rows in this table are executable task IDs and branch names. Specialist plan labels such as C-01, X-01, V-01 and G-01 are checklists within their mapped board task, not extra parallel tasks. If a checklist needs an independent branch/review boundary, the manager first creates a separate row and reconciles ownership/dependencies here. Feature IDs in column 4 identify feature-build ownership; T-006 performs integration without claiming duplicate feature build ownership.

## Current task assignments

Manager owns this file, STATUS.md and FEATURES.md. Architect owns foundation fixes; independent reviewers and the live UI tester assess the committed candidate. The original source and task worktrees are recorded in STATUS.md; feature implementation waits for reviewed dependencies. The main checkout and origin history are preserved.

## Handoff and merge cycle

For each task: write acceptance/regression tests, demonstrate failure, implement, run named checks, conventional commit, independent code review, independent tester evidence, then merge. Testers file bugs and never patch feature code. Run the full suite on the integration base after merges. No feature is Verified without tester sign-off in STATUS.md.
