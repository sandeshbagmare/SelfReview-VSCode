# T-001 foundation implementation report

Status: implementation complete; awaiting independent review, tester sign-off and merge. No product feature or release verification is claimed.

## Source and recovery

- Base: `2c0e2e369dfc0bc9d78abd0359483c34f8631165` from upstream main.
- Reused interrupted worktree `Documents/SelfReview-VSCode-worktrees/foundation`, branch `feature/T-001-foundation`.
- Preserved and continued inherited changes. Manager saved original tracked patch and untracked files in `Documents/SelfReview-VSCode-recovery-20261129` before this task.
- Commit: `7c5ed387f3143ca1d0f47649c4d591c1c98cea6d`.

## Implemented

- Exact dependency versions, synchronized lockfile metadata, `.node-version`/`.nvmrc` pinned Node 24.22.3 and npm 11.20.0 packageManager.
- Strict host/test TypeScript checks (including unused code) and real `svelte-check` for the active Svelte app; ESLint/Prettier, build and measured bundle budgets.
- Shared Result, Git/diff/remote/review/theme contracts; canonical remote DescriptionState is re-exported by review.ts rather than duplicated.
- Validated v2 review session contract, portable paths, canonical UTC dates, metadata and UTF-8 limits, duplicate entity/receipt checks, unsupported schema rejection, and strict comment-operation validation.
- Snapshot-bound `GitService.getFilePatch(snapshotId,fileId)` returning `Result<NormalizedFilePatch>`; validated `diff.patch` route provides its transport boundary. Git adapter implementation remains T-003.
- Canonical batch contract `ReviewBatchEnvelope {sessionId,expectedRevision,operations: ReviewSubmission[]}`; `ReviewSubmission {operationId,operation}`; `OperationReceipt {operationId,operationHash,appliedAtRevision,entityIds}`. ReviewStore applyBatch consumes that one envelope and returns ordered receipts with the accepted snapshot. This is an interface, not a persistence implementation.
- Removed bundled provider SDKs, credential commands, model settings and provider execution routes. Retained legacy schema/service sources for non-destructive migration work; they are disconnected from active host and not bundled.
- Active panel uses a validated dispatcher with workspace-trust and read-only guards and redacted unexpected errors. No legacy handler/store executes from webview messages or startup. Cryptographic nonce, local external CSS, no unsafe-inline/eval or remote executable resources.
- Svelte bootstrap transport has correlated responses, timeout and send-failure cleanup. Foundation shell clearly states that diff/comment tools are not integrated and exposes no feature capabilities. Manifest strings and shell copy are localized through tables.
- Kept publisher/name, MIT licence, original icon, public `selfreview.open`, version 0.1.3 and VS Code ^1.90.0. Build target is Node20 with @types/node20 and exact @types/vscode1.90.0, independent of build Node24.

## TDD and verification evidence

Initial inherited baseline: build/typecheck passed; 13/14 tests passed, with one source quote assertion failing after formatting; lint found an unused import. Replaced the brittle quoted-source match with whitespace/quote-neutral checks while retaining the artifact path requirement.

New validation suite ran red with 9 failures covering malformed operations, empty bodies, unknown nested patch fields, unsafe remote origins, NUL request IDs, canonical remote description shape and UTF-8 size errors; then green. Dispatcher/CSP suite ran red with six assertion failures against empty implementations, then all six passed. Theme additions ran red (unknown keys, schema/source snapshot), then green. Transport send failure test failed against the actual transport, then passed after error/deadline cleanup.

Fresh reproducibility/check sequence executed under Node24.22.3/npm11.20.0; full output in `T-001-checks-node24.log`, machine summary in `T-001-checks-node24.json`:

| Command | Result |
| --- | --- |
| npm ci --no-fund | Pass, locked install; zero vulnerabilities |
| npm run typecheck | Pass; tsc host/tests and Svelte 0 errors / 0 warnings |
| npm run lint | Pass |
| npm run format:check | Pass |
| npm test | Pass, 45 tests in 5 files |
| npm run build | Pass, host and external-CSS Svelte bundles |
| npm run check:bundle | Pass, host 13,375 bytes; webview JS+CSS 23,977 bytes gzip |
| npm audit --json | Pass, 0 vulnerabilities across production/development graph |
| git diff --check | Pass |

npm 11.20 reports esbuild and vsce-sign postinstall scripts unapproved by default. No global policy or permissions were changed; the optional prebuilt executables allow the fresh build to pass. Exact licence fields inspected: all direct dependencies/devDependencies MIT except TypeScript Apache-2.0 and @vscode/vsce MIT. Transitive licence review remains a release gate.

## Boundaries and risks

- This is Phase0 foundation, not a usable full review or 1.0 release. Core store operations/migration, Git adapter, diff/comment UI, providers, exports/viewers and other features remain their board tasks.
- T-002 owns coverage/CI/integration harness. No thresholds were changed or coverage claimed. No independent sign-off, OS matrix, Marketplace package, release or push performed by this task.
- Real VS Code launch/UI evidence is the separate tester's responsibility. No live UI or three-platform claim is made here.
- Legacy React and services remain in source only for incremental migration and are excluded/disconnected from the active Svelte bundle. Legacy CommentStore still has unsafe historical corruption behavior; it is never constructed by the foundation panel and must not be wired back. T-005 replaces it and migrates untouched comments.json.
- Bootstrap currently returns empty repository/session state with `diffState: unavailable` and an empty capability list. T-006 must replace that composition with actual T-003/T-005 initialization before feature sign-off.

## Changed files

```
 .gitignore                      |    1 +
 .node-version                   |    1 +
 .nvmrc                          |    1 +
 .vscodeignore                   |    6 +-
 README.md                       |  203 +-
 esbuild.js                      |   81 +-
 eslint.config.mjs               |   21 +
 package-lock.json               | 5529 +++++++++++++++++++++------------------
 package.json                    |   76 +-
 package.nls.json                |    5 +
 scripts/check-bundle.js         |   22 +
 src/commands/dispatch.ts        |   62 +
 src/extension.ts                |   37 +-
 src/panel/ReviewPanel.ts        |  484 +---
 src/panel/html.ts               |   20 +
 src/services/AiReviewService.ts |  251 --
 src/services/CommentStore.ts    |   78 +-
 src/services/ExportService.ts   |   31 +-
 src/services/GitService.ts      |  122 +-
 src/services/RulesLoader.ts     |   10 +-
 src/shared/diff.ts              |   82 +
 src/shared/git.ts               |  151 ++
 src/shared/i18n.ts              |   19 +
 src/shared/protocol.ts          |  256 ++
 src/shared/remote.ts            |   97 +
 src/shared/result.ts            |   40 +
 src/shared/review.ts            |  142 +
 src/shared/reviewValidation.ts  |  157 ++
 src/shared/theme.ts             |  197 ++
 src/shared/types.ts             |   72 +-
 src/shared/validation.ts        |  111 +
 src/store/ReviewStore.ts        |   40 +
 src/store/schema.ts             |  349 +++
 src/webview-svelte/App.svelte   |   61 +
 src/webview-svelte/main.ts      |    8 +
 src/webview-svelte/svelte.d.ts  |    5 +
 src/webview-svelte/transport.ts |   60 +
 src/webview/App.tsx             |   71 -
 src/webview/vscodeApi.ts        |    8 +-
 tests/unit/dispatcher.test.ts   |  105 +
 tests/unit/foundation.test.ts   |  215 ++
 tests/unit/theme.test.ts        |   94 +
 tests/unit/transport.test.ts    |   83 +
 tests/unit/validation.test.ts   |  198 ++
 tsconfig.json                   |   19 +-
 tsconfig.tests.json             |   18 +
 tsconfig.webview.json           |   20 +
 47 files changed, 5976 insertions(+), 3743 deletions(-)

```


## Fix round 1: strict enum and bounded-input review findings

Scope: Important findings 1 and 2 from `T-001-independent-review.md`; no feature expansion, branch switch, remote write, schema/service signature changes or manager board edits.

- Fix base: `7c5ed387f3143ca1d0f47649c4d591c1c98cea6d`.
- Fix commit: `d4c78c0bfbfa61089112ba5fd56b59996c8fd9e9`.
- All runtime enum comparisons now require an actual string. Removed `String(unknown)` coercion in protocol fields, provider identity, review description state, anchor mapping and theme base/source. Shared enum helper does not invoke coercion hooks.
- Dispatcher error boundary now encloses request identity extraction and parser execution, in addition to host initialization. Bad plain JSON gets a typed invalidInput response; unreadable identities are dropped safely; unexpected host failures retain the existing redacted error response.
- Added bounded traversal of plain JSON data before request dispatch and review-session validation. It counts decoded UTF-8 text/keys plus structural/literal bytes and escaped JSON bytes independently, without serializing the input or allocating a large encoded copy. Oversized strings are rejected using their code-unit lower bound before walking them. It rejects cyclic values, depths greater than64, undefined/functions/bigint/symbol values, nonfinite numbers, non-plain object prototypes and accessor properties without invoking getters or toJSON. Repeated noncyclic object references remain supported.

### Manager-approved input policy

| Boundary | Exact limit |
| --- | --- |
| Decoded request strings/keys plus structural/literal accounting | 1MiB +16KiB = 1,064,960 bytes |
| Separate escaped/serialized request hard ceiling | 6MiB +16KiB = 6,307,840 bytes |
| Remote HTTPS origin | 2,048 UTF-8 bytes, checked before URL parsing |
| Remote namespace segment or repository name | 256 UTF-8 bytes |
| Complete namespace path, including slash separators | 4,096 UTF-8 bytes and at most20 segments |
| Maximum traversed nesting depth | 64 |
| Persisted review document | Existing16MiB serialized ceiling retained |

The dual request budgets preserve every otherwise-valid1MiB description body, including quote/backslash-heavy Markdown and worst-case NUL escaping, while bounding work on the decoded incoming object. Oversized transport/metadata returns `sizeLimit`; malformed JSON shapes return `invalidInput`. The 16MiB persisted-review budget is separate and was not enlarged.

### Red/green evidence and final checks

1. Ran `npx vitest run tests/unit/validation.test.ts tests/unit/theme.test.ts tests/unit/dispatcher.test.ts` before the fix:16 failures reproduced all coercion classes, the escaped dispatcher promise,17MiB origin acceptance, origin/namespace overflow and missing overall request cap.
2. Added the identity-read defense regression and saw it fail as a rejected dispatcher promise before enclosing that work in the catch boundary.
3. Focused suites passed after the fixes. Added literal-byte checks for ASCII, multibyte text, surrogate pairs/lone surrogates, escapes, arrays/objects, independent decoded/serialized budgets, cycles/depth/non-JSON/getter hooks and repeated references. Exact2048-byte origin passes; next byte fails. Exactly1MiB escaped descriptions pass.
4. Fresh full verification under Node24.22.3/npm11.20.0, in `T-001-fix1-checks-node24.log` and `.json`:

| Command | Result |
| --- | --- |
| npm run typecheck | Pass; strict host/tests plus Svelte0 errors/0 warnings |
| npm run lint | Pass |
| npm run format:check | Pass |
| npm test | Pass,82 tests in6 files |
| npm run build | Pass |
| npm run check:bundle | Pass; host15,378 bytes; UI23,998 bytes gzip |
| npm audit --json | Pass,0 vulnerabilities |
| git diff --check | Pass |

Independent scoped re-review and live UI retest remain the manager/tester gates. Minor findings3(activity semantics) and4(safe diagnostics) were deliberately not changed in this fix round, per manager instruction. No product feature or release verification is claimed.

Fix diff:

```
 src/commands/dispatch.ts       |  57 ++++++------
 src/shared/protocol.ts         |  31 +++++--
 src/shared/reviewValidation.ts |   7 +-
 src/shared/theme.ts            |  10 +--
 src/shared/validation.ts       | 156 +++++++++++++++++++++++++++++++--
 src/store/schema.ts            |  17 ++--
 tests/unit/dispatcher.test.ts  |  22 +++++
 tests/unit/inputLimits.test.ts |  83 ++++++++++++++++++
 tests/unit/theme.test.ts       |  22 +++++
 tests/unit/validation.test.ts  | 193 +++++++++++++++++++++++++++++++++++++++++
 10 files changed, 546 insertions(+), 52 deletions(-)
```
