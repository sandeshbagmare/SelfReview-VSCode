# TESTING

This is the test contract for SelfReview 1.0.0, not a record of completed product-feature verification. Foundation and T-002 harness are verified only within their task scopes; the T-005 comment-storage backend task is Verified but does not verify any product feature or UI. See [STATUS.md](STATUS.md), the [T-002 status record](docs/reports/T-002-harness-status-20261202.md), and the [T-005 backend status record](docs/reports/T-005-backend-status-20261202.md). The owner-approved product scope is the current changed-file review plus basic single-line comment create/show/persist/reload. The 70-item roadmap is not a release-count gate. Current-scope behavior, full existing test suite, applicable coverage, security, accessibility, performance and platform gates remain required.

## Ownership and evidence

Slot 10 owns unit and extension-host integration verification. Slot 11 owns real VS Code UI verification and visual comparisons; browser UI tests apply only if a browser viewer ships. Feature owners implement fixes; testers file findings and never patch feature implementation. A second slot reviews each change before testing. The manager alone updates `FEATURES.md`, `TASKS.md` and `STATUS.md` from the evidence.

The lifecycle is Backlog → In progress → In review → In test → Verified → Done. A passing unit suite alone cannot authorize Verified. Done additionally requires merge to main. Existing README claims, source inspection and browser-only tests are not extension-host or live VS Code evidence.

Every run records the exact commit, clean/dirty state, command, exit code, test counts, failures, coverage report, OS, Node version, VS Code version, dependency lockfile hash and artifact paths. A failure remains visible when retried. A retry may diagnose an environment failure; it cannot erase a deterministic defect or silently convert a flaky test into a pass. Test results must come from the final tested commit and packaged asset where applicable.

## Test layout and commands

| Path | Responsibility |
| --- | --- |
| `tests/unit/` | Pure diff, patch, store, migration, formatter, template, theme and protocol logic |
| `tests/fixtures/` | Neutral source text, recorded remote responses, legacy review data and hostile-input examples |
| `tests/integration/` | Official extension-host runner, temporary Git repositories, command dispatch, storage and server lifecycle |
| `tests/ui/` | Playwright Electron and browser flows, accessibility, screenshot comparison and performance probes |
| `tests/ui/baselines/` | Real-product reference captures separated by target, theme, viewport and platform; no owner approval gate |
| `tests/ui/artifacts/` | Videos, per-step screenshots, trace, console output, reports and visual differences |
| `docs/testing/` | Procedures, tooling evidence and reproducible test notes |

The current manifest already exposes the scripts below that are implemented. Script presence is not evidence that a gate passed. `test:performance`, `test:accessibility`, `test:security`, `docs:images` and `release:check` do not currently exist as npm scripts; those gates still require documented, reproducible commands/evidence before release and must not be marked passed by their absence.

| Script | Required result |
| --- | --- |
| `npm ci` | Exact lockfile install with no undeclared local dependency |
| `npm run lint` | ESLint, including unused code and unsafe message handling checks |
| `npm run format:check` | Prettier check without changing source |
| `npm run typecheck` | Strict host TypeScript and Svelte checks; no emit |
| `npm run build` | Production host and local webview bundles |
| `npm run test:unit` | Deterministic Vitest suite |
| `npm run test:coverage` | Unit coverage plus enforced overall and module budgets |
| `npm run test:integration` | Official VS Code extension-host tests in isolated profiles |
| `npm run test:ui` | Real VS Code Electron flows with artifacts; browser only if shipped |
| `npm run test:performance` | Current-flow performance; large-workload budgets only when support is claimed |
| `npm run test:accessibility` | axe, keyboard, contrast and recorded manual screen reader checks |
| `npm run check:bundle` | Measured webview size against the budget fixed in the architecture decision |
| `npm run test:security` | CSP, transport, path, injection and unexpected network-access checks |
| `npm run docs:images` | Regenerate verified documentation images from real UI recordings |
| `npm run package` | Produce a VSIX containing only release assets |

The command inventory includes post-1.0 areas for future use. For 1.0.0, exercise product flows only within the owner-approved scope; do not require deferred UI capabilities. The full existing unit/integration suite and applicable quality gates still run without skipped tests or weakened assertions.

Use `npm.cmd` for these commands in Windows PowerShell because this machine blocks the `npm.ps1` shim. This is an invocation choice, not a change to system execution policy. The build toolchain targets Node 24; host code must remain compatible with the minimum VS Code runtime. The observed local Node 26 installation is not evidence for the pinned build toolchain.

## Layer 1: unit tests

Vitest runs without VS Code, network access, real user files or real credentials. Inject clocks and ID generators where determinism matters. Use focused output assertions instead of snapshots that merely copy implementation. `GitService` and `RemoteProvider` consumers always receive interface mocks; adapter integration is tested separately.

Coverage requires **at least 85% overall lines** and **at least 95% lines individually for diff, staging and export modules**. The expected pure code locations are `src/diff/**`, patch-planning modules under `src/git/**`, and `src/export/**`; the architecture task must record the exact staging globs before configuring thresholds. Overall coverage includes all shipped TypeScript and Svelte source, including modules not imported by a test; only generated output and third-party vendor code are excluded. If extension-host or UI instrumentation supplements unit coverage, merge reports for the same source/commit without double counting. Do not raise percentages by excluding difficult logic, generated wrappers around it, or ignored branches. Publish text and machine-readable coverage reports. Branch coverage is reported to expose untested decisions, without inventing a replacement for the requested line gates.

| Area and planned contracts | Required cases |
| --- | --- |
| `src/diff/{parse,align,wordDiff}.ts`, shared diff model | Added/removed/modified/renamed files; multi-hunk alignment; spaces and tabs; empty files; root commit; zero context; malformed hunk counts; missing final newline on either side; CRLF; Unicode text and quoted Git paths; binary patches; large files; word-level nonoverlapping highlights; identical line values at different anchors |
| Git patch planner | Stage/unstage complete hunk or selected old/new lines; mixed additions/deletions; adjacent and disjoint selections; deletion-only range; first/last file line; context recalculation; CRLF/no-newline preservation; unchanged and stale selection rejection; renamed/deleted paths; paths resembling command options; invalid/path-traversal anchors; deterministic patch output and reverse patch behavior |
| `src/store/{ReviewStore,schema,migrations}.ts` | Create/reload/versioned serialization; legacy `comments.json` migration without deleting original; separate severity and category; stable thread/reply IDs; update/reply/edit/delete/undo; resolve/reopen; empty text validation; monotonic revision and CAS conflict; failed atomic save preserves previous data; corruption preserves bytes and surfaces an error; future schema refuses overwrite; duplicate IDs; limits and unknown fields; no load/initial-state race |
| Comments and anchors | Single/range/file/review anchors; old/new side; outdated line after edits; no silent reassignment to another file; per-comment prompt overrides; reply actor badge; relative time and edited display data; undo affects the intended revision; repeated commands are safe or explicitly rejected |
| `src/export/**` | Markdown, XML, JSON, HTML, text and CSV; empty and populated sessions; every severity/status/file/tag filter and intersections; deterministic ordering; Unicode/newlines; all delimiter escapes; HTML/script payloads rendered as text; XML control characters handled explicitly; CSV formula injection; prompt bundle on/off; each prompt template and override; no accidental credentials/internal paths in output |
| Bridge and `src/shared/protocol.ts` | Discriminated message parsing; revision and session identity; bounded sizes; external replies/resolutions only within permitted schema; malformed/truncated file; unknown command/action; stale write conflict; delete/recreate/rename watcher events; duplicate event idempotency; no code execution from fields or suggested changes |
| `src/theme/**` | All six themes resolve all tokens; custom token allowlist and color validation; import/export round trip; invalid/prototype keys; reduced motion setting plus OS preference; localization fallback; invalid setting values |
| Remote/description logic | Provider URL parsing; encoded owner/repo/PR identifiers; Markdown preservation; no token in URL/logs; common three-way merge cases; local-only edits; remote-only edits; both edited same section; stale remote version; pagination; rate-limit/offline/auth failure mapped to actionable typed errors |

The detailed unit cases above also serve post-1.0 task planning. The full suite must pass, but a release sign-off must not claim or require deferred product flows. For each fixed product bug, first capture its exact failing behavior in a regression test, demonstrate the failure against the affected revision, then run the same test and covering suite after the owner fixes it. Keep both commands/results in the finding record.

## Layer 2: extension-host integration tests

Use the official VS Code test runner in an isolated user-data directory and extension directory. The source workspace and test profiles must never be the user's normal workspace/profile. Disable unrelated extensions and telemetry in the test instance. Activate the built extension, await the storage/bootstrap handshake, and drive public commands or injected test seams. Command-level assertions must observe actual VS Code state and disk/Git results rather than only mock call counts.

Each fixture lives in a newly created temp directory and uses local Git configuration, a neutral author and deterministic dates. Explicitly opt out of inherited hooks, external diff/textconv helpers, credential helpers and signing in fixtures. Do not edit global Git configuration. Never run mutation tests in the source checkout. Cleanup is scoped to the exact temp root created by that test, after artifact retention. Failed test directories may be retained as artifacts without exposing user data.

| Fixture | Assertions against real Git/host state |
| --- | --- |
| Added tracked and untracked file | Working scope includes the intended untracked path; staged scope reflects only the index; stage then unstage yields expected index bytes |
| Modified file with two independent hunks | Whole-file, one-hunk and selected-line staging change only the selected content; unselected edits stay in the worktree; stale snapshot refuses mutation |
| Delete and rename | Status/path identities remain correct; staging and unstage preserve the intended rename/delete; comments do not move to an unrelated file |
| Empty repository and root commit | No invalid `HEAD`/parent lookup; empty-tree comparison; untracked content remains reviewable |
| Empty commit and merge commit | Commit list metadata/counts correct; per-commit comparison follows the documented first-parent policy; empty diff has a designed empty state |
| Binary and image | Safe placeholder/content transport; image before/after correct; no binary text parsing or memory runaway |
| CRLF, no final newline, Unicode/spaces/quoted paths | Byte-correct staging and unstage; no extra line ending conversion; path selection and open-file commands target the intended file |
| 5,000-line file and 300 changed files (if support is claimed) | Deterministic fixture; record open/scroll measurements and lazy/virtualized behavior. This large-workload case is not a 1.0 gate when the release makes no such support claim. |
| Separate staged and working edits to one file | Working=index→worktree and staged=HEAD/empty-tree→index; switching scope does not merge them accidentally |
| Commit, range and branch-vs-base | Explicit endpoints and merge-base semantics match expected file/hunk lists; unknown/deleted refs and detached HEAD fail clearly |
| Hunk discard | Confirmation cancel leaves bytes untouched; confirmed discard removes only the selected current hunk; concurrent edit refuses stale mutation |
| Commit-message amend/reword | Local throwaway history only; backup ref exists before rewrite; latest amend and earlier reword produce correct subjects; dirty tree/conflicts/cancel are handled without data loss |
| Local bare remote | Normal push updates the intended ref; after local rewrite the banner/confirmation and lease are required; another writer advancing remote causes force-with-lease rejection and preserves that writer's commit |
| Multi-root and worktree | Each review/index/store belongs to its selected repository; nested/submodule roots follow the documented selection policy; worktree branches and metadata are not confused |
| Store recovery and bridge | Reload persists all threads; watcher ingestion refreshes the view exactly once; corrupt/future/truncated data remains on disk; read-only filesystem gives a repairable message |
| Command validation | Agent list/reply/resolve/stage commands validate session, revision, anchors and authorization; untrusted workspace/data cannot silently stage or rewrite history |
| Local viewer lifecycle (if shipped) | Loopback bind/port selection; valid token bootstrap; missing/wrong token rejection; host/origin/path traversal checks; read-only transport rejects all writes; extension shutdown closes server |

This table is a reusable test inventory, not a promise that each listed feature ships in 1.0.0. The release UI sign-off covers the current changed-file review and basic single-line comment loop. No deferred product flow is required for acceptance; the full existing automated suite must still run and pass.

Remote-adapter cases above are post-1.0 unless a provider capability is included in the candidate. If any external integration ships, use fake credentials and a loopback mock server, never live user accounts; test its supported success/error/offline boundaries and never persist real tokens in files, reports, arguments or screenshots.

## Layer 3: real UI tests

Playwright Electron drives a real VS Code window started with the development extension or packaged VSIX and an isolated profile. Browser Playwright applies only if a loopback viewer is included; it cannot stand in for the real VS Code run. Use fixed fixture content, window dimensions, locale and deterministic display times. Wait on visible/semantic state and acknowledged messages, not arbitrary sleeps. Every required 1.0 UI flow records video and screenshots at each step under `tests/ui/artifacts`.

| Flow | Required observations and external assertions |
| --- | --- |
| UI-01 First open | Clean profile opens the real review panel without data loss; empty/error states are actionable |
| UI-02 Open review (1.0 required) | Current Git changes render in split/unified diff and changed-file tree; line selection identifies the intended changed line |
| UI-03 Single-line comment (1.0 required) | Add one comment to the selected changed line; see the attached comment; reload/reopen and verify it persists |
| UI-04 Thread lifecycle (post-1.0) | Replies, edit/delete/undo and resolve/reopen behavior |
| UI-05 Staging (post-1.0) | Stage/unstage file, hunk and selected lines; discard cancel/confirm |
| UI-06 History (post-1.0) | Commit navigation, amend/reword and guarded push |
| UI-07 Remote description (post-1.0) | Provider sync and conflict handling |
| UI-08 Exports (post-1.0) | Format/filter outputs and clipboard behavior |
| UI-09 Bridge (post-1.0) | Watched-file ingestion and validated external operations |
| UI-10 Themes (post-1.0) | Theme selection and custom-token flows |
| UI-11 Full/browser/static views (post-1.0) | Additional viewers and offline HTML export |
| UI-12 Keyboard and accessibility (1.0 core only) | Complete current review and single-line comment flow by keyboard; verify focus, labels, screen-reader announcements and escape behavior |

Additional interactions listed in the roadmap (search, collapse, staged/commit scopes, syntax and word highlighting, context/navigation, images, range/file comments, filters/activity, suggested changes and browser/static viewers) are post-1.0. The current 1.0 UI must cover line selection, split/unified diff, the single-line comment lifecycle, loading/empty/error states and safe reload/reopen behavior.

Use a stable artifact convention: `tests/ui/artifacts/<run-id>/<os>/<vscode-version>/<target>/<flow>/<step>.png`, with neighboring video, trace and result JSON. Store platform-separated references to reduce font-rendering noise. Exercise supported desktop sizes and a responsive view where applicable. Reviewers inspect actual artifacts and report visible defects; owner visual-baseline approval is not a release gate. An automated baseline update alone is not evidence of correct behavior.

Slot 11 captures real reference screens and the running VS Code product, compares relevant layout/interaction and files visible defects. Do not substitute mockups, scraped markup or generated images; no owner visual-equivalence approval is required. A beginner unfamiliar with the extension must complete the current review and single-line comment/reload flow in under five minutes without a walkthrough; the required human check must be performed and recorded without identifying that person.

Only verified screenshots from the real extension populate `docs/images` and `media`. For 1.0.0, capture the scoped diff and single-line comment flow only; do not create media implying post-1.0 capabilities. Use neutral fixture content, consistent framing and alt text. The release engineer verifies freshness against the tested commit.

## Layer 4: quality checks

### Performance

Measure launch, file-tree rendering, first diff and comment persistence for the supported 1.0 flow on documented hardware; do not hide cold/warm results or average away a failed run. The 5,000-line/300-file two-second and 60-fps budgets are required only if the release claims those large workloads are supported. If such support is not claimed, these large-workload figures are not a 1.0 release gate and no virtualization feature is required. Any pre-existing automated test still runs as part of the full suite and must not be skipped or weakened.

### Accessibility

Run axe on every 1.0 screen/state in the real webview. Manually check keyboard-only operation, focus order/return, semantic labels, live announcements, high contrast, 200% zoom and reduced motion for shipped interactions. Check the platform's screen reader on Windows, macOS and Linux and record which reader/version and current-scope flows were used. Automated axe passing is not manual screen reader evidence. Deferred themes/viewers are not required.

### Security and privacy

Audit the exact locked production and development dependency graph and licenses; report advisory ID, affected version, applicability and disposition. Offline absence of advisory data is pending, not a clean audit. Check packaged contents for credentials, unintended files, debug logging and forbidden provider SDK/key commands. Verify no telemetry collection and no unrequested outbound requests.

Test security for every shipped boundary: strict webview CSP/nonces, locally bundled code, untrusted diff/comment rendering, bounded message/session parsing, workspace trust, storage paths and data-preserving error behavior. Browser token/Host/Origin/read-only, bridge injection, suggested changes, remote authentication and CSV formula checks apply only if those capabilities ship. Malicious inputs must remain inert; never log or include secrets in artifacts.

### Compatibility and resilience

Retain minimum VS Code **1.90.0**; test it and latest stable on Windows, macOS and Linux. Build with pinned Node 24, avoiding host APIs unavailable in the minimum runtime. Test current-scope failure states: missing Git, no repository, empty repository, untrusted/read-only workspace, corrupt/future review data, interrupted local save and closed/reloaded webview. Remote/provider failure cases apply only if those routes ship. Preserve user data and give a safe, actionable recovery path.

## CI and release gates

| Matrix axis | Required cells |
| --- | --- |
| OS | Windows, macOS, Linux |
| VS Code | Pinned minimum 1.90.0, latest stable resolved and recorded for the run |
| Build runtime | Exact supported Node 24 patch shared with the build/lockfile policy |
| UI target | Extension host/Electron; loopback browser viewer only if included in the candidate |

Every pull request runs lint, format, type check, production build, unit/coverage, extension-host integration and live UI tests across the three operating systems. Linux uses a virtual display for VS Code/Electron tests. Artifact upload occurs on success and failure and includes console/extension logs with fake credentials only. Pin third-party action revisions and package versions after vetting. Package size and webview bundle budgets are fixed before merge and cannot be silently raised to pass.

A release candidate additionally runs performance, accessibility, security and beginner checks applicable to the owner-approved 1.0.0 scope; installs the exact generated VSIX in a clean profile; and repeats the current diff plus inline-comment create/show/persist/reload flow. Real screenshots and recordings from this running candidate remain required evidence, but separate owner visual-baseline approval is not a release gate. Do not require or imply flows that are explicitly post-1.0. Record the VSIX hash and link all evidence from `STATUS.md`. Marketplace/Open VSX installation verification is an after-publication check and cannot be claimed from installing a local VSIX.

Release is **No-go** until every behavior in the owner-approved 1.0.0 scope has independent tester evidence, unbuilt roadmap items are explicitly tracked as post-1.0, zero blocker/major bugs remain, the entire six-cell matrix is green, documentation/assets accurately describe the shipped scope, and the manager records Go. There is no 70-feature completion quota. Credential or runner unavailability never justifies skipping an applicable gate or publishing an unverified build. See [the owner scope decision](docs/reports/T-026-owner-scope-decision-20261202.md).

## Findings and sign-off format

Each finding includes bug ID, blocker/major/minor/cosmetic severity, owner slot, feature/task IDs, exact tested commit/environment, deterministic reproduction, expected/actual behavior, artifact links and the required regression test. Blocker prevents core use or risks loss/exposure; major breaks required behavior without an acceptable normal workflow; minor/cosmetic remain tracked and are listed in release notes if accepted. Only the owning feature slot changes feature code.

Each tester sign-off states `Feature IDs`, `Commit/VSIX hash`, `Checks and results`, `Coverage`, `UI artifact paths`, `Quality checks`, `Open findings`, and `Verdict`. Missing or unavailable evidence is named explicitly. The manager copies the sign-off link into `STATUS.md` and updates verification only when every applicable gate is satisfied. A plan, fixture outline or tooling inventory is not a sign-off.
