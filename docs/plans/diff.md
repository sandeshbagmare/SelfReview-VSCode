# Diff Viewer Implementation Plan

> Implementation tasks use one branch each, with a failing test, independent review, and independent tester evidence before merge. This plan defines targets; it does not claim product code, tests, or screenshots exist.

**Goal:** Deliver diff features 1–12 with GitHub Files changed behavior and Bitbucket-style file navigation inside the Svelte review surface.

**Architecture:** The extension host and GitService own repository identity, immutable snapshot IDs, opaque file IDs, statuses, and lazy snapshot-bounded content. Pure diff modules turn normalized file patches into semantic rows; the Svelte UI projects those rows into split or unified views and never resolves arbitrary paths itself. Slot 5 owns comment data and operations; Slot 4 owns line geometry and exposes stable anchors and navigation events.

**Tech Stack:** Strict TypeScript, Svelte, VS Code webview API, CSS custom properties, GitService snapshots, Vitest, official VS Code extension-host testing, Playwright for real VS Code and browser UI.

**Spec:** Owner's SelfReview 1.0.0 master build plan, features 1–12 and sections 8, 10, 13 and 15; shared boundaries in [architecture.md](architecture.md), comment semantics in [comments.md](comments.md), and test evidence in [TESTING.md](../../TESTING.md).

## Global Constraints

- Keep `SandeshBagmare.selfreview`, Svelte, MIT, local-only browser viewing, and zero telemetry collection.
- The target is GitHub's pull request diff, with Bitbucket's sidebar and severity treatment. Follow section 13's layout and values; do not create a replacement design.
- TypeScript strict mode; no implicit `any` or unused code. User-facing text uses the localization table. All colors use theme CSS variables.
- All diff rows are derived from a selected immutable `snapshotId`; `fileId` is opaque. Content/context requests go through `GitService.getFileContent(snapshotId, fileId, side)` and `getContext(snapshotId, fileId, range)`.
- Treat paths, source code, filenames, line contents, and comments as data. No dynamic HTML, remote source fetches, executable content, or path resolution from a webview message.
- Coverage is at least 85% overall and 95% for diff modules. Features require independent extension-host and real UI evidence and a tester sign-off; this draft has none.
- A 5,000-line file and 300-file review must open in under 2 seconds and scroll at 60 fps on documented hardware. Record the method, hardware, warm/cold state, and measured output.
- This directory is planning material, not a source clone. Do not create product branches or report implementation status until the original repository and history are recovered.

## Review Focus

1. Git can quote or split unusual paths, rename/copy files, or emit unusual headers; verify metadata remains attached to the correct opaque file ID without deriving a path from patch text. Covered by D-01.
2. Malformed hunk counts, empty files, no-final-newline markers, CRLF, Unicode and very long lines can shift line numbers or lose source text; preserve all content and return a typed error for malformed patches. Covered by D-01 and D-02.
3. A snapshot can become stale after rendering, or a user can change roots while an async request resolves; reject stale results/actions and never attach a click to a different file. Covered by D-02 and D-03.
4. Tokenization and virtualized scrolling can retain private code, block the UI, or detach comment anchors; bound work, keep rendering local, and preserve accessible focus and row identity. Covered by D-04 and D-05.
5. Split alignment, context expansion and whitespace filtering can hide or duplicate changes; preserve a reversible projection of the source patch and line anchors in both modes. Covered by D-02 and D-03.

## File ownership and dependencies

| Paths | Owner | Responsibility |
| --- | --- | --- |
| `src/shared/diff.ts` | Slot 2 | Canonical `DiffDocument`, `DiffFile`, `DiffHunk`, row and ID types; contract change reviewed before use |
| `src/git/GitService.ts`, Git adapters | Slot 3 | Resolve paths/statuses into a trusted immutable `DiffDocument`; serve captured content/context by opaque ID |
| `src/diff/parser.ts`, `src/diff/model.ts` | Slot 4 | Parse normalized unified hunks and build validated semantic row models |
| `src/diff/splitRows.ts`, `src/diff/wordDiff.ts`, `src/diff/whitespace.ts`, `src/diff/navigation.ts` | Slot 4 | Pure view projections, word spans, display-only options and stable change indexing |
| `src/diff/context.ts`, `src/diff/virtualWindow.ts` | Slot 4 | Lazy bounded context expansion and virtual row range calculations |
| `src/diff/SyntaxService.ts` | Slot 4, shared contract approval Slot 2 | Local syntax token lookup and versioned token cache |
| `webview/app/diff/{DiffView,DiffFileCard,DiffFileHeader,DiffBody,SplitDiff,UnifiedDiff,HunkHeader,DiffLine,ContextExpander,FileTree}.svelte` | Slot 4 | GitHub-style diff surface and Bitbucket-style navigation sidebar |
| `webview/app/diff/{fileTree,viewModel,focus,scrollSync}.ts` | Slot 4 | Stable tree view, focus/reveal mapping, synchronized panes, responsive state |
| `webview/styles/diff.css` | Slot 4, tokens approved Slot 8 | Diff-specific layout and states using shared theme variables |
| `tests/unit/diff/**` | Slot 10 authoring; Slot 4 supplies acceptance cases | Pure parser, alignment, word diff, context, filters, virtualization tests |
| `tests/integration/diff.test.ts` | Slot 10 | Real Git scope/content integration and stale snapshot errors |
| `tests/ui/diff.spec.ts`, `tests/ui/artifacts/**` | Slot 11 | Real-window split/unified, navigation, comments anchor, themes, responsive layout, screenshots/videos |

Slot 4 does not edit `src/shared/diff.ts`, `src/shared/protocol.ts`, `src/git/**`, comment persistence, root app shell, or theme token definitions. Architect approves model/protocol changes; Slot 3 owns Git behavior, Slot 5 owns comment state and operations, Slot 8 owns shared theme and localization data, Slot 10 owns independent tests, and Slot 11 owns live UI evidence. File tree viewed/folded/width preferences belong to view state, not the portable review session. All slots agree on line anchor identity before integration.

## Shared diff model proposed for architect approval

The architecture fixes `DiffDocument.snapshotId`, opaque file IDs, lazy content/context methods, and selected scope. The following names make the row-level contract concrete and must be reconciled with `src/shared/diff.ts` before implementation. They are proposals, not existing interfaces.

```ts
type DiffSide = 'old' | 'new';
type DiffLineKind = 'context' | 'add' | 'delete';

interface NormalizedFilePatch {
  fileId: string;                 // opaque ID already assigned by GitService
  snapshotId: string;
  oldPath?: string;
  newPath?: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
  isBinary: boolean;
  oldBlobOid?: string;
  newBlobOid?: string;
  patchText: string;              // hunk text only; never use it to resolve a path
}

interface DiffLine {
  id: string;                     // stable within the immutable snapshot
  kind: DiffLineKind;
  oldLine: number | null;
  newLine: number | null;
  text: string;
  noFinalNewline: boolean;
}

interface DiffHunk {
  id: string;
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  rows: readonly DiffLine[];
  beforeContext: number;
  afterContext: number;
}

interface DiffFileModel extends NormalizedFilePatch {
  hunks: readonly DiffHunk[];
}

function parseUnifiedPatch(
  patch: NormalizedFilePatch,
): Result<DiffFileModel>;
```

IDs are stable for the lifetime of a snapshot, not inferred from displayed line indexes. `patchText` must be bounded and validated against hunk line counts; full blobs remain lazy. Empty patch is valid for unchanged metadata but not for a declared text modification with additions/deletions. Binary state is explicit. Counts come from trusted Git metadata and the parsed hunks must agree before a textual file is shown as ready. A parser inconsistency returns a localized typed error and a retry/source diagnostic, never a partial or fabricated diff.

`SplitRow` is a pure projection pairing adjacent removed/added sequences while retaining every original line; unmatched old/new slots are explicit gaps. Pairing never changes semantic row IDs or comment anchors. `WordSpan` is a half-open UTF-16 code-unit range over one line and a side/kind. `ContextWindow` carries the file ID, snapshot ID, requested old/new range and validated rows. `VirtualWindow` is an inclusive start/exclusive end row range plus top/bottom spacer heights. Architect validates these contracts before merge.

## Board branch mapping

D-01/D-02/D-04 use `feature/T-004-diff-core`; D-03 uses `feature/T-007-diff-depth`; D-05 uses `feature/T-008-large-files`. These are checklist sections, not separate branches.

## D-01: Parse normalized unified patches (features 1, 3, 6, 8 foundation)

**Files:** `src/shared/diff.ts` only through Slot 2; `src/diff/{parser,model}.ts`; `tests/unit/diff/parser.test.ts`; fixtures in `tests/fixtures/diff/`.

**Consumes:** Slot 3 returns one `NormalizedFilePatch` per opaque file ID with trusted path/status/count/blob metadata and hunk-only patch text. `parseUnifiedPatch(patch): Result<DiffFileModel>` is pure and does not invoke Git, read files, or accept a caller path.

**Produces:** Validated hunks and line records preserving one-based old/new line numbers, exact text, file status, add/delete counts, binary state, and final-newline metadata. No full source content is copied into every view row.

- [ ] Slot 10 writes tests for one-line add/delete, contiguous replace, several separated hunks, empty file, file add/delete/rename metadata, binary marker, CRLF text, Unicode line contents, tabs/trailing spaces, blank lines, and no-final-newline marker. Assert old/new indexes and exact source strings.
- [ ] Slot 10 writes malformed-input tests for missing/duplicated hunk ranges, invalid or negative counts, range underflow/overflow, content counts that disagree with `@@ -old,count +new,count @@`, oversized patch, unknown binary/text mixture, and truncated patch. Assert `Result` returns the specified typed error and no partial file model.
- [ ] Slot 10 proves paths containing spaces, quotes, tabs, newlines, leading dashes, Unicode, `..`, and separators remain data from trusted file metadata. Assert parser never changes `fileId`, `snapshotId`, or metadata based on `---`/`+++` lines.
- [ ] Implement `parseUnifiedPatch` and line-count validation in `src/diff/parser.ts`; keep path decoding and NUL records in Slot 3's adapter. Establish a bounded input limit in shared constants with Slot 2; do not truncate valid source text.
- [ ] Run parser unit tests and focused coverage. Require at least 95% line coverage for `src/diff/parser.ts` and explicit count/error branch coverage. Commit after a second-slot review; Slot 10 independently signs off the cases.

## D-02: Render file tree and semantic split/unified diff (features 1–6)

**Files:** `webview/app/diff/{DiffView,DiffFileCard,DiffFileHeader,DiffBody,SplitDiff,UnifiedDiff,DiffLine,FileTree}.svelte`, `src/diff/{splitRows,viewModel}.ts`, `webview/styles/diff.css`, `tests/unit/diff/{splitRows,fileTree}.test.ts`, `tests/ui/diff.spec.ts`.

**Consumes:** Immutable `DiffDocument` and parsed `DiffFileModel[]`; Slot 5's typed comment snapshot/anchor projection (read-only) and `onAddComment(anchor)` request; Slot 8's shared theme token names and localized string keys. All messages go through `ReviewTransport` and the protocol.

**Produces:** A file navigator and a faithful single-source diff view. The tree filters names as typed, nests folders, compresses single-child folder chains, collapses folders/files, displays status/count/comment bubbles and a viewed checkbox/progress. Row selection and diff scrolling highlight the same opaque file ID. The view toggle projects the same data into synchronized split columns or unified dual-number columns.

- [ ] Slot 10 writes split projection tests for add-only, delete-only, one-to-one replacement, two additions against one deletion, unrelated adjacent changes, context and blank lines. Assert concatenating non-gap cells reconstructs exactly the original old and new row streams in order.
- [ ] Slot 10 writes tree tests for root and nested paths, rename old/new paths, case-sensitive filenames, empty directories, compressed single-child chains, duplicate display names, filtering hidden parents, folder collapse, status/count/comment indicators, and stable `fileId` identity.
- [ ] Implement folder derivation and `alignSplitRows` in pure modules. Comment anchors refer to `(snapshotId,fileId,side,line)` from the canonical model, never to a rendered row number. Coordinate range-selection geometry with Slot 5 before rendering gutters.
- [ ] Build file cards with a bordered 1 px neutral outline and about 6 px radius; a tinted sticky header with collapse, path (filename bold), copy-path, additions/deletions and five-block proportion graphic, viewed control and menu. The menu delegates open/stage/discard to validated host commands; it does not execute path actions locally.
- [ ] Build the left sidebar around 280 px by default, resizable/collapsible and remember its view preference. Add live filename filtering, folder chevrons, file type/status badges, comment bubbles, viewed checkboxes and progress count. On a narrow viewport below approximately 900 px, use a drawer and default to unified mode.
- [ ] Render split columns with independent horizontal scrollers synchronized from one scroll source, two number gutters and a center divider. Render unified lines with old/new line numbers and one code column. Preserve line identity, focus, selected line and comment anchors when toggling modes or resizing.
- [ ] Keep CSS colors in the theme token sheet: subtle surface and neutral border, muted text, blue accent, pale green additions, pale red deletions and stronger word spans. Use 12–13 px editor monospace and approximately 20 px line height. Hover shows a keyboard-focusable blue gutter plus and subtle row highlight.
- [ ] Slot 11 captures the running extension's file-tree and split/unified views in light/dark GitHub and Bitbucket reference contexts, verifies a changed file navigation click and scroll-to-file behavior, and records a separate bug for each visible mismatch. No mockup can satisfy this test.
- [ ] Run unit, extension-host and real-window UI tests at 1280×800 and a width below 900 px. Review keyboard/screen-reader names, focus order, scroll synchronization and real reference baselines before tester sign-off.

## D-03: Context expansion, change navigation and view options (features 7, 9, 12)

**Files:** `src/diff/{context,navigation,whitespace}.ts`; `webview/app/diff/{ContextExpander,HunkHeader}.svelte`; `webview/app/diff/viewModel.ts`; `webview/styles/diff.css`; `tests/unit/diff/{context,navigation,whitespace}.test.ts`; `tests/integration/diff.test.ts`; `tests/ui/diff.spec.ts`.

**Consumes:** `DiffFileModel` plus the immutable snapshot IDs; `GitService.getContext(snapshotId,fileId,range)`; Slot 5's stable comment index/reveal event. Expansion is requested by old/new line ranges and does not switch to current workspace contents.

**Produces:** Three lines of unchanged context around each changed hunk by default, accessible collapsed rows that expand up/down/all, change/comment next/previous indexes, and independent whitespace-ignore/wrap view settings.

- [ ] Slot 10 writes range tests at file start/end, insertion-only and deletion-only gaps, adjacent/overlapping expansion, zero lines, reversed ranges, request beyond EOF, and a snapshot whose underlying working file changes after `DiffDocument` creation. Assert no duplicates/omissions and only snapshot content is returned.
- [ ] Slot 10 writes navigation tests for forward/backward wrap policy, no changes, no comments, comments in collapsed files, repeated equal-text lines with distinct line IDs, and stale snapshot/root cancellation. Assert navigation resolves to the correct `(fileId,side,line)` anchor.
- [ ] Implement pure range merging and a visible `Expand N lines` control with Up, Down and All actions. Deduplicate overlaps by snapshot line ID, request only the bounded rows from GitService, and preserve hunk identities across expand/collapse.
- [ ] Add next/previous change and next/previous comment navigation using accessible toolbar/key commands. Emit a typed reveal request to the app shell; the shell selects the corresponding file and asks Slot 5's view to reveal/focus the comment without creating a second navigation index.
- [ ] Implement whitespace-ignore as a projection over the selected snapshot. A whitespace-only hunk can be hidden, but counts and original line/patch data remain available and toggling the option restores exactly the original view. Specify whether ignored hunk navigation skips those hunks and test it.
- [ ] Implement wrap-lines as a display option that does not alter row IDs or scroll/index math. Synchronize split pane vertical positions while allowing independent horizontal movement; test long lines and wrap toggle with a thread attached.
- [ ] Add 120–220 ms ease-out expansion/collapse, no bounce, with both OS and extension reduced-motion modes disabling CSS and Svelte transition directives. Slot 8 owns effective preference logic and tokens; Slot 4 uses its public reduced-motion value.
- [ ] Run unit and host integration tests plus real VS Code keyboard/scroll tests. Slot 11 records expansion in both modes, navigation to a comment outside the viewport, whitespace toggle and wrap toggle, with screenshots before/after; tester signs off only after reviewing actual captures.

## D-04: Word-level changes and native-theme syntax (features 5, 8)

**Files:** `src/diff/{wordDiff,SyntaxService}.ts`; `webview/app/diff/DiffLine.svelte`; `webview/styles/diff.css`; `tests/unit/diff/{wordDiff,syntax}.test.ts`; `tests/integration/syntax.test.ts`; `tests/ui/diff.spec.ts`.

**Consumes:** Validated diff line records; resolved active VS Code editor theme/language metadata through a narrowly scoped host/theme adapter; documented color tokens from Slot 8. No comment or source content is uploaded or persisted by the syntax service.

**Produces:** Half-open, non-overlapping word spans for corresponding changed lines and token spans that render consistently with the active editor theme. Whitespace, punctuation, combining characters, tabs and long lines must not produce invalid offsets.

- [ ] Slot 10 writes an algorithm spike and records a small representative language/token fixture before selecting a tokenizer. Demonstrate the active built-in and contributed color theme and language grammar can be resolved locally through supported VS Code/package APIs, with no remote fetch. Check extension API floor, dependency maintenance, license and bundled grammar/theme redistribution requirements.
- [ ] Compare native `--vscode-*` CSS variables with actual syntax scopes in an editor screenshot. If CSS exposes only UI colors, do not mark feature 5 complete with plain text or CSS-only syntax colors. Have Slot 2 review the candidate local tokenizer and its API/lifecycle, and Slot 8 review its mapping to theme tokens, before adding dependencies.
- [ ] Slot 10 writes word-diff tests for a changed identifier, insertion/deletion, two changes on one line, empty strings, identical lines, Unicode surrogate pairs, combining marks, tabs and punctuation. Assert UTF-16 half-open ranges are valid, ordered, non-overlapping and reproduce the exact original text when spans are removed.
- [ ] Implement word-level spans using a linear-space sequence diff or other demonstrated bounded algorithm. Pair only within a hunk and respect total line/character budgets; over-budget lines retain line-level colors rather than blocking the UI.
- [ ] Implement `SyntaxService.getTokens(snapshotId, fileId, side, startLine, endLine, themeId): Promise<Result<readonly SyntaxToken[]>>`; validate bounds and cache by snapshot/file/side/range/language/theme. Cancel old requests on scope/theme changes and evict cache with snapshot disposal.
- [ ] Color-token classes map through CSS variables from the selected palette. Follow-VS-Code and the four GitHub/Bitbucket light/dark themes must each have a syntax palette readable against their changed-line backgrounds. If fidelity or contrast cannot be established, surface a typed visible fallback and keep the feature gate open; do not silently claim native highlight parity.
- [ ] Slot 11 compares a real editor rendering and diff rendering for representative TypeScript, JSON and one contributed language in VS Code light and dark themes. Record baseline images and a written native-scope/theme comparison; run contrast checks for add/delete plus token colors. Feature is not Verified without Slot 11 review.

## D-05: Large files and image/binary presentation (features 10, 11)

**Files:** `src/diff/virtualWindow.ts`; `webview/app/diff/{DiffBody,DiffFileCard,BinaryFilePlaceholder,ImageComparison}.svelte`; `webview/app/diff/virtualizer.ts`; `webview/styles/diff.css`; `tests/unit/diff/virtualWindow.test.ts`; `tests/integration/diff-large.test.ts`; `tests/ui/diff-large.spec.ts`.

**Consumes:** Lazy file contents and context by immutable IDs, parsed bounded hunk rows, explicit binary flag/blob IDs and the same semantic model as D-02. A virtual row is a view window only; comment geometry remains keyed to semantic snapshot rows.

**Produces:** A safe centered binary placeholder and before/after image preview when both snapshots are valid supported images; bounded visible rows/spacers for large diffs; clean cancellation and disposal when a file or scope changes.

- [ ] Slot 10 writes virtual-window unit tests for empty content, first/last rows, viewport overscan, large/negative offsets, zero viewport, variable-height comment cards, wrap changes and a list shrinking while scrolled. Assert every reported window is within bounds and spacer heights are nonnegative.
- [ ] Slot 10 writes integration fixtures for a 5,000-line modified file, 300 changed files, a binary file, a deleted image, added image, unsupported image format, truncated blob and image with malformed content type. Assert textual diff paths never treat binary bytes as UTF-8 code.
- [ ] Implement virtualization only where measured list length requires it. Use fixed or measured row heights appropriate to wrapped lines and inserted threads; preserve focused DOM row while it is in the virtual window and scroll/reveal before focusing a distant comment.
- [ ] Render non-image binary content as a localized placeholder with file path, status and metadata, not raw bytes. Render valid old/new images side by side with correct deleted/added/empty behavior; do not request arbitrary network URLs or decode unbounded data.
- [ ] Add skeletons during loading and a retry action on snapshot/content failure. Add explicit empty/no-changes state and retryable error messaging; never show a blank diff pane for an unresolved request.
- [ ] Slot 11 runs a repeatable performance test after the same fixture reaches a ready-state condition. Record median and p95 initial time, scroll frame-time distribution, memory, hardware, build mode and fixture size. Pass only if initial display is under 2 seconds for the 5,000-line file and 300-file review and scrolling reaches the 60-fps target on documented reference hardware.
- [ ] Slot 11 captures images, binary placeholder, skeleton, empty and retry states in light/dark at fixed viewport sizes and inspects actual extension output. Run keyboard navigation, screen reader labels, reduced-motion and focus retention during virtualization. Slot 10 signs the integration cases separately from Slot 4 implementation.

## Cross-task acceptance and delivery

The task dependency order is D-01, then D-02, then D-03 and D-04, then D-05. D-02 may start after the shared row model and parser contract are merged. D-03 and D-04 can run in parallel only when shared interfaces are frozen and CSS/theme paths have one assigned owner per file. D-05 depends on the same snapshot/content and semantic line identity contract. Never let two slots edit a shared path concurrently.

Each task runs the exact test command added to the recovered package scripts, with the original red test output and passing rerun recorded in its report. The manager runs the full required suite after merges; a tester independently records pass/fail and screenshot evidence in STATUS.md. Unit or browser-component tests do not replace extension-host integration, native VS Code UI recordings or the comparison with GitHub and Bitbucket references. No test names, exact commands or resolved-theme strategy are considered existing until added to and verified in the acquired project.

## Open decisions before feature sign-off

- Architect approval is required for the proposed `DiffFileModel`/`DiffLine` names and how normalized patch text enters the pure parser.
- Slot 3 must demonstrate the exact snapshot-content path for deleted lines, renamed files, untracked files and range/branch scopes before D-02 consumes it.
- Slot 5 and Slot 4 must agree on line anchor IDs, thread insertion, gutter plus behavior and comment navigation before D-02/D-03 merge.
- Slot 8 and Slot 4 must assign single ownership to shared CSS tokens, localization keys and reduced-motion preference before implementation.
- Feature 5 remains a feasibility gate until a local supported tokenizer resolves actual active VS Code grammar/theme data at the `^1.90.0` floor, across built-in/contributed themes and sample languages, without unlicensed bundled assets or remote loading.
- Hardware, exact frame-time aggregation, and reference visual tolerance must be documented by Slot 11 before performance/visual sign-off; absence of a baseline is a release blocker.

## Self-review

- **Coverage:** D-01 covers patch parsing/model; D-02 split/unified rendering, tree, counts/statuses, line numbers and row selection; D-03 context, navigation, whitespace and wrap; D-04 syntax and word spans; D-05 binary/images and large files. Features 1–12 are each named above and in these tasks.
- **Input review:** Weird/quoted paths, malformed and empty hunks, EOL/no-final-newline, stale snapshots/root switch, huge rows, binary/image contents and keyboard/theme states each have a named test owner and task.
- **Interface consistency:** `snapshotId`, opaque `fileId`, `Result<T>`, `getFileContent`, `getContext`, `ReviewTransport`, and Slot 5's anchor/reveal boundary match the architecture/comments plans. Proposed row-level interfaces remain explicitly pending approval.
- **Evidence:** No live reference images, extension UI run, parser test, performance result or feature verification is claimed in this plan.
