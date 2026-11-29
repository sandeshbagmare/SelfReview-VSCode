# Local, Full-Screen, and Static Review Viewer Implementation Plan

> For agentic workers: Use the task-by-task implementation workflow assigned by the manager. Each task ends with an independent test and review. Do not claim UI verification until Slot 11 records real-window evidence.

**Goal:** Serve the same Svelte review interface in a full-screen VS Code tab, a capability-scoped localhost browser session, a read-only share session, and an offline static HTML export.

**Architecture:** Keep one Svelte application and share its domain components across VS Code, browser, and static entrypoints. Each entrypoint injects a transport with an explicit capability set; the loopback host validates requests and delegates allowed operations to the canonical dispatcher, while static export contains only a validated immutable review projection and disables mutations.

**Tech Stack:** Strict TypeScript, Svelte, VS Code webview API, Node HTTP server, browser Fetch/EventSource or architecture-approved event transport, Vitest, official VS Code extension runner, Playwright Electron/browser.

**Spec:** Owner's SelfReview 1.0.0 master build plan, features 59–62 and sections 13–15; shared contracts in docs/plans/architecture.md; quality evidence contract in TESTING.md; agent rules in AGENTS.md.

## Global Constraints

- Use existing marketplace identifier SandeshBagmare.selfreview; minimum VS Code version stays ^1.90.0 unless owner approves a change.
- Use Svelte, MIT, local-only browser serving, and telemetry off.
- Browser listener binds only to loopback; share mode is read-only and every token is scoped to one repository/session.
- The package ships no remote code; webview uses a strict CSP; untrusted review content is data and safely rendered.
- Git and remote mutations require the canonical host dispatcher and explicit VS Code confirmation; if confirmation cannot be shown, report the capability as unavailable in browser mode.
- No network requests, writable operations, secret material, absolute workspace paths, submissions, or recovery files are included in a static share.
- Planning material is not feature completion. Preserve project-wide coverage, independent review, extension-host, live UI, accessibility and security gates.

## Review Focus

- URL fragment tokens can leak through logs, history, navigation or referrers: tests prove one-time in-memory exchange, redaction, and removal from the visible URL.
- Malformed/hostile Host, Origin, forwarded-host or path values can target another listener or escape the packaged asset root: integration tests reject these before filesystem access.
- Browser token reuse across repositories/sessions can expose unrelated reviews: tests prove capability-to-root/session binding and revocation.
- Escaping the static data container with </script>, Unicode separators or crafted paths can execute code or corrupt the document: browser tests assert inert rendering and zero network activity.
- Multiple workspaces and shutdown/restart can leave a listener or event stream attached to the wrong review: integration tests prove isolation, replacement, cancellation and disposal.

---

## Files and boundaries

- src/server/ViewerServer.ts: loopback bind, per-session capability creation/revocation, lifecycle and disposal.
- src/server/routes.ts: fixed packaged-asset and API route table; no general filesystem or directory-listing endpoint.
- src/server/hostValidation.ts: normalized Host/Origin/fetch metadata checks and URL decoding validation.
- src/server/capabilities.ts: cryptographic one-time bootstrap values, in-memory session credentials, repository/session/action scopes.
- src/server/staticReviewHtml.ts: serialize a read-only projection and embed the built Svelte app into one offline HTML file.
- src/shared/viewer.ts: ReviewSnapshot, ViewerCapabilities, ViewerBootstrap, browser API/event types, and bounded serialization schema, aligned by Slot 2 with architecture.md.
- webview/app/transports/{vscode,browser,static}.ts: implementations of architecture's ReviewTransport contract. Static returns immutable state and rejects every write locally; server validation remains authoritative.
- webview/app/entry/{panel,browser,static}.ts: small bootstraps that provide the relevant transport/capability mode to the same Svelte app.
- webview/app/App.svelte and feature components: consume typed transport and capabilities; no entrypoint checks scattered through feature logic.
- tests/unit/server/: serializer, URL/host checks, capability and CSP tests.
- tests/integration/viewer-server.test.ts: server, lifecycle, root scoping, auth and hostile request cases using temporary repositories only.
- tests/integration/static-viewer.test.ts: generated-file schema, self-containment, CSP, token/data exclusions.
- tests/ui/{vscode-fullscreen,browser-viewer,static-viewer}.spec.ts: real application flows with videos and every-step screenshots.

Slot 2 approves shared ReviewSnapshot, protocol, and capability types before Slot 9 implements server/UI adapters. Slot 7 owns the separate printable feature-50 HTML report; this plan owns only the interactive full-app feature-61 HTML export. Reuse Slot 5's Markdown renderer and any approved shared HTML escaping/JSON serialization utilities; do not fork escaping behavior.

## Transport and authorization contract

The shared bootstrap contains the canonical ReviewSession, current immutable DiffDocument metadata/content handles, selected repository metadata, theme environment, and capabilities. It never contains credential values, absolute roots, raw Git command strings or raw arbitrary paths for the browser to dereference. Diff access uses architecture-owned opaque file/snapshot IDs; the dispatcher resolves them against the selected snapshot.

- VS Code panel and full-screen tab use the VS Code host transport; both call the same validated protocol version 1 dispatcher and differ only in presentation/full-screen title and lifecycle.
- Local browser owner mode uses a capability-bound browser transport. It supports the common viewer and only operations explicitly present in its capabilities. Comment/store changes go through the normal revisioned dispatcher. Git or remote actions are available only if the dispatcher can show and await the same explicit VS Code confirmation as the panel; otherwise the UI disables them and explains to continue in VS Code.
- Read-only share mode receives a separate capability, repository ID, session ID and expiry/revocation state. The server exposes bootstrap/read/diff/event operations for this capability and denies comment, theme-persistence, Git, remote, bridge, and export-to-disk mutations, even if a client fabricates a request. Local-only ephemeral view preferences may remain in browser memory.
- Static mode has an immutable snapshot transport. It supports navigation, filters, theme selection in memory, comments display and printing; all edits, commands, and network access are absent/disabled. It does not contain the localhost token or agent submissions.

All request/response bodies follow the discriminated protocol defined in architecture.md, with runtime schema validation, size bounds and expected revision checks. Browser state events must be ordered by revision/sequence; stale results are discarded after session changes. The server handles only fixed routes and IDs; it must never convert a caller-provided URL path to a general disk path.

## Local server and token lifecycle

Bind an available ephemeral port explicitly on 127.0.0.1; optionally bind IPv6 loopback only when separately covered by tests. Never bind 0.0.0.0, an interface address, or a wildcard host. The copied link targets an explicit loopback address. Server diagnostics omit URL capability values, request bodies, comments and credentials.

Create unguessable random capability bytes with the platform crypto API. Store only a short-lived, one-use bootstrap capability and active session credentials in memory. Generate the copied link with the one-use value in the URL fragment; fragments are not sent in HTTP requests. On first-party page load, the packaged browser bootstrap reads it once, POSTs it to the fixed exchange endpoint, immediately erases it using history.replaceState, and retains only the returned short-lived session token in memory. Send that token in an Authorization header, never in a URL, Referer, request log, web storage, or HTML. The server never logs raw headers. Apply Referrer-Policy: no-referrer, Cache-Control: no-store, X-Content-Type-Options: nosniff, and a restrictive CSP to viewer/API responses.

Validate request Host against the exact loopback host and bound port before route selection. Validate Origin against the exact computed loopback origin on every POST and reject null, wildcard, mismatch, unexpected forwarded-host headers, credentials in the URL, malformed encoding and unsupported methods. For state-changing POSTs also require Sec-Fetch-Site: same-origin where supported and a bounded JSON content type/body. Use constant-time comparison for capability secrets. Scope each token to repository/session, mode, allowed operations and expiry; revoke on user close, workspace close, session switch, extension shutdown, explicit stop, or expiry. Apply per-token request/body limits and reject replayed one-time bootstrap values. Never expose arbitrary files, .. paths, file URIs, external image URLs, directory indexes, or hidden review store/recovery contents.

Prefer a one-shot link/token exchange and a single browser-origin server for the chosen selected session, with independent in-memory capabilities per browser. Selecting another root/session invalidates old capabilities and emits a visible session-expired state. If implementation chooses one server per repository, apply the same lifecycle/isolation rules and dispose each listener independently.

The browser server serves only hashed/bundled assets from a fixed manifest compiled at build time; normalize and decode paths once, reject encoded slash/backslash, NUL, parent segments, double encoding and non-manifest resources before asset lookup. Never join unchecked route text onto an asset directory. API is same-origin only; no permissive CORS. Disable request logging or implement a redacted allowlist.

## Board branch mapping

V-01 full tab/local server maps to `feature/T-021-viewer`; V-02 static export maps to `feature/T-022-static`. These are checklist sections on the existing board task branches.

## Tasks

### Task 1: Shared app shells and full-screen VS Code view (feature 59)

**Files:** webview/app/transports/vscode.ts, webview/app/entry/panel.ts, webview/app/entry/fullscreen.ts, common Svelte app files; extension command registration and build config through Slot 2's assigned handoff window; tests/integration/review-view.test.ts, tests/ui/vscode-fullscreen.spec.ts.

**Interfaces:** ReviewTransport.bootstrap(): Promise<Result<ViewerBootstrap>>; request(request): Promise<Result<ResponsePayload>>; subscribe(listener): Disposable; dispose(): void. Feature modules accept { transport, capabilities, locale, theme } via app context. Exact TypeScript generic mapping follows shared protocol implementation.

- [ ] Write a failing extension-host test for invoking the fullscreen command, loading the same active session/scope and diff as the standard panel, and reopening the view without creating a second active review session.
- [ ] Implement the lightweight full-screen entrypoint and register a public SelfReview command that opens the review in a VS Code tab. Reuse the same ReviewSession and app component; do not duplicate view or store logic.
- [ ] Verify switching/reloading panels shares the same repository-scoped state, and bootstrap waits for store migration and repository discovery before rendering ready.
- [ ] Run named unit/integration tests, typecheck/lint and bundle checks; obtain independent review and tester artifacts. Commit only this task's owned paths after confirmation of a Git source/worktree.

### Task 2: Local browser service with owner and read-only capabilities (features 60, 62)

**Files:** src/server/{ViewerServer,routes,hostValidation,capabilities}.ts; src/shared/viewer.ts; webview/app/transports/browser.ts; webview/app/entry/browser.ts; tests/unit/server/{hostValidation,capabilities}.test.ts; tests/integration/viewer-server.test.ts; tests/ui/browser-viewer.spec.ts.

**Interface:** ViewerServer.start(repositoryId, sessionId): Promise<Result<{ port: number; ownerLink: string; readOnlyLink: string; dispose(): Promise<void> }>>. Creation of each link is explicit UI action; user chooses which capability is copied. ReviewTransport applies shared protocol to fixed bootstrap/read/event/mutation endpoints. Manager may approve a different public shape at implementation, but capabilities remain independently scoped/revocable and no HTTP path accepts an arbitrary filesystem path.

- [ ] Write failing unit tests for accepted/rejected Host, Origin, Sec-Fetch-Site, encoded paths, path normalization, token format/scope/expiry, one-use exchange/replay, revocation, and constant-time secret equality wrapper.
- [ ] Write failing integration tests proving listener is loopback-only, wrong token and wrong root/session cannot read data, owner operations flow through dispatcher, and read-only capability cannot call mutation handlers even when requests are forged outside the UI.
- [ ] Write lifecycle tests proving server/session events stop on extension dispose, closing the last active viewer, changing selected repository/session, and recreating a viewer. Verify no duplicate servers on repeated commands and all active readers are notified of expiration safely.
- [ ] Implement fixed route table and capability checks before parsing/dispatching operations. Serve only packaged manifest assets. Do not log URLs, tokens, bodies, comments or absolute paths. Return localized safe HTTP errors that exclude internal stack paths.
- [ ] Integrate browser entrypoint with the shared app and capability-driven buttons. Owner mode uses dispatcher; unsupported confirmation-dependent actions say to continue in VS Code. Read-only mode has no active write control and remains safe when sent forged requests.
- [ ] Run tests against a temporary repository with two roots and identical relative file names, a switched session, review text containing HTML/script markup, and server shutdown while requests/events are pending. Verify allowed data stays scoped and both handles fail after revocation.
- [ ] Run browser UI flows: open/copy owner link; inspect review/comments/diff; perform an allowed edit and observe revision/state change; open read-only link and prove controls are disabled; send forged write request and verify rejection; expire link and verify recovery via VS Code. Capture every-step screenshots and video under tests/ui/artifacts/viewer/.
- [ ] Record test report, independent code review, host/browser versions and artifact paths; do not mark features 60/62 verified until Slot 11 signs off.

### Task 3: Offline self-contained interactive HTML (feature 61)

**Files:** src/server/staticReviewHtml.ts; build manifest/inlined bundle hook through Slot 2's build-contract handoff; tests/unit/server/staticReviewHtml.test.ts; tests/integration/static-viewer.test.ts; tests/ui/static-viewer.spec.ts.

**Interface:** exportStaticReview(snapshot: ReviewSnapshot, assets: StaticAssets): Result<Uint8Array>. StaticAssets is assembled only from the versioned build manifest; no caller-provided path or URL is accepted. Export receives a bounded validated immutable projection with threads/comments and diff data; it excludes submissions, capability values, credential fields, absolute root, recovery state and bridge command metadata. An image preview is included only as validated bounded data URL content from already-authorized snapshot bytes, never a remote URL.

- [ ] Write failing tests with </script>, </div>, U+2028/U+2029, quotes, controls, Unicode paths, oversized snapshots, and malicious Markdown; assert JSON data cannot terminate its container and CSP hashes match exact embedded script/style bytes.
- [ ] Write independent Chromium browser tests opening generated .html from file: with network intercepted; assert diff, comments and theme display, no script injection runs, no server/network request occurs, and mutation/agent controls are disabled.
- [ ] Implement one HTML document with inlined production Svelte JS/CSS, escaped bounded snapshot bootstrap data, strict CSP containing only hashes of required inline app/style assets, no connect capability, no remote resources, and Referrer-Policy equivalent in CSP/meta policy where supported. Keep compiled assets self-contained and version-aligned.
- [ ] Ensure snapshot data is placed in a safely encoded non-executable data attribute or an escaped non-executable JSON carrier; a type=application/json script still requires escaping < because HTML parses its closing tag. Decode and schema-validate before UI mount. Never interpolate user data into executable JS source.
- [ ] Prevent HTML navigations or Markdown links from loading untrusted protocols; apply same safe Markdown renderer as print report and disable remote images. Theme switching for custom themes is in-memory only; export makes no external requests.
- [ ] Export via VS Code save dialog with a neutral suggested filename; test cancel, overwrite, disk-full and output-open cases without writing outside user-selected destination. Generated file contains no secret/token/path or runtime data channel.
- [ ] Test on supported VS Code Electron/Chromium and at least one browser; open after disconnecting/stopping local server and assert interactions requiring persistence are clearly disabled. Capture light/dark screenshots from actual extension flow and record file hash.
- [ ] Obtain reviewer and Slot 11 sign-off on the final tested package and commit the static exporter only after repository provenance is established.

## Acceptance and release evidence

The local browser feature is complete only when one shared Svelte code path runs in the webview, tab, and browser; the browser never reaches non-loopback interfaces; owner/read-only authorization is proven at the server boundary; root/session switching and shutdown cannot leak data; and the static file opens offline without script injection or outbound traffic. Slot 11 records screenshots/video for full tab, local owner mode, read-only mode, token rejection, static offline display, supported viewport/theme variants and failure/recovery states. Slot 10 records unit/extension-host/integration results, coverage and security test evidence. A failing or unavailable environment is pending/blocked evidence, never a pass.

No code, live instance, screenshots, test artifacts, package or feature verification have been produced by this plan.