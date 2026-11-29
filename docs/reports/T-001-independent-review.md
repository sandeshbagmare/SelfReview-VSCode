# T-001 independent review

What this change does: Replaces the active legacy panel with an honest, non-writing Svelte foundation shell and introduces the shared Git, remote, review, theme and message contracts. It removes model-provider execution and credential commands, pins the toolchain and dependency graph, and adds validation and build checks for later feature work.

- Review date: 2026-11-29.
- Base: `2c0e2e369dfc0bc9d78abd0359483c34f8631165`.
- Reviewed head: `7c5ed387f3143ca1d0f47649c4d591c1c98cea6d`, branch `feature/T-001-foundation`.
- Integration target: `feature/selfreview-1.0.0`; this review does not authorize merging to main, publishing or feature verification.
- Authority read: planning `AGENTS.md`, `PROJECT.md`, `TASKS.md`, `STATUS.md`, `docs/plans/architecture.md`, the canonical comment contract, `T-001-foundation-brief.md` and `T-001-foundation-report.md`.
- Reviewed the supplied extended-context diff and all 47 changed paths, including all non-lock source changes and tests. Reviewed the lock graph through its root metadata, resolved sources, provider-package inventory and the supplied clean-install/audit evidence.
- Expected load: a local extension/webview and portable review documents within the architecture's explicit limits, with incoming JSON treated as untrusted. No multi-user server or completed review workflow is assumed.

**Verdict: fix Important findings 1 and 2 before integrating the foundation.** No Critical finding was established. The active shell is isolated from the legacy data-writing code, but the strict validation acceptance criterion is not yet met. Minor findings 3 and 4 are additional contract/diagnostic gaps to resolve before those boundaries are used by subsequent features.

## Important — must fix

### 1. Enum coercion accepts malformed JSON and can throw through the active dispatcher

**Paths:** `src/shared/protocol.ts:127-133,163,207,213,225`; `src/shared/validation.ts:91`; `src/shared/reviewValidation.ts:67`; `src/store/schema.ts:85-91`; `src/shared/theme.ts:90-97,169-176`; `src/commands/dispatch.ts:44-45,51-53`.

**What this is:** The shared validators convert several unknown enum values with `String(value)` before comparing them with an allowlist. The successful result then returns the original, unconverted object under a type that promises a string enum.

**Problem and reproduction:** With otherwise valid envelopes, `parseRequestEnvelope` accepts `diff.content` payload `{snapshotId:"s1",fileId:"f1",side:["old"]}` and `viewer.open` payload `{mode:["owner"]}`. A valid v2 session with `description.syncState:["unpaired"]` also returns `ok:true`. More seriously, plain JSON `viewer.open` payload `{mode:{toString:null}}` throws `TypeError: Cannot convert object to primitive value`. `dispatchRequest` calls the parser outside its catch, so the same input rejects the dispatcher promise instead of returning a typed validation error. This is reachable through the active panel message listener, even though the requested feature route itself is unavailable.

**Smallest fix:** Require `typeof value === "string"` before enum membership checks, or compare with explicit string literals, across all of these validators. Keep malformed-input failures inside the dispatcher error boundary as a second safeguard. Add cases for single-element arrays and an own non-callable `toString` property to the protocol, schema, operation and theme tests; assert that dispatch never throws for those JSON inputs.

**If skipped:** The foundation hands invalid values to future handlers as validated data, and a malformed webview request can escape the host's promised structured-error path today. Existing tests cover unknown string values and fields, but miss these wrong JSON types.

### 2. Remote origins bypass the promised input-size boundary

**Paths:** `src/shared/validation.ts:79-107`; `src/shared/protocol.ts:196-207,230-255`.

**What this is:** `validLocator` checks that the origin is an exact, credential-free HTTPS origin, but does not bound its length. The request parser has no outer byte limit to compensate.

**Problem and reproduction:** Build an origin as `"https://" + "a".repeat(17 * 1024 * 1024) + ".test"`, then put it in a valid `description.pull` locator with provider `"github"`, namespace `["owner"]`, name `"repo"` and number `1`. `parseRequestEnvelope` returns `ok:true` for this 17,825,805-byte origin. It also runs the URL parser before rejecting any size. This contradicts the brief's oversized-data rejection requirement and the architecture's requirement to reject oversized strings before dispatch. It does not cause an HTTP request in the current shell; the oversized message still crosses the advertised validation boundary and causes avoidable large allocations.

**Smallest fix:** Select and document a practical UTF-8 limit for remote origins and reject it before `new URL`. Add an overall request-size policy where requests enter the transport, without confusing it with the separate 16 MiB persisted-review limit. Return the canonical `sizeLimit` error and test both an oversized origin and the exact accepted boundary.

**If skipped:** Later remote routes inherit an unbounded trusted field, and repeated oversized messages can impose unnecessary memory and parsing work. The current tests cover credentials, path-bearing origins and HTTP, but do not exercise this limit.

## Minor — should fix

### 3. Activity entries do not yet enforce the planned semantic event contract

**Paths:** `src/shared/review.ts:101-109`; `src/store/schema.ts:212-238,316-330`.

**What this is:** The architecture calls for typed semantic activity events and typed entity references. The current contract instead has unrestricted `kind:string` and optional opaque `entityIds:string[]`.

**Problem and reproduction:** A valid revision-1 session with an activity entry `{id:"a1",operationId:"o1",operationHash:"h1",appliedAtRevision:1,kind:"",actor:{id:"u1",displayName:"User",kind:"user"},createdAt:"2026-11-29T00:00:00.000Z",entityIds:["never-created"]}` returns `ok:true`. The validator checks the receipt's revision and duplicate IDs, but accepts an empty/unknown activity kind and cannot distinguish a thread reference from a comment reference. This is a foundation contract gap, rather than a current shell write bug.

**Smallest fix:** Define the event-kind union and the typed reference/receipt rules before T-005 persists them; validate those variants in the schema. Explicitly model historical deleted-entity references or tombstones so a fix does not accidentally reject valid deletion history. Add a negative fixture for an unknown kind and fixtures for each valid current/historical reference form.

**If skipped:** T-005 and activity rendering must invent incompatible interpretations of data already declared valid, requiring another schema/interface change or permitting corrupt history to load silently.

### 4. Unexpected failures are redacted but lose all host diagnostics

**Paths:** `src/commands/dispatch.ts:8-12,51-60`; `src/panel/ReviewPanel.ts:51-65`.

**What this is:** The dispatcher correctly replaces an unexpected bootstrap exception with a generic localized error.

**Problem and reproduction:** Inject `bootstrap:async()=>{throw new Error("private-token-value")}`. The response is safely generic, as the existing dispatcher test verifies, but the exception is discarded and no redacted output-channel diagnostic is emitted. There is no logger/output callback in the context. This falls short of the architecture's explicit redacted output-channel requirement and will make real initialization failures hard to diagnose when service composition is connected.

**Smallest fix:** Inject a small diagnostic callback into the dispatcher context and compose it with a VS Code output channel. Record safe operation/error categories, never raw errors, tokens, authenticated URLs or private paths. Extend the existing failure test to assert one diagnostic and continued secret redaction.

**If skipped:** Users receive Retry without any safe evidence to distinguish a service failure from a programming fault. There is no demonstrated current data loss or credential disclosure from this omission.

## Spec compliance and quality assessment

| Requirement | Review result |
| --- | --- |
| Preserve identity, licence, icon, public command and provisional runtime floor | Preserved: manifest name `selfreview`, publisher `sandeshbagmare`, version `0.1.3`, MIT, `extension-icon.png`, only public command `selfreview.open`, and VS Code `^1.90.0`. `LICENSE` and the icon have no base-to-head changes. Marketplace spelling/installed compatibility remain release gates. |
| No bundled model providers or provider credential commands | Satisfied by the inspected source/build boundary. Provider service is deleted, credential registrations/settings/routes/UI removed, and the lock graph contains neither `openai` nor `@anthropic-ai/sdk`. No development-tool attribution was found in the inspected active source, manifest, README or lockfile. Historical legacy `origin:"ai"` data remains representable for migration. |
| Strict host and active Svelte TypeScript, lint and formatting | Configurations and scripts are present with strict/unused checks, Svelte checking, ESLint and Prettier. The intentionally disconnected React tree is excluded; this is not evidence that the legacy UI can be re-enabled. The author's exact Node 24 check evidence is recorded separately below. |
| Exact reproducible toolchain/dependency graph | All direct versions are exact; `.node-version` and `.nvmrc` pin 24.22.3 and `packageManager` pins npm 11.20.0. Lockfile v3 root dependency/devDependency objects match the manifest, and inspected resolved package locations use the npm registry. |
| CSP and isolated local assets | Restrictive default/script/style policy; cryptographic nonce; external local CSS; no unsafe-inline/eval or remote executable resources in the HTML policy; local resource roots restricted to media. Active bootstrap failures are redacted. Finding 4 covers missing diagnostics, not a CSP bypass. |
| Validated requests, operations and v2 review schema | Substantial field, UTF-8, date, duplicate-ID, portable-path and schema validation exists. Findings 1 and 2 block the promised strict boundary; finding 3 describes the incomplete activity contract. |
| Shared Git/remote/Result/review contracts | GitService, RemoteProvider, Result, canonical remote DescriptionState re-export, comment operations, batch envelope and receipt interfaces are present. `getFilePatch(snapshotId,fileId)` and the validated `diff.patch` request shape are present as approved. There is no claim that their services are implemented. |
| Honest non-writing Phase 0 shell | Satisfied by code inspection. Bootstrap advertises no capabilities, no repositories/session and `diffState:"unavailable"`; UI explains ongoing diff/comment integration. All non-bootstrap routes are rejected before service execution. |
| User data preservation and legacy isolation | No legacy store, filesystem write, Git mutation or credential operation is constructed or invoked by the active entry path. In-memory build graphs confirm that neither active bundle includes the legacy services or React tree. Real migration and race safety remain unimplemented downstream work. |

## Evidence and limits

I inspected `T-001-checks-node24.json` and the implementation report. They record Node 24.22.3/npm 11.20.0 clean install, strict type/Svelte checks, lint, format check, 45 tests, production build, bundle budgets and zero audit vulnerabilities. Those are author-supplied executed checks, not a new independent run or a substitute for tester sign-off. I did not repeat that same full sequence.

I ran focused, read-only source probes using the installed default Node **26.13.1**, with esbuild compiling the relevant TypeScript into memory (`write:false`). They confirmed the exact accepted malformed values, parser/dispatcher exception, oversized-origin acceptance and activity example above. These probes establish the JavaScript behavior; they do not establish Node 24/runtime-floor compatibility. No new test file, dependency install or generated output was written.

I also generated host and Svelte build metadata in memory using the actual entry points and Svelte plugin/options. Host inputs are the new shared validation/protocol/Result/i18n, dispatcher, HTML, panel and extension modules. Webview local inputs are shared i18n/validation plus Svelte transport/App/main. There are no legacy-service or `src/webview/` inputs in either graph. Manifest/lock metadata, preserved asset changes, exact HEAD and clean source status were read independently. The supplied review package includes a commit/stat preamble and wider hunk context than a default `git diff`; its file blob identities identify the same committed changes.

## Deferred behavior and reconnection risks

- **Actual Git discovery/diff/patch/staging/history, comments, persistence and migration:** outside T-001 under the explicit task boundary. Their absence is not reported as a regression in this authorized foundation shell. T-003, T-004, T-005 and T-006 must provide the actual vertical slice before any related feature is Verified.
- **Legacy CommentStore:** `src/services/CommentStore.ts:24-35` still clears memory on any load/parse failure, and `save()` can overwrite `comments.json`. This is inherited, disconnected code, so no new reachable user-data-loss path was found. Never reconnect it as the v2 store. T-005 must validate and migrate the untouched legacy input, preserve rejected bytes, and implement recovery/transaction safety.
- **Legacy Git/React/rules/export code:** retained as migration reference only. The old Git service has the old scope/parser/failure semantics and does not implement the new GitService contract; the React tree uses the old protocol and removed dependencies. Do not restore the old panel or import these classes as a shortcut to feature integration. Implement the new adapters and Svelte routes behind the shared boundaries.
- **Repository/session bootstrap, full theme environment/events, transport switching and usable UI:** the current shell does not compose those services. T-006 and the relevant later tasks must replace the empty bootstrap, provide typed results/events and validate end-to-end state before claiming a working product. The current ready message establishes connection only.
- **Coverage/CI/official host runner, live UI, performance/accessibility/security matrix, three operating systems, VS Code minimum/latest, transitive licence review and VSIX/release inspection:** remain the named tester/harness/release gates. This review is not approval to omit them or publish the shell.

Verdict: fix 1 and 2 first. Then obtain the applicable independent tester evidence and merge only through the designated integration branch. No implementation, branch, index, existing review data, publication or feature ledger was changed by this review.

Not checked: full-feature behavior, a real VS Code launch at this exact commit, browser/server behavior, three-platform/runtime compatibility, storage migration/races, or a Marketplace package. This report is the only intended file write.
