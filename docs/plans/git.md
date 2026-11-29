# Git Integration Implementation Plan

> **For implementation slots:** execute one task at a time through the repository's review and test handoff. This plan contains proposal-level contracts: reconcile them with the recovered source before implementation. The current directory is a planning draft, not a clone.

**Goal:** Reliably discover repositories and present exact review scopes, then safely stage, unstage and discard selected changes without touching unrelated index or working-tree data.

**Architecture:** `GitService` is the sole boundary to Git. It returns immutable, repository-scoped diff snapshots with opaque file and hunk IDs. Pure patch-selection functions produce validated patch plans; host code checks them against the exact snapshot before Git applies them. Browser and webview requests cannot supply executable commands or arbitrary paths.

**Tech Stack:** TypeScript strict mode, existing repository Git library if it meets the contract (public manifest inspection found `simple-git`; local source is unavailable), VS Code extension host, Vitest and official VS Code extension-host integration runner, throwaway local Git repositories and bare remotes.

**Spec:** `PROJECT.md`, `docs/plans/architecture.md`, `docs/plans/comments.md`, and the owner's SelfReview 1.0.0 master build plan.

## Global Constraints

- Keep the existing extension identifier `SandeshBagmare.selfreview`, MIT licence, Svelte webview, local-only browser server, and telemetry off.
- Review scope `working` compares index to working tree plus untracked regular files; it excludes staged changes. `staged` compares HEAD (or the empty tree on an unborn branch) to the index.
- `GitService` is the only Git boundary; every operation returns `Result<T>`. Never treat a Git failure as an empty successful result.
- A `DiffDocument` has immutable `snapshotId`, repository identity, scope and freshness fingerprints. `fileId` and hunk IDs are opaque; only the host service resolves them to paths.
- Execute Git using fixed argument arrays, never a shell, never interpolate a user-provided revision or path into a command string, and never trust webview-provided paths or diff text.
- Check patch applicability before modifying the real index. Revalidate the relevant snapshot/index state immediately before mutation. A conflict or stale snapshot leaves the user's state intact and returns an actionable error.
- Preserve unrelated staged and unstaged changes. Do not stage or discard automatically from a review-file edit or suggestion rendering.
- `discardHunk` and other destructive working-tree changes require a host-issued confirmation bound to the exact snapshot, file and hunk. No implicit confirmation or stale-confirmation reuse.
- Runtime validation, typed errors, strict CSP and accessible/localized messages are mandatory. Coverage is at least 85% overall and 95% for diff/staging modules.
- Nothing is `Verified` until Slots 10/11 supply independent test/UI evidence and the manager records the sign-off in `STATUS.md`.

## Review Focus

- **A stale or concurrently changed index:** the user expects a stale action to stop rather than overwrite newly staged changes; regression proves snapshot/index divergence returns stale/conflict and leaves bytes/OIDs unchanged.
- **Paths with spaces, Unicode, quotes, leading dashes or Git rename records:** the user expects the right file to be displayed and staged; tests parse NUL-delimited paths and never confuse an old path with a new one.
- **Line selections spanning additions, removals, and adjacent hunks:** the user expects exactly the selected change to move into the index; tests assert tree/index/worktree OIDs and resulting diff text.
- **CRLF, final-newline, binary, symlink, mode-only and rename changes:** the user expects no silent text normalization or partial patch corruption; tests stage/discard the supported unit or return a clear unsupported-operation result.
- **Unborn HEAD, multiple workspace roots and linked worktrees:** the user expects correct repository boundaries and no ambiguous base; fixtures verify empty-tree handling and independent worktree/index identity.

---

## File Structure and Ownership

Slot 2 owns shared contracts until merge. Slot 3 owns Git adapter and pure patch-selection modules. Slot 10 authors unit/integration tests and reports defects; Slot 3 fixes feature code. Slot 11 owns live UI flows and captures artifacts; it does not fix Git behavior. No task edits the same implementation paths concurrently.

| Path | Responsibility |
| --- | --- |
| `src/shared/git.ts` | Architect-approved `RepositoryInfo`, `ReviewScope`, snapshot IDs, file metadata, mutation request/plan/result contracts |
| `src/git/GitService.ts` | Single consumer-facing interface and only Git-service boundary |
| `src/git/GitServiceImpl.ts` | Compose scope resolver, repository discovery, snapshot builder and patch executor |
| `src/git/runner.ts` | Injectable bounded process runner using fixed executable and argument array; no shell |
| `src/git/repositories.ts` | Workspace-folder discovery, worktree identity, root/base branch detection |
| `src/git/scopes.ts` | Resolve and validate scope endpoints to immutable object IDs; empty-tree handling |
| `src/git/diffSnapshot.ts` | Snapshot metadata, NUL-safe file records, opaque IDs and freshness fingerprints |
| `src/git/patches/{select,format,execute}.ts` | Pure hunk/line selection, exact patch construction and checked mutation |
| `src/git/patches/discard.ts` | Confirmed, preimage-checked hunk discard in the worktree |
| `tests/unit/git/**` | Pure path/scope/patch selection and validation tests; written by Slot 10 |
| `tests/integration/git/**` | Throwaway repo, worktree, race and bare-remote tests; written by Slot 10 |
| `tests/ui/flows/review-staging.spec.ts` | Real VS Code stage file/hunk/selected-lines and discard confirmation recording; written by Slot 11 |

Use the existing project structure and implementation conventions discovered after checkout. These paths are proposed ownership boundaries, not a direction to duplicate modules already present.

## Shared Contracts to Agree Before Coding

Slot 2 adds or approves these plain-data types in `src/shared/git.ts`. Names can be reconciled with an existing equivalent; callers use one canonical service, not parallel abstractions.

```typescript
type RepositoryId = string & { readonly __brand: 'RepositoryId' };
type SnapshotId = string & { readonly __brand: 'SnapshotId' };
type FileId = string & { readonly __brand: 'FileId' };
type HunkId = string & { readonly __brand: 'HunkId' };

type ReviewScope =
  | { kind: 'working' }
  | { kind: 'staged' }
  | { kind: 'commit'; commitOid: string }
  | { kind: 'range'; startOid: string; endOid: string }
  | { kind: 'branch'; baseRef: string; headRef: string };

interface RepositoryInfo {
  id: RepositoryId;
  rootUri: string;
  gitDir: string;
  commonDir: string;
  branchName?: string;
  headOid?: string;
  upstreamRef?: string;
  defaultBaseCandidates: readonly string[];
  repositoryState: 'normal' | 'merging' | 'rebasing' | 'cherryPicking' | 'reverting' | 'bisecting';
}

interface DiffDocument {
  snapshotId: SnapshotId;
  repositoryId: RepositoryId;
  scope: ReviewScope;
  files: readonly DiffFileSummary[];
  createdAt: string;
}

interface PatchSelection {
  fileId: FileId;
  hunkId: HunkId;
  /** Inclusive semantic changed-row indices from the service snapshot, not webview DOM positions. */
  firstChange: number;
  lastChange: number;
}

interface PatchPlan {
  planId: string;
  snapshotId: SnapshotId;
  repositoryId: RepositoryId;
  fileId: FileId;
  operation: 'stage' | 'unstage';
  selectedChangeCount: number;
  patchDigest?: string;
  expiresAt: string;
  requiresConfirmation: boolean;
}
```

Scope endpoints are resolved to object IDs in the host before comparison. A webview may request a branch/name choice through a typed scope picker, but cannot submit a Git flag, arbitrary revision expression, absolute path, patch body, confirmation boolean or executable argument. File/hunk IDs are valid only within their originating snapshot. The service caches the resolved IDs and expected object/path state for that snapshot.

`GitService` exposes only these operations to extension features:

```typescript
interface GitService {
  discoverRepositories(workspaceUris: readonly string[]): Promise<Result<readonly RepositoryInfo[]>>;
  getRepository(repositoryId: RepositoryId): Promise<Result<RepositoryInfo>>;
  resolveScope(repositoryId: RepositoryId, scope: ReviewScope): Promise<Result<ResolvedReviewScope>>;
  getDiff(repositoryId: RepositoryId, scope: ReviewScope, options: DiffOptions): Promise<Result<DiffDocument>>;
  getFileContent(snapshotId: SnapshotId, fileId: FileId, side: 'old' | 'new'): Promise<Result<FileContent>>;
  getContext(snapshotId: SnapshotId, fileId: FileId, range: LineRange): Promise<Result<readonly DiffRow[]>>;
  stageFiles(snapshotId: SnapshotId, fileIds: readonly FileId[]): Promise<Result<MutationReceipt>>;
  unstageFiles(snapshotId: SnapshotId, fileIds: readonly FileId[]): Promise<Result<MutationReceipt>>;
  planPatch(snapshotId: SnapshotId, selection: PatchSelection, operation: 'stage' | 'unstage'): Promise<Result<PatchPlan>>;
  applyPatch(planId: string): Promise<Result<MutationReceipt>>;
  discardHunk(snapshotId: SnapshotId, fileId: FileId, hunkId: HunkId, confirmation: ConfirmationReceipt): Promise<Result<MutationReceipt>>;
}
```

The public signatures must return the architecture's `Result<T>` shape and honor cancellation for expensive reads. `ConfirmationReceipt` is created by the host UI after an explicit confirmation dialog and is bound to the precise destructive operation. The shared protocol includes typed variants for the corresponding requests; it does not add a generic `executeCommand`/`runGit` request.

`getDiff` must bind a snapshot to a concrete comparison:

| Scope | Comparison |
| --- | --- |
| `working` | Index to working tree, plus untracked regular files; staged changes excluded |
| `staged` | HEAD tree to index; empty tree to index for an unborn branch |
| `commit` | First parent to commit; empty tree to a root commit |
| `range` | Explicit resolved start and end commits |
| `branch` | Resolved merge base of base/head refs to the head tip |

An unresolved default base stays an explicit user choice. Prefer the configured upstream's merge base when valid; otherwise present detected candidates such as the repository's symbolic `origin/HEAD` and local default-branch names. Never silently pick a guessed base. `branch` comparisons fail with a clear conflict when there is no merge base or a ref moved while resolving.

## Board branch mapping

Git task 1 uses `feature/T-003-scopes`; task 2 uses `feature/T-011-hunks`; task 3 uses `feature/T-012-lines`. Subtask sections are checklists on the single corresponding board task branch.

## Task 1: Repository Discovery and Exact Review Scopes (Features 27, 28, 38)

**Files:**

- Modify: `src/shared/git.ts` (architect-owned contract; merge Slot 2 changes first)
- Create or modify: `src/git/GitService.ts`, `src/git/GitServiceImpl.ts`, `src/git/runner.ts`
- Create or modify: `src/git/repositories.ts`, `src/git/scopes.ts`, `src/git/diffSnapshot.ts`
- Test: `tests/unit/git/repositories.test.ts`, `tests/unit/git/scopes.test.ts`, `tests/unit/git/diffMetadata.test.ts`
- Test: `tests/integration/git/discovery.test.ts`, `tests/integration/git/scopes.test.ts`, `tests/integration/git/worktrees.test.ts`
- Modify: `tests/fixtures/git/createRepository.ts` (Slot 10 owns fixture utility changes)

**Interfaces:**

- Consumes: `Result`, approved `RepositoryId`/`ReviewScope`/`DiffDocument`, injected Git runner, VS Code workspace folder URIs.
- Produces: `GitService.discoverRepositories`, `getRepository`, `resolveScope`, `getDiff`, `getFileContent`, `getContext`; stable opaque IDs and freshness data for Slots 4/5/7.

- [ ] **Step 1: Write discovery and scope tests first.** Slot 10 creates temp repos for a normal branch, unborn repo, staged-only file, unstaged-only file, staged-plus-unstaged file, ignored/untracked files, renamed file, disconnected histories, nested workspace folders, two separate repositories, and two linked worktrees. Define expected file set and scope labels in each test. Add refs with unusual names only as fixture data and prove the host passes them as one validated argument.
- [ ] **Step 2: Run the focused tests and save the red result.** Use the actual package script from the recovered manifest; record command, failures and base commit in the task report. Do not create a replacement repo if source history or tests cannot be recovered.
- [ ] **Step 3: Agree exact Git runner boundary.** Implement or adapt one injected runner that accepts an allowlisted fixed command plus a readonly argument array and optional stdin bytes. It must set `shell: false`, a repository cwd, finite timeout, cancellation, bounded stdout/stderr, and sanitized errors. User revision and path values remain distinct arguments or NUL-delimited pathspec input. Never log command arguments containing paths or remote URLs. Prefer the existing `simple-git` library if its safe argument/input behavior satisfies this contract; if not, document the narrow compatibility finding and use Node's argument-array process API behind this same runner. Do not add another Git library without Slot 2 review.
- [ ] **Step 4: Discover workspace repositories.** Resolve each workspace root with Git, canonicalize its root and per-worktree Git directory, and deduplicate the same worktree reached from a nested folder. Keep linked worktrees as distinct `RepositoryId`s even when they share a common directory. Do not enumerate arbitrary files above workspace roots. Handle a missing Git executable and non-Git folder as an actionable result/state, not an activation crash.
- [ ] **Step 5: Resolve branch and base candidates.** Read branch/head/upstream using Git's machine-readable commands. On detached HEAD, expose the detached state and commit OID. Treat empty/unborn HEAD as no commit. Check the selected base exists and is a commit before diffing. Detect merge, rebase, cherry-pick and unmerged index states; permit review reads but block patch writes whose semantics would be ambiguous. Add only repository-local, validated relative refs to choices; user text never becomes a raw option.
- [ ] **Step 6: Build exact scope endpoints.** Resolve symbolic refs once to full immutable OIDs before creating the snapshot. `working` is index-to-worktree plus non-ignored untracked regular files. `staged` is HEAD-to-index. Commit root uses the format-specific empty-tree OID. Range resolves start/end independently. Branch uses merge-base(base, head)-to-head. Keep stage and worktree changes separated if both exist in the same path. Apply only presentation whitespace options after stable underlying snapshot identity is recorded.
- [ ] **Step 7: Parse file records safely.** Use machine-readable Git output with NUL record delimiters for names/status. A rename has distinct old/new paths; display both correctly, map old-side content to the old tree entry and new-side content to the new entry. Decode UTF-8 strictly; if the platform cannot represent a Git path, preserve read-only metadata where possible and disable writes for that file with an actionable message. Validate relative paths (no NUL, absolute root, or parent traversal) before resolving filesystem access. File IDs are opaque and snapshot-scoped.
- [ ] **Step 8: Add freshness fingerprints.** Record resolved HEAD OID, selected ref OIDs, index fingerprint (including relevant index identity), and per-path old/new object IDs plus worktree metadata/content digest as available. `getFileContent` and `getContext` resolve the captured object or worktree snapshot represented by the same `snapshotId`; never read a changed file and label it as old content. Return `staleSnapshot` if the required snapshot cannot be proven.
- [ ] **Step 9: Run focused unit and extension-host suites.** Confirm exact scope contents in fixture Git commands independently of the implementation. Test real repos on Windows, macOS and Linux. Commit only owned implementation paths as `feat: resolve repository review scopes`; report uncommitted unrelated files without staging them.
- [ ] **Step 10: Review the boundary.** Slot 2 approves shared types/protocol and Slot 10 independently reviews the acceptance results. Slot 11 adds the working-change/file-tree happy-path UI scenario to its eventual real VS Code flow; do not call it a live UI pass until recorded and reviewed.

## Task 2: Stage, Unstage and Confirmed Hunk Discard (Features 29, 30, 32)

**Files:**

- Create: `src/git/patches/select.ts`, `src/git/patches/format.ts`, `src/git/patches/execute.ts`, `src/git/patches/discard.ts`
- Modify: `src/git/GitServiceImpl.ts`, `src/shared/git.ts` and `src/shared/protocol.ts` only with Slot 2-approved additions
- Create or modify: `src/commands/gitChanges.ts` and file/hunk menu handlers in the owning Svelte components
- Test: `tests/unit/git/patchSelection.test.ts`, `tests/unit/git/patchFormat.test.ts`, `tests/unit/git/patchValidation.test.ts`
- Test: `tests/integration/git/staging.test.ts`, `tests/integration/git/discard.test.ts`, `tests/integration/git/indexRaces.test.ts`
- Test: `tests/ui/flows/review-staging.spec.ts` (Slot 11 owns UI test changes)

**Interfaces:**

- Consumes: immutable snapshot/file/hunk IDs, validated `PatchSelection`, exact old/new blobs and status from Task 1; confirmation service from the host dispatcher.
- Produces: `stageFiles`, `unstageFiles`, `planPatch`, `applyPatch`, `discardHunk`; typed patch preview and success receipt that names affected files and new snapshot.

- [ ] **Step 1: Write failing file-stage/unstage tests.** Slot 10 tests stage-all-on-file behavior with both staged and unstaged edits, stage a new untracked file, stage deletion/rename/mode change, unstage a staged addition on unborn HEAD, unstage a staged modification while leaving working edits, unstage a staged deletion while leaving the file absent, and multiple selected files. Assert the index and worktree separately using object IDs and `git diff --cached` / `git diff` output. Ignored files and conflict entries are rejected or omitted with a clear explanation.
- [ ] **Step 2: Run and record focused red tests.** Ensure fixtures use dedicated temporary roots/indexes and never read or modify the developer's active worktree. Include a failure-injection hook in the Git runner to simulate timeout, rejected patch and concurrent index update.
- [ ] **Step 3: Implement whole-file staging safely.** Resolve the `FileId` from the snapshot to the trusted repo-relative path. Stage only selected regular file paths using Git pathspec handling that cannot split newlines/spaces or treat a leading dash as an option. Avoid path traversal and following a symlink outside the repo. For deleted paths and renames, let Git determine the index entries for the one selected path; preserve all unrelated index records. Batch one user selection in a single validated operation where the Git API allows it; return updated diff state after success.
- [ ] **Step 4: Implement whole-file unstage.** Restore only selected index paths to the correct base tree while preserving working-tree bytes. On an unborn branch, remove selected staged additions from the index and leave their working files untouched. Handle already-unmerged entries explicitly and safely block if index stages cannot be restored unambiguously. Never reset all paths or move HEAD.
- [ ] **Step 5: Write pure hunk-selection tests.** Slot 10 covers a single added/deleted line, several selected changed lines, interleaved add/delete blocks, unchanged context between selected changes, adjacent hunks at the minimum context distance, selecting only one side of a replacement, malformed row indices, duplicated/out-of-range IDs, zero-context hunks, and a hunk after earlier insertions/deletions. The expected patch must preserve exact old/new line counts and context.
- [ ] **Step 6: Implement patch selection on semantic diff rows.** The DOM does not define line identity. Map the selected changed-row range to old/new line coordinates from the snapshot's parsed hunk. A replacement with paired deletion/addition rows remains one replacement group when selected together; selecting only a deletion or addition is allowed only if Git's preimage/context makes it independently applicable. Include minimal unchanged context. Split independent selected ranges into independent patch fragments rather than absorbing unselected neighboring changes. Keep all file headers/mode/rename metadata required to match the chosen operation and no unrelated file paths.
- [ ] **Step 7: Prove patch formatting without Git mutation.** Add round-trip fixture tests for UTF-8 text, empty files, CRLF, mixed line endings, final newline and no-final-newline markers. Do not normalize line endings or invent a newline. Reject binary content, symlink targets, submodules, mode-only changes and ambiguous rename halves for partial hunk selection with an explicit typed explanation; whole-file stage remains available where safe. Text patch serializer must use a tested diff parser/serializer and include exact hunk counts, path quoting/rename headers and blob metadata. Slot 4 owns canonical diff parsing; share fixtures/types rather than writing a second parser.
- [ ] **Step 8: Plan patch as host-owned data.** `planPatch(snapshotId, selection, operation)` validates snapshot ownership, operation/source-side compatibility, exact changed-row selection and current preimage. It returns an expiring `planId`, selected-change summary and deterministic digest; it does not mutate. The host retains the serialized patch and trusted target path. The client cannot submit modified patch bytes, a path or a different operation at apply time.
- [ ] **Step 9: Apply stage/unstage through a Git-managed checked update.** First establish in a minimal integration spike which Git-native flow reliably checks and applies to the index without replacing unrelated concurrent changes, including split-index mode and an external Git process racing the editor. `git apply --cached --check` and `git apply --cached` use the index as their target and must both be checked; tests must observe the real resulting index, not infer success from exit code alone. If the race cannot reject a stale snapshot and preserve all unrelated staged entries, stop and ask Slot 2 to revise the interface/transaction plan before implementing any low-level `.git/index` replacement. Never copy a stale alternate index over a live index. Never delete `.git/index.lock` or overwrite a lock owned by another process. Keep the original index/worktree recoverable on every error.
- [ ] **Step 10: Guard each mutation against stale state.** Recheck expected HEAD, index fingerprint and selected file preimage immediately before applying. The patch executor must rely on Git's own index lock/atomic index update or another proven Git-supported transaction; the check and apply are not treated as one transaction until the race test demonstrates that guarantee. If state diverged, return `staleSnapshot`/`revisionConflict`, rebuild a fresh diff and leave the request pending for the user. After success, query Git for a new snapshot rather than patching old UI counters optimistically.
- [ ] **Step 11: Implement confirmed hunk discard.** Generate the reverse patch from captured index-to-working-tree hunk state, bind confirmation receipt to repository/snapshot/file/hunk and a short expiry, then recheck the exact target preimage after confirmation. Write only the selected file hunk; preserve staged index data and all other worktree edits. Stale/missing/expired confirmation returns without touching bytes. Binary, untracked-without-safe-partial-model, mode-only and conflict hunks may be discarded only as whole-file actions after a separate preview, or be explicitly unsupported. Never call `git checkout -- .`, `git reset --hard`, or an unscoped restore.
- [ ] **Step 12: Run the Git fixture matrix.** Cover concurrent index mutation, split-index configuration, active `index.lock`, interrupted apply, disk full/write error simulation, symlink/mode changes, renamed files, CRLF/no-newline, spaces, quote, Unicode and leading dash names, partial replacements, staged plus unstaged changes, and no-HEAD repositories. Assert index entries and worktree bytes before and after both success and each injected failure. Run on supported Git versions/platforms; if an environment limitation remains, report it as unverified rather than a pass.
- [ ] **Step 13: Record true staging UI evidence.** Slot 11 runs a fixture review in real VS Code and records file stage, one hunk stage, one selected-line stage (Task 3), and confirmed discard. After every action, the assertion reads repository status and index contents, not just the UI label. Capture screenshots/video for light/dark; verify confirmation text and keyboard focus. This evidence is pending until the test is run and human-inspected.
- [ ] **Step 14: Merge only after review.** Slot 2 reviews service/protocol boundaries, Slot 10 reviews the diff, fixture output and failure behavior, Slot 11 owns UI findings. Fixes go to Slot 3; tester agents never patch feature implementation. Conventional commit: `feat: stage and discard selected review changes`.

## Task 3: Selected-Line Stage and Unstage (Feature 31)

**Files:**

- Modify: `src/git/patches/select.ts`, `src/git/patches/format.ts`, `src/git/patches/execute.ts`, `src/git/GitServiceImpl.ts`
- Test: `tests/unit/git/lineSelection.test.ts`, `tests/unit/git/linePatch.test.ts`
- Test: `tests/integration/git/partialStaging.test.ts`, `tests/integration/git/partialUnstage.test.ts`, `tests/integration/git/partialRace.test.ts`
- Modify: `tests/ui/flows/review-staging.spec.ts` (Slot 11 owns UI scenario changes)

**Interfaces:**

- Consumes: Task 2's patch plan/execute path and stable semantic row identity. UI submits hunk-local inclusive changed-row selection, not rendered line-number arrays.
- Produces: exact line-granular stage/unstage by sending the same `PatchSelection` through the checked patch pipeline; after operation returns a fresh snapshot.

- [ ] **Step 1: Specify selection semantics in failing unit cases.** A selected changed row means the underlying add/delete line in the chosen semantic diff. A paired replacement can be staged together or, if selected as one side, only when the synthesized patch is valid against the current preimage. Show users which additions/deletions will move. Selection cannot span file IDs, snapshots or hunk IDs. Unchanged context clicks never become mutations.
- [ ] **Step 2: Cover patch coordinates and counts.** Slot 10 tests adding/removing lines before the selected hunk, sparse selections, selecting the first/last line, adjacent disjoint selection, context overlap, replacements, zero/one-line files, new/deleted files, CRLF, no-final-newline and a patch after previous hunk movement. Assert emitted headers' old/new counts and exact tree/index/worktree content.
- [ ] **Step 3: Implement pure patch maths.** Build patches from the source side and target side of the same snapshot. Recompute each fragment's old and new start/count from included context and selected changes; include standard no-final-newline marker exactly when the source lacks it. For unstaging, reverse selected staged diff against the current index while leaving working-tree bytes untouched. Do not adjust only a hunk line-number offset without validating actual preimage lines.
- [ ] **Step 4: Integrate with common checked executor.** Reuse Task 2's `planPatch/applyPatch`, stale checks, host-held patch contents, error mapping and snapshot refresh. Never create a second route that applies arbitrary patch text. If Git rejects a selected replacement due to context ambiguity, return a retryable refreshed-preview error; never broaden the selected range silently.
- [ ] **Step 5: Prove round-trip and failure behavior.** Stage a selection, assert selected changes appear in `git diff --cached` while all unselected changes remain in `git diff`; unstage selected changes and assert only that patch leaves the index. Inject stale HEAD/index/path and runner failures and assert no unrelated state changes. Include partial failure across multi-select batches; either atomic all-or-nothing or per-file receipts clearly reported, never a silent partial success.
- [ ] **Step 6: Run required coverage.** Slot 10 reports at least 95% lines/branches for pure staging math with meaningful boundary cases. Overall project coverage remains at least 85%. Coverage thresholds are not reduced for skipped branches or fixtures.
- [ ] **Step 7: Verify the keyboard and visual selection flow.** Slot 11 selects changed lines with keyboard and pointer, inspects the preview summary, confirms stage/unstage, and checks focus/ARIA state. Record a real VS Code UI artifact and repository assertions. Any visual mismatch against GitHub/Bitbucket is filed; no screenshot mockup substitutes for the live view.
- [ ] **Step 8: Independent review and handoff.** Slot 2 checks contract compatibility, Slot 10 signs off tests, Slot 11 signs off live evidence. Slot 3 addresses findings. Commit as `feat: stage selected diff lines` only after all applicable gates pass.

## Error and Retry Mapping

| Condition | Result code | UI response |
| --- | --- | --- |
| Git missing or uncallable | `gitUnavailable` | Explain how to install/configure Git and offer Retry |
| Repository/root missing | `notFound` | Prompt for a workspace/repository; do not create one implicitly |
| Non-Git workspace root | `notFound` or a typed discovery status | Keep other roots available; identify the folder needing a repository |
| Invalid/unsupported scope or unresolved base | `invalidInput` / `notFound` | Offer valid bases or a retry; never auto-choose an ambiguous ref |
| Snapshot or selected line is stale | `staleSnapshot` | Refresh diff and require new explicit selection/confirmation |
| Index has unresolved conflicts | `gitFailure` with localized actionable detail | Keep conflict entries unchanged and direct user to resolve in Git UI |
| Patch context mismatch | `staleSnapshot` | Refresh and preview; never auto-expand selection |
| Active index lock / concurrent Git operation | `gitFailure` or `staleSnapshot` | Leave lock untouched, wait/retry after Git finishes |
| Binary/mode/symlink partial hunk unsupported | `notAllowed` / typed unsupported result | Explain whole-file operation remains available where safe |
| Cancellation | `cancelled` | Keep state and selection; no false success toast |
| I/O/atomic update failure | `ioFailure` | Preserve Git's lock/recovery files; show Retry and diagnostics without raw paths/secrets |

Do not add error codes without Slot 2 approval. If the architecture's current code enum has no dedicated unsupported-selection code, use `notAllowed` with a stable localization key and safe structured reason.

## Fixture Matrix and Release Evidence

The throwaway repository fixture builder exposes helpers for commit, index stage, working-tree mutation, rename, branch/worktree creation, status and object-ID inspection. Every test has an isolated temporary directory and uses its own `GIT_INDEX_FILE` only when the scenario explicitly tests an alternate index. Cleanup only deletes the test-owned temp root.

Required representative cases include:

| Fixture | Expected behavior |
| --- | --- |
| Modified file with staged and unstaged changes in different hunks | Working scope shows unstaged only; staged scope shows index only; staging one hunk preserves the other staged and unstaged changes |
| Unborn branch with a staged new file | Staged diff uses empty-tree base; unstage removes index entry but keeps working file |
| Rename with edited destination | Old/new paths and content are kept distinct; whole-file stage preserves Git's rename inference; partial rename stage is rejected until explicitly supported |
| Unicode, spaces, tabs, quotes and leading-dash path | Correct display and exact mutation via NUL-safe paths; cannot become a command argument/flag |
| CRLF and missing final newline | No normalization or invented marker; exact bytes after stage/unstage/discard |
| Binary, symlink and executable-mode-only changes | No text patch corruption; whole-file behavior or explicit safe unsupported result |
| Concurrent external `git add`/index replacement during preview | Operation detects stale state or applies atomically without dropping unrelated entries; never replaces a newer index |
| Another process holds `.git/index.lock` | User lock remains untouched; operation returns actionable retryable failure |
| Linked worktree and second independent repository | Each repository uses its correct worktree index and scope; no common-dir aliasing |
| Multi-file operation with one invalid file | Document whether operation is all-or-nothing; no UI report of success for partial mutation |

For release, feature owners attach test reports and UI evidence paths to their task. Slot 10's independent test sign-off and Slot 11's inspected screenshot/video evidence are prerequisites for `Verified` in `FEATURES.md`. Slot 1 alone updates `STATUS.md` and calls a go/no-go. A Git staging implementation that passed unit tests but lacks live UI evidence remains unverified.

## Primary Git Documentation

- [git-apply](https://git-scm.com/docs/git-apply) â€” patch validation and cached/index application options; implementation must verify index race behavior empirically.
- [git-diff](https://git-scm.com/docs/git-diff) and [diff options](https://git-scm.com/docs/diff-options) â€” comparison scopes and NUL-delimited path/status output.
- [git-rev-parse](https://git-scm.com/docs/git-rev-parse) â€” resolving Git directories and repository paths.
- [git-worktree](https://git-scm.com/docs/git-worktree) â€” linked worktree layout and common/per-worktree state.
