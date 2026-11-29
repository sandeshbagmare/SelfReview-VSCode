# TESTING

This is the test contract for SelfReview 1.0.0, not a record of completed feature verification. Original source acquisition and installed/minimum VS Code launch feasibility are recorded in STATUS.md and docs/reports. Foundation candidate 7c5ed38 has a fresh Node24 build/check/unit/audit pass; independent code review and final two-version product UI checks remain pending. Coverage, integration harness, all-feature regression and release gates remain required.

## Ownership and evidence

Slot 10 owns unit and extension-host integration verification. Slot 11 owns real VS Code/browser UI verification and visual comparisons. Feature owners implement fixes; testers file findings and never patch feature implementation. A second slot reviews each change before testing. The manager alone updates `FEATURES.md`, `TASKS.md` and `STATUS.md` from the evidence.

The lifecycle is Backlog → In progress → In review → In test → Verified → Done. A passing unit suite alone cannot authorize Verified. Done additionally requires merge to main. Existing README claims, source inspection and browser-only tests are not extension-host or live VS Code evidence.

Every run records the exact commit, clean/dirty state, command, exit code, test counts, failures, coverage report, OS, Node version, VS Code version, dependency lockfile hash and artifact paths. A failure remains visible when retried. A retry may diagnose an environment failure; it cannot erase a deterministic defect or silently convert a flaky test into a pass. Test results must come from the final tested commit and packaged asset where applicable.

## Test layout and commands

| Path | Responsibility |
| --- | --- |
| `tests/unit/` | Pure diff, patch, store, migration, formatter, template, theme and protocol logic |
| `tests/fixtures/` | Neutral source text, recorded remote responses, legacy review data and hostile-input examples |
| `tests/integration/` | Official extension-host runner, temporary Git repositories, command dispatch, storage and server lifecycle |
| `tests/ui/` | Playwright Electron and browser flows, accessibility, screenshot comparison and performance probes |
| `tests/ui/baselines/` | Owner-approved reference images separated by target, theme, viewport and platform |
| `tests/ui/artifacts/` | Videos, per-step screenshots, trace, console output, reports and visual differences |
| `docs/testing/` | Procedures, tooling evidence and reproducible test notes |

The build owner must expose these npm scripts with the following contracts. They are planned interfaces and do not yet exist in this draft directory.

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
| `npm run test:ui` | Real VS Code Electron and local browser viewer flows with artifacts |
| `npm run test:performance` | Defined large-review latency and scrolling budgets |
| `npm run test:accessibility` | axe, keyboard, contrast and recorded manual screen reader checks |
| `npm run check:bundle` | Measured webview size against the budget fixed in the architecture decision |
| `npm run test:security` | CSP, transport, path, injection and unexpected network-access checks |
| `npm run docs:images` | Regenerate approved documentation images and short demos from real UI recordings |
| `npm run package` | Produce a VSIX containing only release assets |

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

For each fixed product bug, first capture its exact failing behavior in a regression test, demonstrate the failure against the affected revision, then run the same test and covering suite after the owner fixes it. Keep both commands/results in the finding record.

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
| 5,000-line file and 300 changed files | Fixture creation is deterministic; load metrics and lazy/virtualized behavior have artifacts; final budgets are checked in Layer 4 |
| Separate staged and working edits to one file | Working=index→worktree and staged=HEAD/empty-tree→index; switching scope does not merge them accidentally |
| Commit, range and branch-vs-base | Explicit endpoints and merge-base semantics match expected file/hunk lists; unknown/deleted refs and detached HEAD fail clearly |
| Hunk discard | Confirmation cancel leaves bytes untouched; confirmed discard removes only the selected current hunk; concurrent edit refuses stale mutation |
| Commit-message amend/reword | Local throwaway history only; backup ref exists before rewrite; latest amend and earlier reword produce correct subjects; dirty tree/conflicts/cancel are handled without data loss |
| Local bare remote | Normal push updates the intended ref; after local rewrite the banner/confirmation and lease are required; another writer advancing remote causes force-with-lease rejection and preserves that writer's commit |
| Multi-root and worktree | Each review/index/store belongs to its selected repository; nested/submodule roots follow the documented selection policy; worktree branches and metadata are not confused |
| Store recovery and bridge | Reload persists all threads; watcher ingestion refreshes the view exactly once; corrupt/future/truncated data remains on disk; read-only filesystem gives a repairable message |
| Command validation | Agent list/reply/resolve/stage commands validate session, revision, anchors and authorization; untrusted workspace/data cannot silently stage or rewrite history |
| Local viewer lifecycle | Loopback bind/port selection; valid token bootstrap; missing/wrong token rejection; host/origin/path traversal checks; read-only transport rejects all writes; extension shutdown closes server |

Remote adapters use recorded **fake credential** fixtures plus a loopback mock server, never live user accounts. Test GitHub, Bitbucket and GitLab success/error/pagination envelopes, PR metadata, description load/update, optimistic conflict detection, expired token, 403/rate limit, 404, malformed response, timeout/offline and retry boundaries. VS Code authentication and SecretStorage are faked at their interfaces; never persist a real token in test files, reports, process arguments or screenshots. One optional manual provider smoke test supplements these tests; it cannot replace the required fixture tests.

## Layer 3: real UI tests

Playwright Electron drives a real VS Code window started with the development extension or packaged VSIX and an isolated profile. Browser Playwright drives the same built Svelte UI through the loopback viewer. Browser tests cannot stand in for the real VS Code run. Use fixed fixture content, window dimensions, locale and deterministic display times. Wait on visible/semantic state and acknowledged messages, not arbitrary sleeps. Every flow records video and takes a screenshot at **every step** under `tests/ui/artifacts`.

| Flow | Required observations and external assertions |
| --- | --- |
| UI-01 Onboarding | Clean profile, every walkthrough step, sample review distinct from real review, finish and reopen; first-run persistence correct |
| UI-02 Open review | Working scope shows file tree, status/counts, branch chip, summary strip and split diff; responsive fallback below 900 px; staged/commit/range/branch scopes select correctly |
| UI-03 Compose comment | Hover gutter plus, single line and dragged range, Markdown write/preview, severity/category, empty submit disabled, cancel/dirty-discard confirmation, Ctrl/Cmd+Enter save |
| UI-04 Thread lifecycle | Reply, edit, edited label, delete and undo, resolve animation/collapse and reopen; focus restored and revision persisted after restart |
| UI-05 Staging | Stage/unstage file, hunk and selected lines; verify index/worktree bytes with Git after each action; discard cancel and confirm |
| UI-06 History | Commit counter/list/per-commit diff/step; amend and earlier reword in fixture; push banner and local bare remote hash/message agree; stale lease fails visibly |
| UI-07 Description | Edit/preview/template; pull/push against mock provider; sync chips and PR metadata; remote concurrent edit opens merge UI; user-selected resolution persists |
| UI-08 Exports | Every format with and without prompt bundle, filters and overrides; open actual emitted output; JSON/XML parsed and HTML rendered safely; clipboard text matches selected scope |
| UI-09 Bridge | Write an external reply and resolution to the fixture review file; UI updates with Agent reply badge; stale/malformed changes produce safe feedback without losing comments |
| UI-10 Themes | All six built-ins, custom token editor, JSON import/export, reduced motion on/off plus OS preference; invalid theme gets a clear error |
| UI-11 Full and browser views | Full review tab, copyable token-protected local link, browser read-only share, unauthorized link rejected, static HTML opens offline without the server |
| UI-12 Keyboard and accessibility | Complete review → severity comment → export using keyboard only; shortcut sheet, navigation, focus order/traps, labels, screen reader announcement and escape behaviors |

The remaining diff/comment interactions have focused UI cases: file/folder collapse and compressed paths; file search; resizable persisted sidebar; viewed progress and collapse; active-file synchronization on scroll; line selection; split/unified and synchronized horizontal scroll; wrap/ignore whitespace; word highlighting; context expand up/down/all; next/previous change and comment; image comparison; general/file comments; all filters/groupings; counts and activity timeline; suggested block preview/apply with confirmation and stale-code protection; loading, empty, offline and error/retry states.

Use a stable artifact convention: `tests/ui/artifacts/<run-id>/<os>/<vscode-version>/<target>/<flow>/<step>.png`, with neighboring video, trace and result JSON. Store platform-separated baselines to avoid font-rendering noise. Run at least 1440×900 and 1024×768 desktop windows plus a 768×900 responsive view, across all six themes where layout/colors matter. The owner reviews any baseline addition/change and the small explicit pixel tolerance. An automated baseline update is never automatic approval.

Slot 11 captures real GitHub and Bitbucket reference screens in light/dark, assembles side-by-side comparison evidence, and files visible differences in layout, spacing, colors, icons and interaction. Human agreement that the review view is visually equivalent apart from branding is a required gate. Do not substitute mockups, scraped markup or generated images. A beginner unfamiliar with the extension must complete review, severity comment and export in under five minutes using only onboarding; record elapsed time and difficulties without identifying that person.

Only approved screenshots from the real extension populate `docs/images` and `media`. Regenerate hero light/dark, sidebar, threads/composer, commits/editor, overview/sync, export dialog, bridge reply, themes/gallery, full/browser and onboarding images through `docs:images`. Trim actual recorded flows into <10-second demos for comment, resolve, hunk staging, export and theme switch. Use neutral fixture content, consistent framing and alt text. The release engineer verifies freshness against the tested commit.

## Layer 4: quality checks

### Performance

Run the 5,000-line file and 300-file review fixtures in both VS Code and the browser viewer, including a combined stress fixture. Measure from review-open invocation to usable file tree and first diff viewport; the gate is **under two seconds**. Record cold and warm runs separately, machine/display details, bundle size and render/host timings. Keep the full measurements; do not average away an over-budget run. Scroll the large diff and list with frame timing/tracing at a 60 Hz display target; the target is **60 frames per second**, with missed-frame evidence and the tested scroll path. Timing from a headless environment without usable frame metrics cannot sign off the manual scrolling gate. Verify lazy content loading, bounded DOM rows and memory behavior without exposing test-only shortcuts in the shipped UI.

### Accessibility

Run axe on every main screen, composer/modal and all six themes in real webview/browser contexts. Manually check keyboard-only operation, focus order/return, semantic labels, live announcements, high contrast, 200% zoom and reduced motion (including Svelte/JavaScript animations). Measure theme contrast for normal text, metadata, buttons, severity/status badges, gutters and focused controls. Check the platform's screen reader on Windows, macOS and Linux and record which reader/version and flows were used. Automated axe passing is not manual screen reader evidence.

### Security and privacy

Audit the exact locked production and development dependency graph and licenses; report advisory ID, affected version, applicability and disposition. Offline absence of advisory data is pending, not a clean audit. Check packaged contents for credentials, unintended files, debug logging and forbidden provider SDK/key commands. Verify no telemetry collection and no unrequested outbound requests.

Test strict webview CSP/nonces, locally bundled code only, escaped Markdown/HTML/bridge text, suggested-change validation, bounded message/session parsing, workspace trust gates, symlink/path traversal protection, loopback-only listener, random token validation, Host/Origin rejection and read-only endpoints. Malicious input examples must remain inert text. Include URL-encoded/double-encoded traversal, mixed Windows separators, absolute/UNC paths, symlink escapes, poisoned file names, command-option-looking Git paths, HTML/script/Markdown links and CSV formulas. Verify tokens are used only through approved remote authentication storage and never logged or included in artifacts.

### Compatibility and resilience

Retain minimum VS Code **1.90.0** unless the owner approves an identifier/scope-affecting change; test it and the latest stable version on Windows, macOS and Linux. Build with pinned Node 24, avoiding host APIs unavailable in the minimum VS Code runtime. Test every failure state: missing Git executable, no repository, no remote, empty repo, offline provider, expired token, read-only workspace, corrupted/truncated/future review file, interrupted save, concurrent external edit and a closed/reloaded webview. Each must preserve user data and show a likely cause plus a working retry/fix action.

## CI and release gates

| Matrix axis | Required cells |
| --- | --- |
| OS | Windows, macOS, Linux |
| VS Code | Pinned minimum 1.90.0, latest stable resolved and recorded for the run |
| Build runtime | Exact supported Node 24 patch shared with the build/lockfile policy |
| UI target | Extension host/Electron plus loopback browser viewer |

Every pull request runs lint, format, type check, production build, unit/coverage, extension-host integration and live UI tests across the three operating systems. Linux uses a virtual display for VS Code/Electron tests. Artifact upload occurs on success and failure and includes console/extension logs with fake credentials only. Pin third-party action revisions and package versions after vetting. Package size and webview bundle budgets are fixed before merge and cannot be silently raised to pass.

A release candidate additionally runs performance, accessibility, security, owner visual approval and beginner checks; installs the exact generated VSIX in a clean profile; and repeats onboarding, review/comment/export, bridge and browser smoke flows. Record the VSIX hash and link all evidence from `STATUS.md`. Marketplace/Open VSX installation verification is an after-publication check and cannot be claimed from installing a local VSIX.

Release is **No-go** until all 70 features have independent tester evidence or explicit owner-approved deferral, zero blocker/major bugs remain, the entire matrix is green, documentation assets are current and the manager records Go. Credential or runner unavailability never justifies skipping a gate or publishing an unverified build.

## Findings and sign-off format

Each finding includes bug ID, blocker/major/minor/cosmetic severity, owner slot, feature/task IDs, exact tested commit/environment, deterministic reproduction, expected/actual behavior, artifact links and the required regression test. Blocker prevents core use or risks loss/exposure; major breaks required behavior without an acceptable normal workflow; minor/cosmetic remain tracked and are listed in release notes if accepted. Only the owning feature slot changes feature code.

Each tester sign-off states `Feature IDs`, `Commit/VSIX hash`, `Checks and results`, `Coverage`, `UI artifact paths`, `Quality checks`, `Open findings`, and `Verdict`. Missing or unavailable evidence is named explicitly. The manager copies the sign-off link into `STATUS.md` and updates verification only when every applicable gate is satisfied. A plan, fixture outline or tooling inventory is not a sign-off.
