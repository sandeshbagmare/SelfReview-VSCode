# TASKS

The original source history and canonical T-000/T-001 task branches are available. The foundation is independently reviewed, two-version UI smoke-tested and integrated; T-002 is implementing the reproducible harness before feature tasks. All 70 features remain in scope. Planning documents and bootstrap evidence do not satisfy feature verification gates.

| ID | Phase | Task | Feature IDs | Slot | Branch | State | Depends on | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-000 | 0 | Acquire existing source and toolchain | none | 2 | feature/T-000-source | Verified | none | Clone original history; inspect clean status, manifest, licence and lockfile; install pinned audited dependencies. Preserve all user work. |
| T-001 | 0 | Strict host/webview foundation and contracts | none | 2 | feature/T-001-foundation | Verified | T-000 | Svelte webview activates; strict TS, lint, format, CSP and validated messages; GitService, RemoteProvider and v2 schema contracts merged. |
| T-002 | 0 | Four-layer test harness and CI | none | 10 | feature/T-002-harness | In progress | T-001 | Unit coverage 85% overall and 95% diff/staging/export; official host runner; Electron/browser artifacts; 3 OS and latest/min VS Code CI matrix. |
| T-003 | 1 | Git repository detection and review scopes | 27,28,38 | 3 | feature/T-003-scopes | Backlog | T-001,T-002 | Working/staged/commit/range/branch scopes match Git in throwaway repos, including empty HEAD, unicode, worktrees and multi-root isolation. |
| T-004 | 1 | Diff model and split/unified core | 1-6 | 4 | feature/T-004-diff-core | Backlog | T-003 | Faithful file cards/tree/status/counts, line selection, native theme syntax tokens; parser fixtures at 95% coverage; independent visual evidence. |
| T-005 | 1 | Versioned comment store and migration | 13,17,20-22 | 5 | feature/T-005-comments | Backlog | T-001,T-002 | Preserve legacy comments; atomic validated revisioned storage; six severities, replies, edit/delete undo and resolution; corruption never clears data. |
| T-006 | 1 | Integrate and verify the working vertical slice | none | 2 | feature/T-006-integration | Backlog | T-003,T-004,T-005 | Integrate scoped diff and comment services; prove working review, comment/reply/edit/undo/resolve/reopen, persisted restart and loading/empty/error states in real VS Code. Feature build ownership remains with T-003–T-005. |
| T-007 | 2 | Context, word diff and navigation | 7-9,12 | 4 | feature/T-007-diff-depth | Backlog | T-006 | Expand up/down/all without duplicates; exact word spans; next/previous changes/comments; whitespace and wrap toggles reflect actual diff. |
| T-008 | 2 | Image/binary and large review rendering | 10,11 | 4 | feature/T-008-large-files | Backlog | T-007 | Safe before/after images and binary placeholder; virtualized 5,000-line/300-file review opens under 2 seconds and scrolls at 60 fps, measured. |
| T-009 | 2 | Range/file/general comments and composer | 14-16,18,19,23,24 | 5 | feature/T-009-composer | Backlog | T-006 | Drag range anchors, tags/severity filter, safe Markdown preview, validated suggested changes, keyboard submit and cancellation confirmation. |
| T-010 | 2 | Comment list, summary and activity | 25,26 | 5 | feature/T-010-summary | Backlog | T-009 | Group/filter/jump targets correct anchor; severity/status counts, stacked summary and timeline synchronize with inline threads. |
| T-011 | 2 | File/hunk staging and discard | 29,30,32 | 3 | feature/T-011-hunks | Backlog | T-006 | Check patches before applying; reject stale snapshots; exact index/worktree for add/delete/rename/CRLF/no-newline; discard confirms. |
| T-012 | 2 | Selected-line staging and unstaging | 31 | 3 | feature/T-012-lines | Backlog | T-011 | Pure patch maths at 95%; partial replacements, selected deletions, adjacent hunks and file lifecycle preserve unrelated changes. |
| T-013 | 2 | Commit history and per-commit review | 33-35 | 6 | feature/T-013-commits | Backlog | T-006 | Branch commit badge/list includes author/date/file count; stepping handles root/merge/empty commits; hash copy and diffs match Git. |
| T-014 | 2 | Message editing and guarded push | 36,37 | 6 | feature/T-014-history | Backlog | T-013 | Backup before amend/reword; confirmations and recovery; local bare remote verifies messages; force-with-lease rejects stale remote. |
| T-015 | 3 | Remote adapters and authentication | 39,40,46 | 6 | feature/T-015-remotes | Backlog | T-014 | GitHub/Bitbucket full, GitLab adapter; PR link/state/reviewers; VS Code auth/SecretStorage; fixture and mock-server pagination/offline/expired-token tests. |
| T-016 | 3 | Description editing and safe sync | 41-45 | 6 | feature/T-016-description | Backlog | T-015 | Templates/live Markdown preview; explicit pull/push; track base revision; local/base/remote conflict view; racing changes never overwritten. |
| T-017 | 3 | Export formatters, filters and prompts | 47-55 | 7 | feature/T-017-export | Backlog | T-005,T-010 | Markdown/XML/JSON/HTML/text/CSV valid; hostile escaping and CSV formula checks; all filters/templates/overrides; formatter coverage 95%. |
| T-018 | 3 | Bridge ingestion and public commands | 56-58 | 7 | feature/T-018-bridge | Backlog | T-017 | Stable watched review file, safe revision conflicts; untrusted schema/path validation; live replies/resolutions; list/reply/resolve/stage/copy commands. |
| T-019 | 4 | Theme tokens, custom editor and motion | 63-66 | 8 | feature/T-019-themes | Backlog | T-006 | Six built-ins, validated custom JSON roundtrip, all colours tokenized; pickers; JS/CSS animations obey OS/app reduced motion; screenshots per theme. |
| T-020 | 4 | Onboarding, shortcuts, accessibility and settings | 67-70 | 8 | feature/T-020-experience | Backlog | T-019,T-010 | Safe sample walkthrough, keyboard-only complete review/cheatsheet, localisation table, no telemetry; axe/manual reader/contrast evidence. |
| T-021 | 4 | Full tab and local browser viewer | 59,60,62 | 9 | feature/T-021-viewer | Backlog | T-018,T-019 | Same Svelte UI; loopback/random token/copy link; enforced read-only; origin/Host/traversal tests; clean lifecycle/root isolation and recording. |
| T-022 | 4 | Self-contained static review export | 61 | 9 | feature/T-022-static | Backlog | T-021,T-017 | Single HTML works offline, no network/secrets/write path; hostile closing-script/source/comment payloads escaped; theme/image fixtures render. |
| T-023 | 5 | Independent regression, security and resilience | all | 10 | feature/T-023-regression | Backlog | T-002,T-008,T-012,T-014,T-016,T-018,T-020,T-022 | Full suites/coverage green, dependency/CSP/path audit, corruption/missing-git/no-remote/offline/expired-token cases; file findings to owning slot. |
| T-024 | 5 | Real UI, reference comparison and quality passes | all | 11 | feature/T-024-live-ui | Backlog | T-023 | All 12 flows recorded and reviewed; reference light/dark comparisons; human baseline approval; performance, accessibility and beginner evidence. |
| T-025 | 6 | Illustrated docs, demos and listing | all | 12 | feature/T-025-docs | Backlog | T-024 | README tour/quickstart, feature docs, troubleshooting, actual screenshots and 5 regenerated short demos; at least 6 gallery images and alt text. |
| T-026 | 6 | Package 1.0.0 and clean-profile smoke | all | 12 | feature/T-026-package | Backlog | T-025 | Version/changelog/manifest/privacy/licence checked; release branch pipeline 3 OS green; VSIX clean install and onboarding evidence; manager Go. |
| T-027 | 6 | Publish and verify release channels | all | 12 | feature/T-027-publish | Backlog | T-026 | Release credentials only in env/secrets; Marketplace/Open VSX 1.0.0 verified; v1.0.0 tag and GitHub release with VSIX/notes/images; marketplace install rechecked. |

## Task and branch authority

Only rows in this table are executable task IDs and branch names. Specialist plan labels such as C-01, X-01, V-01 and G-01 are checklists within their mapped board task, not extra parallel tasks. If a checklist needs an independent branch/review boundary, the manager first creates a separate row and reconciles ownership/dependencies here. Feature IDs in column 4 identify feature-build ownership; T-006 performs integration without claiming duplicate feature build ownership.

## Current task assignments

Manager owns this file, STATUS.md and FEATURES.md. Architect owns foundation fixes; independent reviewers and the live UI tester assess the committed candidate. The original source and task worktrees are recorded in STATUS.md; feature implementation waits for reviewed dependencies. The main checkout and origin history are preserved.

## Handoff and merge cycle

For each task: write acceptance/regression tests, demonstrate failure, implement, run named checks, conventional commit, independent code review, independent tester evidence, then merge. Testers file bugs and never patch feature code. Run the full suite on the integration base after merges. No feature is Verified without tester sign-off in STATUS.md.
