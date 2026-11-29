# T-005: Versioned comment store and migration

Read planning AGENTS.md, TASKS.md T-005, docs/plans/comments.md C-01/C-02 and canonical architecture transaction/migration sections. Exact runtime schema/operation types belong to reviewed foundation. Dependency: foundation and T-002 harness reviewed.

## Deliverable and ownership

Implement src/store/ReviewStore.ts, persistence.ts, migrations.ts and operations subtree with dedicated tests/unit/store and tests/integration/store fixtures. Do not change shared schema/contracts, panel, App or another task's tests without architect handoff. Foundation owns schema.ts; consume it. UI comment composer is T009 and integration T006; backend comment functionality must be real and independently testable now.

## Required behavior

Atomic serialized bounded version2 storage at .selfreview/review.json, six severities, stable replies/edit/delete/undo/resolve/reopen. Enforce session identity/revision CAS, strict operation validation, durable receipts and collision/idempotent replay rules from architecture. Never clear corruption or unknown schemas. Preserve rejected bytes and last-good copy. No writes until load completes; no automatic commands from file content.

Migrate only absent review.json from validated original version1 comments.json; original file untouched. Preserve IDs/names/text/times/paths/status and map old categories to tags plus minor priority exactly as architecture says. Preserve wontfix history. Invalid/future source blocks safely.

Test red/green first, failed-write/interrupted-save/race/duplicate-receipt/idempotency/reload/unknown-keys/hostile-path/size-limit cases, independent temp folders only. Full suite/lint/strict/build checks.

Report at T-005-comments-report.md, commit on canonical task branch. No push or user-data writes.

## Carried review observation

T-001 independent review Minor3: activity permits empty event kind and untyped/unresolved entity references. Define and test meaningful activity/event/reference semantics during store operations, including references to deleted historical entities and undo tombstones, with architect-approved schema changes. Preserve history rather than blindly requiring all historical IDs to remain live. See T-001-independent-review.md.
