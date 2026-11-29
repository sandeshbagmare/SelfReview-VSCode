# T-001: Strict host/webview foundation and contracts

Task authority: TASKS.md T-001 and docs/plans/architecture.md in this planning workspace. Parent specification is the owner-approved SelfReview1.0.0 master build plan. Read AGENTS.md and PROJECT.md.

## Acceptance criteria

Svelte webview activates; strict host and Svelte TypeScript, lint, format, CSP and validated messages; GitService, RemoteProvider, shared Result and v2 review/schema contracts ready for later tasks. No bundled model providers, provider API key commands or development-tool attribution. Keep marketplace identifier, MIT licence, icon, selfreview.open and provisional VSCode^1.90.0 floor. Exact dependency graph/lockfile and Node24 patch pinned, install/build/test scripts reproducible.

## Task boundary

This task recovers interrupted foundation code from original upstream commit2c0e2e369dfc0bc9d78abd0359483c34f8631165. It may replace active legacy panel with a validated non-writing Phase0 shell, but must make unavailable features explicit. Core diff/Git/comment implementation and migrations belong subsequent tasks; do not represent shell as completed features or a release candidate. Integration target is feature/selfreview-1.0.0, not Marketplace/main publication.

Shared runtime schemas and message parser must reject malformed/unknown/oversized data and unsafe paths, preserve canonical description and operation types, and never execute arbitrary webview payloads. One snapshot-bound getFilePatch(snapshotId,fileId) accessor plus diff.patch route is the manager-approved correction needed to connect Git snapshots to normalized parser inputs.

## Review and verification

Review actual committed diff and report, including build/package boundary and legacy data preservation. Independently assess spec compliance and task quality. Point out all Critical/Important issues and relevant deferred behaviors. Do not alter code or branch/index. Architect report carries executed test evidence; rerun only to investigate a concrete issue. No feature is Verified without later applicable independent product/UI/quality evidence.
