# T-003: Git repository detection and read scopes

Read planning AGENTS.md, TASKS.md T-003, docs/plans/git.md Task1 and architecture GitService section. Use reviewed src/shared/git.ts and diff.ts as exact contracts; request architect approval for additions. Dependency: reviewed foundation and T-002 harness.

## Deliverable

Implement actual repository/worktree discovery, branch/base metadata and immutable working/staged/commit/range/branch diff snapshots. Working means index-to-worktree plus nonignored untracked regular files, excludes staged changes. Root/unborn, detached, merge and empty commits need real throwaway-repository tests. Linked worktrees remain distinct; nested workspace roots deduplicate.

## Owned paths

src/git excluding commits and future patches subtrees; tests/unit/git/scopes*; tests/integration/git/scopes*; dedicated fixtures. No package/shared type/panel/App edits without handoff. New adapter implements canonical interface and snapshot-bound normalized patch accessor; staged/hunk mutation belongs later tasks and must fail explicitly until implemented.

## Boundaries and tests

Fixed argument arrays with shell:false, bounded process output/time/cancellation, actionable sanitized errors. Resolve refs to immutable OIDs before diff. Handle NUL-delimited names/rename records, Unicode/CRLF/no-final-newline/binary/untracked, option-looking names, traversal/symlink checks and captured file content. Never mutate real user workspaces; tests use temp Git repos. Retain immutable snapshot bytes and stale results. Test then code, record red/green. Full suite/strict/lint/build checks, independent review afterward.

Report at T-003-scopes-report.md, commit conventional changes on canonical task branch. No push/history rewrites.
