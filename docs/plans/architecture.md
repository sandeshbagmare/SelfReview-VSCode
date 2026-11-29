# SelfReview foundations and architecture

Status: canonical target contracts, 2026-11-29. Foundation candidate 7c5ed38 implements compiled/tested shared contracts and awaits independent review. Feature adapters, persistence and integration remain subsequent tasks. Source declaration names in the reviewed foundation govern exact TypeScript signatures; plans govern required behavior.

## Authority and ownership

The owner's master brief and AGENTS.md govern scope and quality. PROJECT.md records defaults and provenance. This document names shared boundaries; specialist plans own subsystem algorithms and acceptance cases. Before implementation, the architect resolves conflicts in the shared contract, records the decision and has affected slots review it.

| Paths | Owner slot | Responsibility |
| --- | --- | --- |
| src/extension.ts, src/commands/dispatch.ts, src/shared/{result,protocol,review,git,diff,remote,theme}.ts | 2 | Composition, validated contracts and interface changes |
| src/shared/review.ts, src/store/schema.ts | 2 in T-001 | Shared schema contract and runtime validators merge before feature work |
| src/store/{ReviewStore,migrations,persistence}.ts | 5 in T-005 | Atomic persistence, legacy migration and serialized comment transactions |
| src/git/** | 3 | Repository discovery, snapshots, safe patches, stage/unstage/discard and worktrees |
| src/diff/**, webview/app/diff/**, webview/components/FileTree.svelte | 4 | Diff models/projections, split/unified view, tree and virtualization |
| webview/app/comments/**, src/store/operations/** | 5 | Comment operations, composer, threads, undo and summary |
| src/remote/**, src/git/commits/**, webview/app/{commits,description}/** | 6 | Remote adapters, descriptions and commit operations via GitService |
| src/export/**, src/agent/** | 7 | Formatters, prompts, watched submissions and command adapters |
| src/theme/**, src/shared/i18n.ts, webview/styles/**, webview/app/{onboarding,settings}/** | 8 | Theme tokens, motion, localization, preferences and accessibility patterns |
| src/server/**, webview/app/transports/** | 9 | Local server, browser transports and static UI export |
| tests/{unit,integration}/** | 10, with fixture ownership delegated explicitly | Independent executable evidence and bug reports |
| tests/ui/** | 11 | Real-window UI tests, screenshots, videos, performance and comparison evidence |
| package/CI/release files, docs/images/**, media/** | 12 after foundation handoff | Packaging, release gates and captured product documentation |

No concurrent task edits the same path. Svelte app shell, package.json and build configuration remain architect-owned until explicit handoff. Testers never repair feature implementation; they return findings to its owner. Shared type changes need architect approval before merging.

## Runtime boundaries

```text
Svelte review UI -> validated ReviewTransport -> host command dispatcher
                                                   |
                      ReviewStore <----------------+
                          |                        |
                 atomic JSON storage       GitService / RemoteProvider
                          |
                 bridge file watcher

Shared UI + browser transport -> authenticated loopback server -> dispatcher
Shared UI + static transport  -> embedded immutable review snapshot
```

The dispatcher checks workspace trust, repository identity, revision, capabilities and input limits before invoking a service. Trusted host code assigns identity, time and IDs. UI and browser requests can propose actions but cannot choose executable arguments, arbitrary file paths, secret names or authentication scopes.

Pure modules contain no vscode, fs, HTTP or process imports. Adapters receive filesystem, clock, ID source, Git runner and HTTP dependencies through constructors. No mutable singleton owns a review; composition creates a repository-scoped controller and disposes watchers, servers and subscriptions when its workspace closes.

## Shared errors

`src/shared/result.ts` defines these shapes:

```typescript
type Result<T> = { ok: true; value: T } | { ok: false; error: ReviewError };
interface ReviewError {
  code: 'invalidInput' | 'sizeLimit' | 'unsupportedSchema' | 'corruptStore'
    | 'revisionConflict' | 'staleSnapshot' | 'notFound' | 'notAllowed'
    | 'gitUnavailable' | 'gitFailure' | 'remoteConflict' | 'authentication'
    | 'offline' | 'cancelled' | 'ioFailure';
  messageKey: string;
  details?: Readonly<Record<string, string | number | boolean>>;
  retryable: boolean;
}
```

Recoverable service failures return Result. Unexpected programming faults are caught at the dispatcher boundary, reported in a redacted output channel and surfaced with a localized actionable error. Do not return raw stderr containing tokens, authenticated URLs or private absolute paths. Cancellation stays distinct from failure. No module swallows corruption or converts a Git failure into a misleading empty successful result.

## Review schema

`src/shared/review.ts` exports serializable plain-data types. `src/store/schema.ts` validates every field at runtime; TypeScript casts are not validation. The persisted active `ReviewDocument` extends this session with a bounded submissions array, as defined by the export/bridge plan.

```typescript
type Severity = 'blocker' | 'major' | 'minor' | 'nit' | 'suggestion' | 'question';
type ReviewTag = 'bug' | 'security' | 'performance' | 'style' | 'test' | 'docs';
interface ReviewSession {
  schemaVersion: 2;
  id: string;
  revision: number;
  repositoryId: string;
  title: string;
  scope: ReviewScope;
  description: DescriptionState;
  threads: readonly ReviewThread[];
  activity: readonly ActivityEntry[];
  createdAt: string;
  updatedAt: string;
}
interface ReviewThread {
  id: string;
  anchor: ReviewAnchor;
  severity: Severity;
  tags: readonly ReviewTag[];
  status: 'open' | 'resolved';
  promptOverride?: string;
  comments: readonly ReviewComment[];
  createdAt: string;
  updatedAt: string;
}
interface ReviewComment {
  id: string;
  author: { id: string; displayName: string; kind: 'user' | 'agent' };
  body: string;
  createdAt: string;
  updatedAt?: string;
}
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

`ReviewScope` is defined in shared/git.ts. `DescriptionState` and `PullRequestLocator` are defined by remotes-commits.md and shared/remote.ts. `ActivityEntry` contains UUID id, UTC timestamp, operationId, operationHash, kind, actor and typed entity references; its text is rendered from localization keys rather than saved HTML. Operation hashes cover canonical operation payload plus actor identity and prevent an operation ID being reused with different data. Activity receipt entries are never silently truncated in schema 2.

New IDs are UUIDs. Legacy identifiers are preserved as bounded opaque IDs after validation, since old releases may contain historical IDs that were not UUIDs. Revision is a nonnegative safe integer, advanced once per accepted transaction. Timestamps are validated UTC ISO 8601. Tags are unique, threads have at least one root comment, comment IDs are unique in the session and all entity references resolve. Persisted paths use relative forward-slash separators, reject NUL/absolute/parent traversal, and are checked against the selected repository when accessed. Case handling follows the actual filesystem without conflating distinct worktrees.

Range lines are positive safe integers with startLine <= endLine. A deleted-side anchor may reference a removed blob and must remain accessible through the captured Git snapshot. Anchors survive reopening through path/blob/context reconciliation. Ambiguous or missing matches become outdated/unmapped with a visible label; never silently attach a comment to a different line.

Input limits selected by the architect:

| Value | Limit |
| --- | --- |
| Comment body | 64 KiB UTF-8 |
| Prompt override | 16 KiB UTF-8 |
| Review title | 256 Unicode code points |
| Review description | 1 MiB UTF-8 |
| Entire review document | 16 MiB before parsing or writing |
| Threads per review | 10,000 |
| Comments per review | 100,000 |
| External operations per batch | 100 |

Oversized values return sizeLimit with an export/archive action; never truncate review text. Schema validation rejects unknown fields at command and bridge boundaries. Future schema versions open read-only with guidance to upgrade, rather than being rewritten as version 2.

## Storage and migration

- `.selfreview/review.json`: active accepted session and stable bridge document.
- `.selfreview/sessions/<sessionId>.json`: inactive named sessions, preserving the same schema.
- `.selfreview/recovery/<sessionId>.json`: durable last-known-good recovery snapshot; this is a backup, not a second independently editable state source.
- `.selfreview/comments.json`: untouched legacy input when present.
- UI preferences, sidebar width, folded files, theme and onboarding state: VS Code workspace/global state or scoped settings, not portable review content.

ReviewStore exposes load(repositoryId), getSnapshot(sessionId), subscribe(listener), apply(envelope), applyBatch(envelope) and switchSession(sessionId). Exact comment operation variants live in comments.md. An envelope carries operationId, sessionId, expectedRevision and operation. Batch envelopes carry a list of operation IDs/payloads and one expectedRevision; batches contain 1–100 operations. A successful response contains the accepted immutable session, current revision, and one durable receipt per submitted operation in input order (`operationId`, `operationHash`, `appliedAtRevision`, and stable operation result identifiers such as created entity IDs). Validate the entire envelope and every operation before classifying receipts or applying changes. Reject an empty batch and repeated operation IDs in one incoming batch, even if their payloads match.

Compute each operation hash over the canonical operation payload plus host-resolved actor identity. For each input operation, compare its ID with durable receipts. An existing ID with a different hash is an idempotency conflict and rejects the whole batch. A new ID has no receipt yet. If every operation is an exact replay, return the stored receipts and current accepted session without a revision increment or file rewrite; this replay can succeed even if expectedRevision is now stale because no mutation occurs. If a batch contains any new operation, require expectedRevision to equal the current revision, apply only the new operations in input order against a staged immutable copy, and persist all of them together at exactly revision+1. Exact replays in that mixed batch return their original receipts and are not applied again. If expectedRevision is stale, any input is malformed, any operation fails state validation, or durable save fails, commit nothing and return the current accepted revision plus a typed error. Do not emit per-operation intermediate revisions/events. Single apply uses the same rules as a one-operation batch.

| Batch case | Expected revision | Outcome |
| --- | --- | --- |
| All IDs new, complete valid batch | Current | Apply all, persist once, revision +1, receipts for all |
| All IDs exact replays | Current or stale | Return stored receipts and current session; no write, event or revision change |
| Exact replays mixed with new IDs | Current | Apply only new operations atomically, revision +1 once; return old and new receipts in request order |
| Any existing ID with a different payload/actor hash | Any | Reject entire batch; no writes, events or revision change |
| Duplicate operation ID within incoming batch | Any | Reject entire batch; no writes, events or revision change |
| Any new operation with stale expectedRevision | Stale | Reject entire batch with revisionConflict and current snapshot/revision |
| Malformed, unauthorized or state-invalid operation | Any | Reject entire batch; no partial mutation or receipt |
| Durable persistence failure | Current | Preserve prior committed state and recovery copy; acknowledge no operations |

For file ingestion, validate that all non-submission snapshot fields exactly match the accepted snapshot before deduplicating operations; an old receipt never makes a stale or malformed canonical file safe to accept. Inverses for undo capture complete deleted content and entity preconditions; they do not overwrite intervening changes to the same entity.

All worktree store operations use a single queue. Writes use a temp file in the same directory, durable close and atomic rename; cleanup never deletes unrelated files. Maintain the last-known-good recovery snapshot for each accepted transaction before notifying UI. Session switching does not overwrite an existing different session or discard drafts. A cooperative lock and immediate pre-save content fingerprint guard reduce concurrent-writer races. Noncooperating editors can still race a rename: a dedicated interruption/race integration spike must establish safe recovery before this is declared complete.

The watcher treats external edits as proposals. It accepts only a structurally unchanged session plus allowed comment.reply/thread.setStatus submissions. It never interprets file text as shell commands, stages files automatically or executes suggestions. Accepted replies receive kind agent. Unknown snapshot edits, invalid syntax and stale proposals preserve the last accepted UI and block further writes. Recovery actions are Open file, Retry validation, or Restore last saved. Restore first preserves exact rejected bytes as `review.conflict-<utc>-<uuid>.json`; it never silently destroys external edits.

Legacy migration runs only when review.json is absent. The observed legacy envelope is `{version:1,threads:[...]}`; each thread stores a line anchor, old category-style severity, status, a thread-level origin and root/replies. Validate before converting, preserve IDs/order/raw text/timestamps/path/side/positive line/context and keep the source file untouched. Preserve commitHash only as opaque migration-only legacyCommitHash (including empty; at most 256 UTF-8 bytes), never as snapshotId/blobOid or a Git argument. Map old bug/security/perf/style to category tags bug/security/performance/style, and use minor priority because priority cannot be inferred. Old info or absent category maps to no tag and minor. Preserve resolved state; historical wontfix becomes resolved with a revision-1 legacy.statusPreserved marker at host migration time and the exact migration system actor. Preserve legacy author names and assign host UUID author IDs consistently per exact `(kind,displayName)` pair. Only an actual `origin: ai` root becomes agent; replies and human-origin roots remain user. Valid unresolved Git anchors start unmapped. Malformed required path/side/positive line, unknown source/schema or exceeded limits block the entire import and preserve original bytes; do not invent a line/general anchor or drop a record. Migration writes a complete new active document only after validation and then reopens it for verification. Fixture tests must pin every mapping and prove a second load does not migrate again.

## GitService and diff snapshots

`src/git/GitService.ts` is the only Git boundary. Exact method signatures and patch algorithms live in git.md, with commit extensions in remotes-commits.md. Shared models live in shared/git.ts and shared/diff.ts; diff projections are pure functions in src/diff.

Required methods: discoverRepositories(workspaceUris,options?), getRepository(repositoryId), resolveScope(repositoryId,scope,options?), getDiff(repositoryId,scope,options), getFileContent(snapshotId,fileId,side,options?), getFilePatch(snapshotId,fileId,options?), getContext(snapshotId,fileId,side,range,options?) returning physical SourceLine values, stageFiles, unstageFiles, planPatch, applyPatch, discardHunk and commit/history methods. GitReadOptions is host-only and adds caller cancellation to expensive reads; DiffOptions retains its signal. A DiffDocument has an immutable snapshotId, selected repository, scope, files and fingerprints sufficient to detect stale mutations. File IDs are opaque; only the service resolves IDs into paths or objects.

| Scope | Comparison |
| --- | --- |
| working | Index to working tree, plus untracked regular files |
| staged | HEAD tree, or empty tree on an unborn branch, to index |
| commit | First parent, or empty tree for a root commit, to selected commit |
| range | Explicit resolved start and end commits |
| branch | Merge base of base branch and selected branch to branch tip |

Resolve revision inputs to object IDs before commands; do not interpolate user input into a shell. Keep file metadata NUL-delimited and decode quoted paths through tested machinery. Repositories, common Git directories and per-worktree Git directories are distinct identities. Scope IDs cannot select a different root implicitly.

Stage/unstage applies only to matching current writable snapshots. Pure patch planning includes mode, rename, EOL and no-final-newline details. Establish a proven Git-supported checked index transaction through the Git plan's integration/race gate, rechecking HEAD/index/selected-path fingerprints and preserving unrelated staged changes. An alternate index may support isolated checks, but never copy a stale alternate index over the live index or overwrite/delete another process's index.lock. Split-index, absent index, external Git activity and interrupted writes need explicit integration tests before adopting the final algorithm; a separate check and apply are not assumed atomic. Discard and history rewrites additionally require host-issued confirmations tied to exact snapshot and operation. History rewrites create backup refs; pushes after rewrite require explicit consent and the observed remote OID as a force-with-lease expectation.

Collapsed context is loaded lazily from captured blobs, never from a changed working file pretending to be the old snapshot. Split/unified rows are view projections over a single semantic diff model; line anchors remain consistent when toggled. Large files use bounded visible row windows and lazy tokenization/content; loading errors have retry states rather than empty success.

## Host/view protocol

`src/shared/protocol.ts` defines a versioned, discriminated request/response protocol and runtime validators. `ReviewTransport` offers request(request): Promise<Result<unknown>>, subscribe(listener) and dispose; typed request maps constrain result types in implementation.

```typescript
interface RequestEnvelope<T extends string, P> {
  protocolVersion: 1;
  requestId: string;
  type: T;
  payload: P;
}
interface ResponseEnvelope<T> {
  protocolVersion: 1;
  requestId: string;
  type: 'response';
  result: Result<T>;
}
```

Request variants include bootstrap, review.get, review.apply, diff.get, diff.content, diff.context, git.planPatch, git.applyPatch, git.stageFiles, git.unstageFiles, git.discardHunk, commits.list, commits.reword, git.push, description.pull, description.push, export.create, bridge.copy, theme.update and viewer.open. Specialized plans define their payload schemas. There is no generic executeCommand or runGit request. For custom theme update, the client supplies validated theme tokens. For follow-VS-Code mode, the client supplies a ThemeSnapshot separately from ThemeEnvironment. Do not put resolved colors on ThemeEnvironment.

Bootstrap returns protocol version, capabilities, locale table, repository metadata, active session, diff load state and ThemeEnvironment. ThemeEnvironment includes theme kind, editor font and scoped preferences; the webview reads actual resolved `--vscode-*` CSS variables itself and can submit a strictly validated ThemeSnapshot for browser/static rendering. The host does not claim an API for enumerating resolved theme colors.

Host events are state.changed(sessionId,revision,snapshot), diff.changed(snapshotId,metadata), git.changed(repositoryId), theme.changed(environment) and failure(error). All events carry protocolVersion and a monotonically increasing event sequence per transport. Ignore stale events/results after repository/scope switches. Cancel in-flight operations on disposal. Mutations require session/repository IDs and expected revisions; requests sent from a read-only transport are rejected on the host even if client controls are bypassed.

Treat onDidReceiveMessage data as unknown. Reject unsupported versions, invalid IDs, unknown discriminants, unexpected keys and oversized strings before dispatch. Bootstrap does not mark the UI ready until storage loading and repository discovery resolve. UI handles loading, no repository, no changes, corrupted storage, absent Git, no remote, offline and expired authentication distinctly, with localized explanation and action. Render all comments and remote Markdown as sanitized data, never arbitrary HTML; block script/command URLs and remote image fetching by default.

## Remotes, exports and viewer

RemoteProvider isolates HTTP behavior behind identity/capabilities, pull request lookup, getDescription and conditional updateDescription. PullRequestLocator pairs a verified provider/host/repository/pull-request number. Credentials live in VS Code authentication or SecretStorage and are never sent to UI, files, browser or exports. Description sync stores last acknowledged base text and revision and detects local/remote divergence; a provider without conditional updates must disclose its weaker race guarantee and pass a defined conflict strategy before full-sync verification.

Export formatters consume immutable ReviewSession plus explicit filters and prompt options; they perform no I/O. Exact markdown/XML/JSON/HTML/text/CSV and bridge contracts live in export-bridge.md. Never include hidden credentials, internal recovery files or absolute workspace paths. CSV must address formula injection and all textual formats escape structural delimiters.

The loopback server serves packaged assets only, binds an available loopback port, uses cryptographically random capabilities and validates Origin/Host/body/path. Owner and read-only capabilities are distinct and revocable; read-only routes cannot mutate even with forged requests. Owner browser actions flow through the same extension-host validated dispatcher and confirmation path as the VS Code webview; a browser confirmation cannot replace a host confirmation for Git/history actions. No directory listing or general filesystem routes. Static HTML embeds sanitized escaped snapshot data and the same compiled UI, with no network dependency and all mutation features disabled. See the viewer specialist plan for route and token lifecycle details.

## Theme and localization feasibility

All component colors use named CSS variables. Six theme modes and validated custom token imports are owned by the theme plan. Motion respects both the operating-system preference and extension preference. UI-only settings do not churn review.json. `ThemeEnvironment` contains host-provided theme kind, editor font, locale and preferences. A separate `ThemeSnapshot` contains only an allowlisted token map of resolved literal colors, its schema version and source mode. The webview reads actual resolved `--vscode-*` CSS variables via `getComputedStyle`, validates them, then sends a ThemeSnapshot for local-browser/static rendering. The host does not claim an API for enumerating resolved theme colors. Native editor token rendering is not automatically exported to a webview by those variables.

Feature 5 therefore requires a feasibility spike for installed TextMate grammar/theme data and effective token customizations. Follow-VSCode mode targets the active syntax palette. Explicit light/dark application themes require an appropriate syntax palette to preserve contrast. That requirement tension is recorded, not silently waived: compare real editor and webview samples and all theme contrast checks before implementation sign-off. Load grammar data only, never workspace code or dynamic scripts; verify licences for any bundled grammars or tokenizer.

All user-facing strings use shared/i18n.ts keys; manifest text uses package.nls.json. Persist semantic activity events, not English sentences. Format dates/counts through locale-aware platform APIs and test expanded strings and right-to-left layout. Public functions carry concise doc comments; log through the output channel with no release debug console logging.

## Foundation tasks and gates

1. Acquire a real checkout, record remote/default branch/commit and clean/dirty status; preserve user work. The current directory must not be initialized as counterfeit project history.
2. Audit the pinned existing implementation and user data. Retain identity/licence/icon, remove bundled provider paths and obsolete commands, inventory migrations and remove dead references.
3. Create strict host/shared/webview/test tsconfigs, Svelte/esbuild build pipeline, ESLint/Prettier, exact package-lock and reproducible scripts. Verify tool licences/advisories before adding packages.
4. Write validation/migration/transaction tests first, implement contracts and persistence, then obtain independent slot review. Corrupt/future/oversized files and concurrent writers are mandatory cases.
5. Create deterministic fixture repositories and official VS Code host/Electron/browser harnesses with screenshots and videos. Do not replace real extension tests with browser-only component assertions.
6. Deliver the Phase 1 slice and run its full test chain before widening scope. Every later phase inherits the same validation and evidence gates.

Required scripts follow TESTING.md: `lint`, `format:check`, `typecheck`, `build`, `test:unit`, `test:coverage`, `test:integration`, `test:ui`, `test:performance`, `test:accessibility`, `test:security`, `check:bundle`, `docs:images`, `package` and `release:check`. These are future interfaces until implementation makes them runnable.

Architect-selected production budgets: webview JavaScript plus CSS <=500 KiB gzip; minified host JavaScript <=2 MiB excluding source maps; installed VSIX <=10 MiB. Document measurement scripts and intentional budget changes. User performance budgets remain 300-file/5,000-line initial review under two seconds and 60-fps scrolling on documented hardware. CI runs latest stable and minimum supported VS Code across Windows, macOS and Linux. Build Node 24 does not permit host code to assume Node 24 APIs inside the older VS Code runtime.

Coverage gates remain 85% overall lines, 95% diff/staging/export. Add fixtures for root/unborn/merge commits, quoted and Unicode paths, CRLF, missing final newline, rename/modes, binary/images, split index, malformed sessions, concurrent edits, hostile Markdown, and every provider conflict path. No source file or feature becomes Verified merely because a plan exists.

## Evidence and unresolved gates

Public main was inspected through raw files linked in PROJECT.md without a pinned commit. Official references checked on 2026-11-29: [webview messages, CSP and theming](https://code.visualstudio.com/api/extension-guides/webview), [stable API reference](https://code.visualstudio.com/api/references/vscode-api), and [syntax highlighting architecture](https://code.visualstudio.com/api/language-extensions/syntax-highlight-guide). These sources guide API feasibility; none proves this implementation works.

Open gates: obtain source; pin dependency versions; confirm actual publisher identity; verify extension-host runtime floor; prove native syntax palette handling; prove race-safe index installation and recovery from noncooperating bridge writers; capture reference screenshots; run all evidence suites. Release remains No-go and no tests are claimed here.
