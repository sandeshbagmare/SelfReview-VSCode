# Commits and Remote Sync Implementation Plan

> For implementation slots: execute one task per branch and use independent review and tester sign-off before merge. Checkbox steps below are not evidence that a check has run.

**Goal:** Deliver features 33–37 and 39–46: branch commit browsing, safe message editing and pushing, and GitHub, Bitbucket and GitLab pull request description workflows.

**Architecture:** `GitService` is the only Git boundary. HTTP-only `RemoteProvider` adapters normalize provider data; an extension-host controller owns authentication and description state. The Svelte Commits and Overview tabs consume validated view models and never receive credentials or raw Git execution access.

**Tech Stack:** Strict TypeScript, VS Code authentication and SecretStorage, built-in HTTP/fetch through an injected transport, Svelte, Vitest, official extension-host runner, Playwright/Electron, throwaway Git repositories and a loopback HTTP fixture server.

**Spec:** Owner's SelfReview 1.0.0 Master Build Plan, sections 6.C–D, 8, 11, 13 and 14; `PROJECT.md`; `AGENTS.md`; `docs/plans/architecture.md`. This directory is a planning draft, not a source checkout. Exact legacy reuse is unverified until the original repository is available.

## Global constraints

- Preserve marketplace identifier `SandeshBagmare.selfreview` and MIT licence; use the specified Svelte default.
- All 13 assigned features remain in 1.0 scope. GitHub and Bitbucket are required in full. GitLab is planned and tracked; a time constraint cannot silently defer feature 39 or any other feature. Only the owner may approve a scope change.
- No built-in model providers, provider keys for code generation, development-tool attribution, telemetry collection or remote executable code.
- Remote-account credentials are used only for the user's explicit remote operations, through VS Code authentication when supported and SecretStorage otherwise. No credential enters review JSON, exports, webview state, URLs, logs or screenshots.
- No published-history rewrite or force push without a specific confirmation. Create a backup ref before every rewrite. Use explicit `force-with-lease` expectations; never use plain `--force`.
- Any Git or remote mutation requires host-side confirmation immediately before execution. The local owner-mode browser may use the same editor and preview capabilities as the extension. A read-only share/browser view receives no mutation routes, authentication state or secrets.
- Git state must not change because a commit row is viewed, a description is edited locally, or a pull request is paired.
- Unit and integration evidence plus live real-VS-Code evidence are required. No live accounts are used by automated adapter tests. Do not invent evidence or mark this draft Verified.

## Review focus

1. Another process changes HEAD, the index, the worktree, or the remote between confirmation and execution: reject the stale plan without touching unrelated work (C-02/C-03).
2. Root, empty, merge and signed commits: viewing must work; a message edit must preserve every tree and parent relationship and must not silently discard signatures or hook changes (C-01/C-02).
3. A remote description changes while a local draft exists: preserve all draft content and show a merge choice; never label a preflight check as an atomic conditional write (R-02/R-03).
4. Expired credentials, offline operation, cancellation after sending a write, and a rate limit: retain local work, use typed recoverable errors, and avoid ambiguous automatic write retries (R-01/R-02).
5. Forks, nested GitLab groups, multiple remotes or candidate pull requests, and hostile remote metadata: pair only an explicit verified repository/branch combination; escape text and constrain origins (R-01/R-03).

## File ownership and dependencies

| Path | Responsibility | Owning task |
| --- | --- | --- |
| `src/shared/commits.ts` | Immutable commit/history edit/push view models and requests | C-01/C-02/C-03 sequentially |
| `src/git/commits.ts` | Commit enumeration and per-commit metadata | C-01 |
| `src/git/history.ts` | Preflight, backups, isolated reword/amend and invariant checks | C-02 |
| `src/git/historyHelpers/` | Bundled sequence/editor/mapping helpers with argument and path validation | C-02 |
| `src/git/push.ts` | Explicit remote/ref push plans, lease and verification | C-03 |
| `src/git/GitService.ts` | Interface additions, merged with Slot 3 and Architect before consumers | C-01/C-02/C-03 |
| `src/shared/remote.ts` | Provider, pairing, snapshot and description models below | R-01 |
| `src/remote/RemoteProvider.ts` | Shared adapter contract below | R-01 |
| `src/remote/{github,bitbucket,gitlab}.ts` | Provider request/response translation only | R-01 |
| `src/remote/http.ts` | Bounded HTTP transport, origin restrictions and redacted typed failures | R-01 |
| `src/remote/authentication.ts` | VS Code session and SecretStorage adapter | R-01 |
| `src/remote/description.ts` | Pure three-way classification, draft/sync orchestration | R-02 |
| `src/commands/{commits,remote}.ts` | Trusted host controllers and confirmations | C-02/C-03/R-02 |
| `webview/app/commits/` | Commit list, inline message editor, step controls and push banner | C-01/C-02/C-03 sequentially |
| `webview/app/description/` | Markdown editor, preview, pairing, status and merge view | R-03 |
| `tests/unit/{commits,history,push,remote,description}.test.ts` | Pure/model/adapter tests | Corresponding task; tester owns independent additions |
| `tests/integration/{history,push,remote}.test.ts` | Real throwaway Git and local HTTP server tests | Corresponding task |
| `tests/fixtures/remote/{github,bitbucket,gitlab}/` | Sanitized recorded-shape API responses and documented provenance | R-01 |
| `tests/ui/{commits,description}.spec.ts` | Real extension/webview flows, screenshots and videos | Slot 11 after implementation |

Foundations must supply `Result<T>`, repository identity/snapshot types, a serialized store with expected revisions, message validation, localization, safe Markdown rendering, and the test scripts. No slot exposes an arbitrary Git command to a webview or bridge. Import paths are reconciled with the Architect once, before interface merge; these contracts are the required semantics.

## Contracts to merge first

### History additions to GitService

All OIDs are full-length, validated object IDs; do not assume SHA-1 length. `RepositoryId`, `SnapshotId` and `Oid` refer to the shared Git model. The service resolves repository paths; a webview supplies only IDs from the current host snapshot.

```ts
interface CommitSummary {
  readonly oid: Oid;
  readonly parentOids: readonly Oid[];
  readonly subject: string;
  readonly message: string;
  readonly authorName: string;
  readonly authoredAt: string;
  readonly fileCount: number;
}
interface CommitList {
  readonly snapshotId: SnapshotId;
  readonly baseOid: Oid | null;
  readonly headOid: Oid | null;
  readonly commits: readonly CommitSummary[];
}
interface HistoryEditPlan {
  readonly id: string;
  readonly repositoryId: RepositoryId;
  readonly snapshotId: SnapshotId;
  readonly branchRef: string;
  readonly oldHeadOid: Oid;
  readonly targetOid: Oid;
  readonly replacementMessage: string;
  readonly method: 'amend' | 'reword';
  readonly affectedCommitCount: number;
  readonly publication: 'unpublished' | 'published' | 'unknown';
  readonly signaturesAffected: boolean;
}
interface HistoryEditResult {
  readonly oldHeadOid: Oid;
  readonly newHeadOid: Oid;
  readonly backupRef: string;
  readonly rewritten: Readonly<Record<string, Oid>>;
  readonly requiresPush: boolean;
}
interface PushPlan {
  readonly id: string;
  readonly repositoryId: RepositoryId;
  readonly headOid: Oid;
  readonly remoteName: string;
  readonly destinationRef: string;
  readonly expectedRemoteOid: Oid | null;
  readonly mode: 'fastForward' | 'lease';
}
```

Methods are `listBranchCommits(repositoryId, snapshotId, signal): Promise<Result<CommitList>>`, `planMessageEdit(repositoryId, snapshotId, targetOid, replacementMessage, signal): Promise<Result<HistoryEditPlan>>`, `applyMessageEdit(planId, signal): Promise<Result<HistoryEditResult>>`, `planPush(repositoryId, signal): Promise<Result<PushPlan>>`, and `push(planId, signal): Promise<Result<{ remoteOid: Oid; verified: boolean }>>`. The host retains plans and invalidates them when inputs change; the view cannot construct an executable plan. Existing commit-scope diff APIs handle per-commit viewing.

### RemoteProvider and shared remote model

```ts
type ProviderId = 'github' | 'bitbucket' | 'gitlab';
interface RemoteRepository {
  readonly provider: ProviderId;
  readonly origin: string;
  readonly namespace: readonly string[];
  readonly name: string;
}
interface PullRequestLocator {
  readonly repository: RemoteRepository;
  readonly number: number;
}
interface RemoteBranch {
  readonly repository: RemoteRepository;
  readonly name: string;
}
interface PullRequestQuery {
  readonly repository: RemoteRepository;
  readonly source: RemoteBranch;
  readonly target: RemoteBranch;
}
interface RemoteRevision {
  readonly token: string;
  readonly mode: 'conditional' | 'preflight';
}
interface DescriptionSnapshot {
  readonly markdown: string;
  readonly revision: RemoteRevision;
  readonly updatedAt?: string;
}
interface PullRequestSummary {
  readonly locator: PullRequestLocator;
  readonly url: string;
  readonly title: string;
  readonly state: 'open' | 'merged' | 'closed';
  readonly source: RemoteBranch;
  readonly target: RemoteBranch;
  readonly reviewers: readonly { readonly id: string; readonly name: string }[];
}
interface PullRequestDetails {
  readonly summary: PullRequestSummary;
  readonly description: DescriptionSnapshot;
}
interface RemoteCapabilities {
  readonly descriptionWrite: boolean;
  readonly conditionalDescriptionWrite: boolean;
  readonly reviewerDisplay: boolean;
}
interface RemoteRequestContext {
  readonly signal: AbortSignal;
  readonly interactiveAuthentication: boolean;
}
interface DescriptionWrite {
  readonly locator: PullRequestLocator;
  readonly markdown: string;
  readonly expected: RemoteRevision;
}
interface RemoteProvider {
  readonly id: ProviderId;
  capabilities(repository: RemoteRepository): RemoteCapabilities;
  findPullRequests(query: PullRequestQuery, context: RemoteRequestContext):
    Promise<Result<readonly PullRequestSummary[]>>;
  getPullRequest(locator: PullRequestLocator, context: RemoteRequestContext):
    Promise<Result<PullRequestDetails>>;
  updateDescription(write: DescriptionWrite, context: RemoteRequestContext):
    Promise<Result<DescriptionSnapshot>>;
}
interface DescriptionState {
  readonly localMarkdown: string;
  readonly baseMarkdown?: string;
  readonly remoteRevision?: RemoteRevision;
  readonly pairing?: PullRequestLocator;
  readonly syncState: 'unpaired' | 'inSync' | 'localChanges' | 'remoteChanged' | 'conflict';
}
```

`origin` is a normalized HTTPS origin, with no user info, query or fragment. GitLab subgroups are separate namespace elements. Positive safe integer request numbers and all identifiers are schema validated. Revision tokens are opaque, non-secret and bound to the paired repository/request; no consumer treats a timestamp alone as a concurrency guarantee. The transport and credential resolver are injected into adapter constructors, not serialized in these models. Browser and static share modes expose no authentication or mutation endpoint.

## Board branch mapping

C-01 -> T-013; C-02/C-03 -> T-014; R-01 -> T-015; R-02/R-03 -> T-016. These plan IDs are checklist subdivisions only. The manager task board owns task states and exactly one feature/T branch per task.

## C-01: Branch history and per-commit review (33–35)

**Board branch:** `feature/T-013-commits`; C-01 is a checklist subdivision. **Consumes:** repository discovery, chosen base, immutable diff snapshots. **Produces:** `CommitList` and a commit-scope selection carrying the exact full OID.

- [ ] Add `branchCommits_includeAllReachableNonBaseCommits`, `rootCommit_hasFilesAgainstEmptyTree`, `emptyCommit_hasZeroFiles`, `mergeCommit_countsFirstParentFiles`, and `unicodeMetadataAndPaths_roundTrip` tests. A branch with two linear commits, one side-branch commit and a merge must list four commits exactly once, independent of current Working/Staged scope.
- [ ] Run the focused unit/integration tests and record expected failing assertions before implementation.
- [ ] Implement branch reachability as `base..HEAD`, deterministic topological ordering, and object-size-aware metadata parsing so multiline messages do not corrupt field boundaries. Unborn HEAD returns an empty list; detached HEAD labels its snapshot explicitly. Missing/ambiguous base opens the existing base picker instead of inventing a range.
- [ ] Count changed files relative to each commit's first parent; root compares with the object-format-aware empty tree supplied by Slot 3. Retain all parents in the model. Per-commit review uses that convention and labels a merge's first-parent comparison.
- [ ] Render the GitHub-style vertical rows specified in section 13: bold subject, author, relative time with absolute accessible label, short hash/copy button, file count and View diff. Display the same commit count on the tab and summary badge; Previous/Next follows the captured ordered list and restores the previous review scope on exit.
- [ ] Run unit, extension-host integration and live UI commit-view flow. Capture empty, root, merge and dark/light list screenshots; tester verifies badge and selected diff against real Git output. Submit a conventional commit and report evidence without marking Verified.

## C-02: Message amend/reword with recovery (36)

**Board branch:** `feature/T-014-history`; C-02 is a checklist subdivision and depends on C-01 plus the Git mutation queue. **Consumes:** `HistoryEditPlan`; **Produces:** backup ref, verified OID mapping, host store event and Push changes state.

- [ ] Add failure-first tests: `amendChangesOnlyMessageAndCommitter`, `rewordRootAndEmptyCommit_keepTrees`, `rewordMerge_preservesParentsAndResolvedTree`, `dirtyIndexOrWorktree_refusesWithoutStash`, `staleHead_refuses`, `otherWorktreeRef_refuses`, `cancelAndHookFailure_leaveOriginalRefAndWorkUnchanged`, `signedCommit_requiresExplicitResignDecision`, and `messageWithQuotesNewlinesAndShellSyntax_isLiteral`.
- [ ] Create a `HistoryEditPlan` only in a trusted workspace on a named local branch with a clean index/worktree, no unmerged entries, and no active merge/rebase/cherry-pick/bisect. Serialize by common Git directory; inspect all worktrees for the branch/ref and recheck state immediately before applying. Do not auto-stash, move tags/other branches or rewrite remote refs.
- [ ] Show the inline editor in its commit row. Reject an empty message; preserve multiline content literally. Save opens a confirmation identifying target, descendant count, publication status, backup, and whether signatures will be replaced. Unknown publication state gets an explicit explanation. Do not change Git on editor Save before confirmation.
- [ ] Create `refs/selfreview/backups/<operation-uuid>` pointing at the exact old HEAD using a create-only ref update. Keep this recovery ref after success or failure; do not prune it automatically. Store only IDs/OIDs in the review activity, never message-file paths or credentials.
- [ ] Perform the rewrite in an extension-owned detached temporary worktree at old HEAD. Current tip uses amend with message from a protected temporary file, `--only` and no included paths. Older commits use interactive reword; root uses root mode and a merge target changes only that merge's message action. Bundled helpers edit only validated Git-generated todo/message files; message text is never interpolated into a shell command. Disable automatic update of other refs, autostash and autosquash for this operation. Preserve normal hooks and configured signing behavior; a helper used to capture Git's rewrite mapping must chain the user's existing hook rather than silently disabling it.
- [ ] Preserve initially empty commits and commits made empty by replay. Rebase with merge topology retained, then verify a complete old/new mapping: every affected tree, parent topology, author identity/date, unchanged messages and tip tree match the original; only the chosen message and expected committer/signature metadata may differ. A failed hook, conflict, incomplete mapping, changed tree or unexpected hook mutation aborts the isolated operation and leaves the user's branch untouched. In particular, do not publish a re-created merge tree that lost a manual resolution.
- [ ] Signed affected commits require an explicit re-sign choice and working configured signing; never silently strip signatures. A rejected/cancelled signing operation leaves the original branch unchanged. If a Git version cannot satisfy the invariant for a history shape, return an actionable unsupported-operation failure, preserve the backup and classify this as a feature-36 release finding for triage rather than declaring complete coverage.
- [ ] Before publishing the new local tip, recheck original branch, HEAD, all worktrees and clean-state fingerprints. Compare-and-swap only that branch from old HEAD to new HEAD. The tip tree is identical, so the user's index/worktree content remains unchanged. If the ref changed concurrently, retain the isolated result/backup for diagnosis and reject; do not reset the user's checkout.
- [ ] Remap review commit references through the verified mapping in a revision-checked store update. If persistence fails after the ref update, report the new OID and backup, reload Git and offer session-reference recovery; never claim the edit failed without revealing the actual Git result.
- [ ] Run focused integration against root/empty/linear/merge/signed fixtures and a custom hook; verify every tree, original content hash, index entry and recovery ref. Slot 11 records edit, confirmation, new message and push banner. Submit for independent review; do not remove a test that exposes a merge/signing limitation.

## C-03: Explicit push and force-with-lease (37)

**Board branch:** `feature/T-014-history`; C-03 is a checklist subdivision and depends on C-02 plus remote discovery. **Consumes:** current full HEAD OID, upstream and rewrite records. **Produces:** confirmed push result verified through the remote, or a recoverable ambiguous/rejected outcome.

- [ ] Add `fastForwardPush_matchesBareRemote`, `rewrittenPush_requiresConfirmationAndExactLease`, `remoteMovesAfterPlan_leaseRejects`, `backgroundFetch_doesNotWidenLease`, `wrongRemoteOrBranch_refuses`, `cancelledOrTimedOutPush_requiresReadback`, and `offlineRewrite_doesNotOverwriteUnrelatedRemoteHistory` tests using a local bare remote plus two independent clones.
- [ ] Resolve a configured remote and full destination ref, and ask for an explicit choice when upstream is absent or ambiguous. Validate ref format and remote identity through GitService. Capture `ls-remote`'s exact destination OID in the push plan; changing a tracked remote ref in the background cannot refresh that expectation. Do not infer permission from a stale tracking branch.
- [ ] Determine fast-forward from the current remote OID and current local DAG. A rewritten push is eligible only when the observed remote OID matches the original rewrite expectation or an explicitly confirmed old mapped ancestor; unrelated/new remote history blocks and requires reconciliation. Offline edits retain `unknown` publication state and cannot acquire overwrite permission just by observing the latest remote later.
- [ ] Display the Push changes banner with the selected destination and a plain explanation when rewritten history needs a lease push. Confirm the exact rewrite push at action time. Revalidate plan and HEAD after confirmation.
- [ ] Push one explicit OID-to-full-ref refspec. For a rewrite pass `--force-with-lease=<full-ref>:<expected-oid>`; never plain force or an implicit/broad lease. Do not push extra configured refs/tags or delete remote refs. Git uses its normal credential mechanism; remote HTTP tokens are not passed into Git arguments or URLs.
- [ ] Read back the destination OID and compare with the pushed OID. Only a matching readback is a verified success. A successful push whose readback is offline remains verification pending; uncertain network outcomes trigger readback before any user-requested retry. A lease rejection leaves local work and backup intact and offers Fetch/review guidance.
- [ ] Run local bare integration including the second writer racing the confirmed plan, then the real-VS-Code UI flow. Tester checks the remote commit message and OID independently. No live hosted push is needed for automated acceptance.

## R-01: Provider adapters, pairing lookup and remote authentication (39–40,46)

**Board branch:** `feature/T-015-remotes`; R-01 is a checklist subdivision and depends on shared contracts and host command validation. **Consumes:** selected Git remote identities and injected HTTP/authentication services. **Produces:** normalized candidates/details, typed errors and provider capabilities. GitLab is implemented and tested in the same contract; any proposed deferral returns to the owner via the manager.

- [ ] Add fixture tests for GitHub, Bitbucket and GitLab: open/merged/closed requests, zero/multiple candidates, fork branch identity, nested namespaces, pagination, missing descriptions/reviewers, malicious Markdown/name/URL values, 401/403/404/409/412/429, malformed JSON, timeout and cross-origin redirect/pagination links. Include a fake token and assert it never appears in view messages, persisted review data, errors or captured logs.
- [ ] Implement pure remote URL detection for HTTPS, SSH and SCP-style remotes; derive known cloud provider only from exact approved host names. Ignore credential-bearing URL user info and never echo it. Other hosts need an explicit provider/HTTPS-origin choice; do not send credentials to a host inferred from untrusted PR metadata.
- [ ] Implement GitHub list/get/update via `/repos/{owner}/{repo}/pulls[/{number}]` with update JSON `{body}`; Bitbucket Cloud via `/2.0/repositories/{workspace}/{repo}/pullrequests[/{number}]` with update JSON `{description}`; GitLab via `/api/v4/projects/{encoded-project-path}/merge_requests[/{iid}]` with update JSON `{description}`. Encode each logical path/parameter exactly once. Preserve Markdown, map null to empty description, and normalize only provider state names, not body content. Adapter tests compare exact methods, encoded URLs and request bodies with recorded-shape fixtures.
- [ ] Filter candidates by exact source repository + branch and target repository + branch, including forks; retrieve all needed pages. Zero candidates is a normal unpaired state. Multiple candidates require a picker showing repository, branches and request number. Pairing never creates a request or changes remote metadata. Validate user-pasted PR URLs through the same explicit provider/host checks.
- [ ] Use injected VS Code `authentication.getSession` for an installed provider that declares the supported scopes. Resolve silently for refresh; interactive creation occurs only after Sign in or an explicitly requested authenticated operation. GitHub's installed authentication provider is preferred. For absent Bitbucket/GitLab providers, prompt securely for the documented supported remote-token credential form and store it only through SecretStorage keyed by provider, normalized origin and account. Do not implement obsolete password schemes or guess scope names; pin the credential forms and least scopes to the provider documentation version in `DEPENDENCIES.md` before implementation merge.
- [ ] Expose sign-in state, sign-out/revoke-local-credential and insufficient-scope recovery without showing tokens. Session change events invalidate cached HTTP credentials. Public reads need no token; writes require the provider's documented request-edit permission and an explicit user action.
- [ ] Bound JSON response size, validate response schemas, use finite cancellation-aware request timeouts, and constrain redirects/pagination to the configured API origin. Never forward authorization to another origin. Retry only idempotent reads with a bounded rate-limit-aware policy; never automatically replay a potentially accepted update after a timeout. Error text contains provider/status/action guidance, not raw headers or credential-bearing request objects.
- [ ] Run every adapter against a loopback HTTP fixture server with no live accounts. Capture fixture provenance/date and fake-account names; do not call a provider fixture a live smoke test. Optional manual authenticated provider smoke tests require a disposable owner-authorized request and no secret in screenshots.

## R-02: Description state, templates and conflict handling (41–45 host behavior)

**Board branch:** `feature/T-016-description`; R-02 is a checklist subdivision and depends on R-01/schema contracts. **Consumes:** `DescriptionState` and fetched `PullRequestDetails`. **Produces:** revision-checked local drafts and explicit pull/push transitions.

- [ ] Add `classifyDescription(base, local, remote)` tests with exact content: `(A,A,A)->inSync`, `(A,B,A)->localChanges`, `(A,A,B)->remoteChanged`, `(A,B,C)->conflict`, and `(A,B,B)->inSync` after acknowledging the matching remote revision. Empty and Unicode bodies must round-trip without trimming. Add `pairingPreservesDraft`, `newDraftDuringPush_survives`, `remoteChangesBeforeWrite_conflicts`, `writeTimeout_keepsDraftAndRequiresReadback`, `preflightMode_doesNotClaimAtomicity`, and `unknownTemplateVariable_isActionable`.
- [ ] Implement pure classification and an orchestration controller using store expected revisions. Keep `localMarkdown` and the last acknowledged `baseMarkdown`/remote revision in the canonical session. A fetched conflicting remote body is transient merge-view state and is refetched after reload; secrets and auth state are never persisted here.
- [ ] Pair explicitly and fetch a baseline. If there is a local draft, offer Use remote or Keep local in the merge view; never overwrite merely because pairing succeeded. Templates come from an explicit user selection of a packaged template or a workspace Markdown file selected through the host. Template substitution uses a fixed documented variable allowlist such as title, source branch and target branch; no expressions, executable includes or silent unknown variables. Preserve a populated draft until the user confirms replacing it.
- [ ] Pull re-fetches the paired request. Clean local state may accept remote content; local changes open Base/Local/Remote panes and explicit Use local, Use remote or Edit merged result actions. No conflict-marker text reaches the remote automatically. Applying a merge changes the draft only; pushing remains a separate action.
- [ ] Push captures a draft/session revision, refreshes the remote, compares its paired revision/body with the acknowledged base, and opens the merge view on any divergence. Only adapters with documented and fixture-covered conditional write support may advertise `conditionalDescriptionWrite`. A GET ETag alone is not proof that PATCH/PUT honors `If-Match`; unverified endpoints use preflight mode.
- [ ] Conditional mode sends the captured precondition and treats 409/412 as conflicts. Preflight mode refreshes immediately before the explicit push confirmation and checks again before the write; explain that the provider cannot guarantee exclusion of concurrent edits. Read back after every write. The remaining read/write race is a documented provider limitation, not an atomic guarantee; tester/reviewer must classify it before release and any stronger scope promise needs owner adjudication.
- [ ] On success acknowledge the exact sent Markdown and returned/read-back revision as the new base. If the user edited the local draft while the request ran, retain the newer draft and classify it against the sent base. On uncertain timeout/cancellation do not advance the base or retry automatically: re-fetch and compare before presenting a retry. If readback differs, retain local content and enter conflict state.
- [ ] Test all transitions against the fixture server, including a remote edit injected between GET and write and a local store edit during the request. Confirm that only description/body is sent: title, reviewers, state and branches are never written by this feature.

## R-03: Overview description and PR metadata UI (41–46 view behavior)

**Board branch:** `feature/T-016-description`; R-03 is a checklist subdivision and depends on R-02/shared theme/Markdown components. **Consumes:** validated public description/PR state. **Produces:** host intents only; no direct HTTP, secret input, or Git calls from the webview.

- [ ] Add component/controller tests for edit/preview, template insertion confirmation, draft persistence, sync chips, disabled unavailable actions, keyboard focus after save/cancel, merge choices, zero/multiple PR candidates, expired-auth action and safe links. Empty preview and network failure retain the editor content.
- [ ] Build the section-13 description card: Edit, Markdown editor/live preview, In sync / Local changes / Remote changed chips, Pull description and Push description. Conflicts display the small three-way merge view and an accessible Conflict label. Use the shared localized strings and sanitize Markdown through the shared renderer.
- [ ] Show PR link, state and reviewer names/initials from normalized data. Use text for names and generated initials rather than loading remote avatars automatically. Validate link scheme/origin in the host before opening through VS Code. Offline/no-remote/unpaired states have one sentence and an actionable Pair/Retry/Sign in control; no blank panel.
- [ ] Record description activity entries without tokens or redundant copies of full bodies. Apply section-13 motion/reduced-motion settings, all built-in themes, screen-reader labels and keyboard order. Keyboard-only editing and merge selection must return focus to a predictable originating control.
- [ ] Slot 11 drives the real VS Code window against the injected fixture server: pair, type/preview/template, save, push, verify server body, inject a remote edit, show conflict, merge, pull, sign-in failure, then recover. Capture light/dark Overview editor, status and merge screenshots with videos. Compare with the supplied GitHub/Bitbucket references; owner visual approval remains a separate release gate.

## Verification commands and evidence contract

After foundations installs and names the scripts, each task runs focused Vitest files, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test:integration -- <suite>` and its Slot-11 UI flow through the documented harness. These names are required foundation script contracts, not commands claimed to exist today. On Windows use `npm.cmd` where the PowerShell execution policy blocks `npm.ps1`. Each task report records exact command, version/OS, exit code, test counts, coverage where applicable, fixture commit/OIDs, changed paths, screenshot/video paths and unresolved findings. The manager may only transfer a tester's actual sign-off into `STATUS.md`.

## Independent task acceptance review

For each C-01, C-02, C-03, R-01, R-02 and R-03 task, the implementer supplies a task report and its changed paths/diff. A second slot, not the implementer, checks every acceptance item against both this plan and the diff, verifies the named automated evidence exists, and returns either `APPROVED` or specific `FINDINGS` with file/path, reproduction or missing evidence, and expected behavior. Slot 10 checks the pure/integration layers; Slot 11 independently checks that task's visible path on a real VS Code instance after feature merge. Neither slot alters the implementation. A finding returns to the owning slot for correction and scoped re-review. The task remains not done until the reviewer approves the implementation and the tester records passing evidence with artifact paths; a checklist, review of a plan, or this subagent's self-review is not implementation acceptance. R-03 additionally waits for the browser owner/read-only capability split and local server capability policy from the web-view task; the owner local browser may mutate only through confirmed host routes, while all readonly share requests must fail closed for Git and remote mutations.

## Sources reviewed and remaining validation

Official reference pages were reachable through the web tool on 2026-11-29. No live provider, runtime test, credential setup or source checkout was verified by this planning task.

- [Git commit](https://git-scm.com/docs/git-commit) documents amend and message-file options; [Git rebase](https://git-scm.com/docs/git-rebase) is the implementation reference for interactive reword, empty commits and merge handling. The isolated rewrite plus unchanged-tree checks are project safety decisions, not a promise that rebase automatically preserves manual merge resolutions.
- [Git push](https://git-scm.com/docs/git-push) documents explicit expected-OID leases. The plan deliberately freezes the expectation instead of relying on mutable remote-tracking state.
- [VS Code authentication and SecretStorage API](https://code.visualstudio.com/api/references/vscode-api) is the host credential boundary.
- [GitHub pull request REST API](https://docs.github.com/en/rest/pulls/pulls), [Bitbucket Cloud pull request REST API](https://developer.atlassian.com/cloud/bitbucket/rest/api-group-pullrequests/) and [GitLab merge request REST API](https://docs.gitlab.com/api/merge_requests/) identify the provider endpoints. Exact authentication forms, current least scopes, API version headers, conditional-update support and response schema fixtures must be pinned to the relevant official version during R-01; this plan does not assume write preconditions absent that verification.

## Current readiness

Planning complete; implementation and all test statuses remain pending. Immediate dependency: obtain the original Git checkout/history, merge the shared foundations, and install the reproducible test toolchain. The unavailable desktop automation helper blocks real-VS-Code UI evidence until repaired or an equivalent authorized Electron test route is established. No credential is needed at this planning stage.
