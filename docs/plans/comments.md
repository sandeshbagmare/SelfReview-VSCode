# Comments and Review Implementation Plan

> **For agentic workers:** Use subagent-driven-development or executing-plans to implement this plan task by task. Checkboxes describe future work, not completed tests.

**Goal:** Deliver features 13–26: durable, severity-tagged review threads at review, file and line-range locations, with safe Markdown, undo, suggestions, navigation and summaries.

**Architecture:** The extension-host `ReviewStore` owns session data and serializes every mutation. Svelte renders derived thread views and sends validated commands; it never edits JSON or trusts a caller-provided identity. The diff surface owns line geometry, the Git service owns code changes, and this slot owns comments and their presentation.

**Tech Stack:** Strict TypeScript, Svelte, VS Code webview messages, Vitest, the official extension-host test runner, and Playwright for real VS Code/browser flows. Exact dependency versions and scripts are selected in foundations and pinned before implementation.

**Spec:** Owner's *SelfReview 1.0.0 Rework: Master Build Plan*, sections 6B, 8, 10, 13 and 15; canonical contracts in [architecture.md](architecture.md); repository rules in [AGENTS.md](../../AGENTS.md).

## Global constraints

- Keep `SandeshBagmare.selfreview`, MIT, Svelte, local-only sharing and zero telemetry collection.
- No bundled model provider or provider-key configuration. The badge `Agent reply` describes an incoming reply's source, not development attribution.
- All user-facing strings use the localisation table. All component colours use CSS variables supplied by the theme system.
- Use six severities exactly: `blocker`, `major`, `minor`, `nit`, `suggestion`, `question`. Categories are independent: `bug`, `security`, `performance`, `style`, `test`, `docs`.
- Pure/store code requires unit coverage; extension-host integration and real UI evidence are mandatory. Overall line coverage is at least 85%; no feature is Verified before independent tester sign-off and screenshots.
- Thread cards follow the GitHub diff placement and Bitbucket severity treatment from section 13. The visual gate requires real reference screenshots and owner-approved comparison baselines.
- The current directory is planning drafts, not a source clone. No implementation, branch, build, test or screenshot is claimed by this document. Merge foundations contracts into the recovered source before starting the steps below.

## Review focus

1. UI and bridge writes race: reject stale revisions, deduplicate retried operations and preserve both writers' data; exercised by C-02.
2. A file changes after anchoring: show an outdated or unmapped thread and refuse stale suggestion writes; exercised by C-03 and C-06.
3. A root deletion includes replies: one undo restores the complete original thread without overwriting later edits; exercised by C-02.
4. Hostile Markdown and suggested code contain executable-looking text: render as data without scripts, remote image fetches or command links; exercised by C-05 and C-06.
5. Existing comments use category-like severities and `wontfix`: preserve text, identities and original files; migrate without inventing importance; exercised by C-01.

## Board mapping and file ownership

C-01 through C-07 are implementation checklists grouped under the manager-owned board tasks, not separate tasks or branches. Use only the board branch: C-01/C-02 -> T-005, C-03/C-04/C-05/C-06 -> T-009, C-07 -> T-010. When acceptance or review boundaries require a task split, the manager updates TASKS.md before work starts.

## File ownership and dependencies

| Path | Owner | Responsibility |
| --- | --- | --- |
| `src/shared/review.ts` | Slot 2 | Canonical versioned DTOs, anchors, severity, tags and errors; contract changes merge first |
| `src/store/schema.ts` | Slot 2 in T-001 | Shared runtime schema contract and validator only; interfaces merge before feature work |
| `src/store/migrations.ts`, `src/store/ReviewStore.ts` | Slot 5 in T-005 | Non-destructive legacy migration, atomic persistence and serialized revision/deduplication boundary |
| `src/store/commentOperations.ts` | Slot 5 | Pure comment mutations and their inverse records |
| `src/store/commentQueries.ts` | Slot 5 | Filtering, grouping, severity/status summaries and thread indexes |
| `src/commands/comments.ts` | Slot 5 | Validated host commands and author/time/ID assignment |
| `src/commands/applySuggestion.ts` | Slot 3 | Preimage-checked, undoable working-file edits; no implicit staging |
| `src/shared/messages.ts` | Slot 2 | Request/response envelope and validation, extended with these operations before UI work |
| `webview/app/comments/{CommentThread,CommentComposer,CommentMessage,CommentFilters,CommentList,ReviewSummary,SuggestionBlock}.svelte` | Slot 5 | Thread, composer, filter/list, summary and suggestion presentation |
| `webview/app/comments/{markdown,suggestions,viewModel}.ts` | Slot 5 | Safe Markdown tokens, suggestion fences and derived view state |
| `webview/app/diff/` | Slot 4 | Gutter and range selection; full-width thread insertion points; reveal/focus geometry |
| `webview/styles/comments.css` | Slot 5 | Layout using shared theme tokens; no literal component colours |
| `webview/app/i18n/en.ts` | Slot 8 | Shared localisation table; Slot 5 supplies required keys in its report |
| `tests/unit/comments/`, `tests/integration/comments.test.ts` | Slot 10 | Independent tests for store and host behavior; slot never patches feature implementation |
| `tests/ui/comments.spec.ts`, `tests/ui/artifacts/` | Slot 11 | Real UI recordings, screenshots, keyboard and theme comparisons |

Test file paths are reserved for tester slots. Slot 5 sends a failing reproduction and proposed assertion to those slots before implementing a fix; testers write the test and send the failure evidence back. Slot 5 may run and inspect the tests, but cannot certify its own feature. Shared files are edited by their owner only, avoiding concurrent writes.

## Canonical data and command contract

`ReviewSession` uses `schemaVersion: 2` and an increasing `revision`. Active data lives at `.selfreview/review.json`; inactive sessions live at `.selfreview/sessions/<uuid>.json`. The active file is also the bridge surface; there is no second competing comment store. The architecture plan owns the complete schema and allowed external deltas.

```ts
type Severity = 'blocker' | 'major' | 'minor' | 'nit' | 'suggestion' | 'question';
type CommentTag = 'bug' | 'security' | 'performance' | 'style' | 'test' | 'docs';
type ThreadStatus = 'open' | 'resolved';
type ReviewAnchor =
  | { kind: 'review' }
  | { kind: 'file'; path: string }
  | {
      kind: 'range'; path: string; side: 'old' | 'new';
      startLine: number; endLine: number;
      snapshotId?: string; blobOid?: string; contextHash: string;
      mapping: 'current' | 'outdated' | 'unmapped';
    };
```

Paths are repository-relative, validated by the host against the chosen repository/worktree, and never taken as shell arguments without the Git service's path boundary. Lines are one-based, inclusive safe integers, with `startLine <= endLine`; a single-line thread has equal endpoints. Selection never crosses files, sides or snapshots. Binary files permit file comments; they do not produce invented line anchors.

`ReviewThread` contains `id`, `anchor`, `severity`, unique `tags`, `status`, optional `promptOverride`, ordered `comments`, `createdAt` and `updatedAt`. `ReviewComment` contains `id`, `author: { id, displayName, kind: 'user' | 'agent' }`, `body`, `createdAt` and optional `updatedAt`. The first message is the root; following messages are replies in append order. Thread severity/tags apply to the whole thread and are displayed consistently on its replies; replies are not separately counted as findings.

Host-created entity IDs are UUIDs and timestamps are UTC ISO strings. The host supplies identity, clock and ID generator as injected dependencies. Incoming bridge messages are assigned `kind: 'agent'` by ingestion; caller-provided claims cannot turn them into local-user messages. No remote avatar request occurs: avatar circles use escaped initials.

```ts
type CommentOperation =
  | { type: 'thread.add'; anchor: ReviewAnchor; severity: Severity;
      tags: CommentTag[]; body: string; promptOverride?: string }
  | { type: 'thread.update'; threadId: string; severity?: Severity;
      tags?: CommentTag[]; promptOverride?: string | null }
  | { type: 'comment.reply'; threadId: string; body: string }
  | { type: 'comment.edit'; threadId: string; commentId: string; body: string }
  | { type: 'comment.delete'; threadId: string; commentId: string }
  | { type: 'thread.setStatus'; threadId: string; status: ThreadStatus }
  | { type: 'review.undo'; targetOperationId: string };
```

`CommentOperation` forms part of the architecture's `ReviewOperation` union. The sole write boundary is:

```ts
ReviewStore.apply({
  operationId, sessionId, expectedRevision, operation,
}): Promise<Result<{ session: ReviewSession; revision: number }>>
```

Operation IDs deduplicate retries within the host's session lifecycle. A stale revision returns `revisionConflict` and the current snapshot; the composer retains its draft and asks the user to retry against refreshed state. Success is acknowledged after durable persistence, then broadcast to all views. Save failures leave the last committed snapshot unchanged, retain the draft and expose Retry. New/reply/edit content must contain at least one non-whitespace character; preserve the submitted Markdown rather than trimming meaningful indentation.

Architecture limits are enforced before reads/parsing/writes: body 64 KiB UTF-8, prompt override 16 KiB, title 256 Unicode code points, description 1 MiB, review file 16 MiB, 10,000 threads and 100,000 comments. No silent truncation. `sizeLimit` explains which limit was exceeded and offers export/archive or shorter text. No unknown future schema is overwritten.

The local outputs below live beside their implementation rather than adding another persisted schema:

- `CommentMutationContext` contains `author: ReviewComment['author']`, `now: string`, `operationId: string`, an injected `createId(): string`, and host-owned inverse records indexed by operation ID. `CommentMutation` contains `session: ReviewSession`, `activity: ReviewSession['activity'][number]` and optional `inverse: CommentInverse`. `CommentInverse` is a discriminated record holding the full pre-mutation entity, its original position and an entity fingerprint of the expected post-mutation state. It is transient host data, never serialized into a webview command.
- `SafeMarkdownNode` is a discriminated union of text, paragraph, emphasis, strong, unordered/ordered list, list item, blockquote, inline code, fenced code, safe HTTP(S) link and line break. Text/code nodes contain strings; container nodes contain child nodes; links contain a validated href and text children. Raw-HTML, script, iframe and remote-image nodes do not exist. Fenced code carries its literal source and optional language label, never executable behavior.
- `ParsedSuggestion` contains `index: number`, `replacement: string`, `sourceStart: number` and `sourceEnd: number`. Index is zero-based fence order within the stored message. Source offsets use JavaScript string offsets and identify the complete original fence; destination range comes exclusively from the thread anchor.
- `ThreadFilter` contains readonly arrays `severities: Severity[]`, `statuses: ThreadStatus[]`, `paths: string[]` and `tags: CommentTag[]`. `ThreadGroup` contains a stable `key: string`, localisable `label: string`, and `threads: readonly ReviewThread[]`.
- `ReviewSummary` contains `total: number`, `open: number`, `resolved: number`, and `bySeverity: Record<Severity, { total: number; open: number; resolved: number }>`. For an empty review, every number is zero and all six severity keys remain present.

## C-01: Validate and preserve comment data (T-005 schema and migration)

Dependencies: recovered repository, foundations build/test scripts, canonical schema merged. Branch: `feature/T-005-comments`. Slot 2 owns the schema contract and runtime validator from T-001; Slot 5 implements the comment store, operations and legacy migration on board task T-005.

- [ ] Slot 10 writes `tests/unit/comments/schema.test.ts` cases that accept all six severities and six independent tags, reject unknown severities, duplicate tags, invalid paths, zero/reversed/fractional line ranges, duplicate entity IDs, empty message arrays and exceeded UTF-8 limits. Assert a 64 KiB body is accepted and the first extra byte is rejected.
- [ ] Run the focused suite and save the expected initial failures in the task report.
- [ ] Add the canonical comment DTO validation in `src/store/schema.ts` through Slot 2; errors identify the field and action without echoing entire private content.
- [ ] Slot 10 adds `tests/unit/comments/migration.test.ts` against real legacy fixtures recovered from source. Observed old envelope is `{version: 1, threads: CommentThread[]}`. Old anchors contain `filePath`, `side`, `lineNumber`, `contextHash` and `commitHash`; old messages contain `id`, `author`, `body` and `createdAt`.
- [ ] Migration maps `bug/security/perf/style` to tags `bug/security/performance/style`, with severity `minor`; `info` or absent priority becomes `minor` with no tag. It does not guess a blocker/major importance. `wontfix` becomes `resolved` with a revision-1 `legacy.statusPreserved` marker using host migration time and the exact migration system actor. Preserve message/thread IDs, order, exact author text, raw bodies, original message times, paths, side and context; `lineNumber` becomes equal positive range endpoints. Preserve `commitHash` only as opaque migration-only `legacyCommitHash`, including empty text and at most 256 UTF-8 bytes, never as a snapshot/blob identity or Git argument. Assign host UUID author IDs consistently per exact `(kind,displayName)` pair. Valid unresolved anchors start `unmapped`; malformed required path/side/positive line, unknown source/schema or over-limit data block the whole import with original bytes retained, without inventing line 1/general anchors or dropping records. Only an actual `origin: ai` root becomes `kind: agent`; all replies and human-origin roots remain `kind: user`. Pin this rule with fixtures.
- [ ] Migration runs only when the new active file is absent. Validate the whole result and write atomically; retain `comments.json` untouched. Invalid/corrupt legacy data or unknown versions stop migration with a recovery message, never an empty replacement. If both old and new files exist, use the validated new file and leave old data unchanged.
- [ ] Run the focused unit suites and extension-host cases for first activation, corrupted storage, restart and migration idempotence. A pass must assert file bytes and thread content, not just a success return.
- [ ] Commit only owned paths with `feat: preserve versioned review comments`; send report to Slot 10 and the manager for independent review.

## C-02: Durable operations, threads and undo (T-005 operations)

Dependencies: C-01 and `ReviewStore.apply`. Board branch: `feature/T-005-comments`; C-02 is a checklist subdivision, not a separate branch.

- [ ] Slot 10 writes `tests/unit/comments/operations.test.ts` for root creation, append-only reply order, edits with stable IDs/createdAt and changed updatedAt, status reopen, metadata updates, reply deletion, root deletion and undo. Unknown thread/comment IDs must fail without writing or incrementing revision. An already-applied operation ID returns the same result without a second comment/activity entry.
- [ ] Include race tests: two writers start at revision N; first succeeds to N+1, second gets `revisionConflict`; rebasing the second mutation yields both results. Simulate write failure and assert no acknowledged in-memory mutation survives.
- [ ] Implement `applyCommentOperation(session: ReviewSession, operation: CommentOperation, context: CommentMutationContext): Result<CommentMutation>` in `src/store/commentOperations.ts`. `context` supplies resolved local author, generated IDs and time. `CommentMutation` returns the next immutable session, an activity entry and an optional inverse record; persistence remains the store owner's responsibility.
- [ ] Delete of the root message removes its whole thread atomically after UI confirmation. The inverse retains the **complete** original thread, all replies, metadata and original list position. Delete of a reply removes only that reply. Undo of edit retains the prior body and edited state. Undo of resolve/reopen retains the prior status. These records stay in the host for the open session and are never trusted from a webview/bridge payload.
- [ ] Undo accepts unrelated intervening changes but refuses to overwrite a changed/deleted/reused target entity. `undoConflict` keeps current data and offers inspection. A root-restore collision or reply-parent deletion cannot silently replace data. After host restart, unavailable undo returns a clear `undoUnavailable`, never a manufactured inverse.
- [ ] Wire host commands in `src/commands/comments.ts` to the same store boundary used by the bridge. Record comment-added/replied/edited/deleted/resolved/reopened activity in the same transaction. Do not add a second mutation path.
- [ ] Run unit and extension-host `tests/integration/comments.test.ts` with two webview clients, a watcher delta, injected failed atomic write and reload. Capture exact commands/output in report; commit as `feat: support review threads and undo` only after checks pass.

## C-03: Anchors, gutter composer and thread placement (T-009 features 14–16)

Dependencies: C-02 and Slot 4's stable diff row/anchor/reveal contract. Branch: `feature/T-009-composer`.

- [ ] Agree `onCommentAnchor(anchor: ReviewAnchor)` and `revealThread(threadId: string): Promise<void>` with Slot 4. The latter opens collapsed files/context, scrolls the virtualized row into view, and focuses the thread heading. Geometry belongs to Slot 4; stable thread IDs and the target anchor belong to Slot 5.
- [ ] Slot 10 writes `tests/unit/comments/anchors.test.ts`: single line, inclusive dragged range in either direction, old-side deleted line, new-side added line, unchanged context, zero-length files, binary file, renamed path, unicode path and snapshot change. Cross-side/cross-file drags produce no command. A hidden or stale row cannot be silently reassigned to its new line number.
- [ ] Add keyboard-focusable gutter plus controls labelled with path, side and line. Dragging the gutter normalizes the range; Shift+keyboard selection supports the same anchor. File comments start from the file header menu; general comments start from Overview and the Comments list. These use file/review anchors and never fake line 0.
- [ ] Place a line/range thread directly below the last anchored row in a full-width diff row spanning both split columns. File threads follow the file header; review threads appear in the review-level section. Multiple threads at one anchor retain creation order with ID as tie-break. Collapsing a file never deletes its threads or drafts.
- [ ] Mount `CommentComposer.svelte` as the specified card: Write/Preview tabs, small Markdown toolbar, severity dropdown, tag picker, optional prompt override, Cancel and Comment. Default severity is `minor`, with empty tags; it resets for a new independent comment. Reply mode inherits the thread severity/tags. Empty/whitespace-only content disables Comment. Ctrl/Cmd+Enter submits; pending writes disable duplicate submission; Escape/Cancel with a nonempty dirty draft requests discard confirmation.
- [ ] Preserve drafts across view switches, refresh/conflict and rejected writes; key them by session plus anchor/thread and keep them in webview state, not persisted review messages. Recover focus to the originating plus/file/general action after cancel or successful submit. Announce success/error through a polite live region.
- [ ] Slot 11 records a real VS Code flow in split and unified mode, including deleted-side and range threads, reload persistence, virtualized jump and keyboard-only composition. Inspect screenshots `comment-composer-{light,dark}.png` and `comment-anchors-{split,unified}.png`; log visual differences against references. Commit as `feat: add anchored review comments` after independent evidence is attached.

## C-04: Thread presentation, replies and actions (T-009 presentation)

Dependencies: C-03 and Slot 8 theme/localisation contracts. Branch: `feature/T-009-composer`.

- [ ] Slot 10 writes `tests/unit/comments/viewModel.test.ts` to assert root/reply order, edited-label conditions, stable keys, safe initials and relative-time formatting through injected locale/clock. Incoming replies display exactly `Agent reply`; local comments do not acquire that badge by their body or author text.
- [ ] Render `CommentThread.svelte` as a full-width card with a left severity accent. Messages show initials, escaped author, relative time, edited label, severity pill with icon and tag chips, then Markdown. Replies indent with a thin connector. Actions Reply, Edit, Delete, Copy link and Resolve appear on pointer hover **and focus within**, with text accessible names; keyboard users must reach every action.
- [ ] Use token-based severity mapping: blocker strong red, major orange, minor yellow, nit grey, suggestion blue, question purple. Include labels/icons so meaning survives high contrast and colour blindness. Thread metadata controls allow changing severity and the six tags through `thread.update`.
- [ ] Edit reuses the composer and retains the draft until durable acknowledgement. Root deletion confirmation explicitly mentions all replies; reply deletion confirms that reply only. A non-blocking Undo action targets the returned operation ID. Copy link uses an internal session/thread identifier and the host's reveal route; it cannot become an arbitrary command URI.
- [ ] Resolve collapses to one line reading `Resolved` with a Show control; Show reveals the preserved discussion and a Reopen action. Resolve must not discard an unsaved reply. Use 120–220 ms ease-out opacity/height motion; honour both the app setting and system reduced-motion preference. Focus remains on the collapsed control instead of falling into a removed subtree.
- [ ] Slot 11 records reply, edit, delete/undo, resolve/show/reopen and retry-on-conflict, then inspects `comment-thread-{light,dark}.png`, `comment-resolved.png` and incoming-reply evidence. Verify screen reader labels, focus order and all six badge contrast ratios with Slot 8. Commit as `feat: present threaded review discussions` after tester review.

## C-05: Safe Markdown and preview (T-009 feature 23)

Dependencies: C-04 and the foundations dependency policy. Branch: `feature/T-009-composer`.

- [ ] Before adding a Markdown dependency, use an already vetted, pinned parser if foundations supplies one. Otherwise select a small maintained permissive parser, document the exact version/licence/source in DEPENDENCIES.md and use a typed token renderer. Raw HTML stays disabled; no runtime remote code.
- [ ] Slot 10 writes `tests/unit/comments/markdown.test.ts` for paragraphs, emphasis, lists, inline/fenced code, blockquotes and links; include `<script>`, event handlers, SVG payloads, `javascript:`, `data:`, `command:` and `vscode:` links, encoded/case-varied schemes, remote images and literal code containing HTML. Assert no executable node/URI or automatic network request is produced.
- [ ] Implement `renderMarkdown(source: string): SafeMarkdownNode[]` in `webview/app/comments/markdown.ts`; Svelte maps known tokens to text and semantic elements without raw HTML insertion. Images render alt text and an explicit safe link, never background network loads. HTTP(S) link clicks go to a validated host open-external request; unsupported schemes remain inert text. The renderer does not execute code fences or bridge text.
- [ ] Write and Preview share the exact renderer and validation used by saved messages. Markdown toolbar shortcuts wrap/insert text at the selection and preserve focus; each button has a label. Preview announces the active tab and preserves source caret when returning to Write.
- [ ] Run unit, host CSP/injection integration, browser/webview network assertions and keyboard preview flow. Slot 11 checks rendered paragraph/code/list layout against reference screenshots. Commit as `feat: render safe comment markdown` once evidence passes.

## C-06: Suggested change blocks (T-009 feature 24)

Dependencies: C-05, current snapshot anchor mapping and Slot 3's preimage-checked workspace edit boundary. Branch: `feature/T-009-composer`.

- [ ] Slot 10 writes `tests/unit/comments/suggestions.test.ts`: one fenced `suggestion` block, multiple blocks, empty replacement (deletion), CRLF/newline preservation, backticks inside source, malformed/unclosed fence, stale original text, old-only anchor, unmapped range, file gone and read-only share mode. A malformed suggestion remains literal Markdown and never a best-effort edit.
- [ ] Implement `parseSuggestions(body: string): ParsedSuggestion[]` using Markdown fence tokens; the block applies only to the thread's explicit inclusive range. It never derives a path or command from the fence. Newline normalization uses the destination document's EOL; preserve its final-newline state unless the selected replacement includes that boundary.
- [ ] `SuggestionBlock.svelte` renders original/replacement as a small escaped diff with Apply suggestion. The host receives only `{sessionId,threadId,commentId,suggestionIndex,expectedRevision}`, resolves the stored content itself, checks the current mapped new-side working-file range and preimage, and delegates the undoable edit to Slot 3. No automatic stage, resolve or disk action occurs just because the block is rendered.
- [ ] Stale, historical-only, old-side, missing/unmapped and read-only targets show why Apply is unavailable plus a Copy suggestion option. A preimage mismatch offers refresh/inspection and leaves the document unchanged. The browser's read-only API must reject the action even if a caller bypasses the disabled button.
- [ ] Slot 10 verifies exact before/after working-file bytes and unchanged index through extension-host tests, including failed edit and undo. Slot 11 records Apply suggestion then editor Undo and confirms status remains open until explicit resolve. Commit as `feat: apply review suggestions safely` after sign-off.

## C-07: Filters, comment navigation and summary (T-010 features 25–26)

Dependencies: C-04, Slot 4 reveal contract, and Overview/Comments tab shell. Branch: `feature/T-010-summary`.

- [ ] Slot 10 writes `tests/unit/comments/queries.test.ts` for severity/status/file/tag intersections, empty result, multiple tags, root/reply deletion, resolved toggles, general/file/range anchors, unicode paths and stable ordering. Counts include threads exactly once, never replies or deleted threads. Summary is whole-review data; filtered list count is labelled separately.
- [ ] Implement `selectThreads(session: ReviewSession, filter: ThreadFilter): readonly ReviewThread[]`, `groupThreads(threads: readonly ReviewThread[], by: 'file' | 'severity'): readonly ThreadGroup[]`, and `summarizeThreads(session: ReviewSession): ReviewSummary` in `src/store/commentQueries.ts`. An empty filter array means no constraint. Different dimensions use AND; selected values within a dimension use OR. Severity groups follow blocker, major, minor, nit, suggestion, question. Review-level comments occupy a named General group; file groups sort by repository-relative path, then anchor position and creation time/ID.
- [ ] Build filter controls, sidebar/list and summary from one derived snapshot. Rows show code snippet when a verified anchor snapshot supplies it, first body line, severity, status and Jump. Outdated/unmapped anchors are labelled explicitly, never accompanied by unrelated live code. A jump reveals the correct file/thread or opens its historical/unmapped location explanation.
- [ ] Overview and toolbar show severity chips, open/resolved totals and unresolved count; the Overview summary includes the thin stacked severity bar and accessible text equivalents. Every count changes after the same acknowledged mutation as the thread UI, avoiding independently maintained counters.
- [ ] Empty Comments and no-filter-match states include one explanatory sentence and Add general comment or Clear filters. Initial load uses skeletons; failures show cause and Retry. Persist filter/group preference in view state, not in comment content.
- [ ] Slot 10 checks 10,000-thread query behavior without nested repeated scans; Slot 11 measures within the full 300-file performance fixture, records filter/jump/resolve updates and inspects `comments-list-{light,dark}.png` and `review-summary-{light,dark}.png`. Commit as `feat: summarize and navigate review comments` after independent verification.

## Implementation checks and final handoff

Each task runs the foundations commands for formatting, lint and typecheck plus its focused Vitest tests; after integration, run the complete unit suite with the required coverage and the official extension-host suite. Proposed invocation shape is `npm.cmd run test:unit -- tests/unit/comments/operations.test.ts`; confirm actual script names in the recovered manifest before execution and record exact invocations/output. Do not record these proposed commands as a passing run.

Slot 11 runs the comment flows in a real VS Code instance and the browser viewer, recording every step under `tests/ui/artifacts`. It must inspect the resulting screenshots, compare live GitHub/Bitbucket references in light/dark, verify high contrast/reduced motion and keyboard-only operation, and attach a report to STATUS.md through the manager. Capture neutral content only. Screenshots used in docs are copied from these artifacts with alt text; an under-10-second comment/resolve demo comes from the same recording.

Report changed files, commit/base, exact checks and output, unresolved findings, schema changes and screenshot/video paths. A second slot reviews the code; Slot 10/11 independently sign off. The manager alone advances FEATURES.md and records release readiness. No comment feature is complete solely because its implementation or this plan exists.
