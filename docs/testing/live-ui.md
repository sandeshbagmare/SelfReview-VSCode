# Live UI acceptance plan

Status: planning and tooling assessment only, 2026-11-29, Slot 11. No SelfReview product flow has run, no product screenshot or baseline exists, and no feature is Verified. The workspace is a draft directory without a source checkout or extension bundle. See `environment.json` for observed tooling results.

## Harness and isolation

Implement `tests/ui/{vscode,browser,fixtures,helpers}` after the source checkout and interface contracts land. Use the pinned Playwright package through its Electron support to launch a dedicated VS Code process, and Chromium for the local viewer. The official extension host runner remains a separate integration layer. Proposed executable script names must be added by the foundations task; none are present yet.

Use a task-owned temporary directory for a throwaway repository, a local bare Git remote, a user-data directory, and an empty extensions directory. Never attach to the owner's editor, account, browser profile, repositories or workspace settings. Launch with `--new-window`, `--user-data-dir`, `--extensions-dir`, `--extensionDevelopmentPath` and the fixture workspace. Do not disable the Electron sandbox, alter installed binary ACLs, or weaken workspace trust. Enable trust only for the generated test fixture through the normal isolated-profile trust flow. The installed VS Code currently fails its sandbox ACL check; the harness must not hide this failure.

Launch a second clean profile with the packaged VSIX installed for the final release smoke test. Development-host testing alone does not prove that the packaged extension activates or includes its assets. Verify the exact installed extension identifier and version.

Capture the Electron workbench window and locate the actual extension webview frame by a visible, accessible SelfReview landmark. Wait for that landmark and then application state. Use roles and accessible names first, stable test IDs for ambiguous repeated controls, and file/thread IDs for repeated rows. Never depend on transient VS Code DOM class names, element positions, arbitrary sleeps, or direct store mutation as a substitute for UI actions.

Generate neutral fixtures with fixed author names, dates, branch names, relative clock and file content. Include modified TypeScript, added Unicode-path text, deleted text, renamed files, CRLF and missing-final-newline files, a binary blob and two small fixture images. The screenshots must contain no real credentials, remote account details, private paths, notification popups, local server access tokens or editor extensions. Remote description flows use a local fixture server and fake tokens, never a real provider account.

For each flow reset its own fixture before launch. Preserve failed fixtures and artifacts for diagnosis. Close only processes owned by the harness, by their returned handles; never kill all Code or browser processes. Validate each cleanup path stays within the fixture root before removing it.

## Recording and evidence

Every core flow records video from the beginning to the end and captures a screenshot after every numbered action and state assertion. Browser contexts use Playwright video recording. For Electron, prove that the chosen recorder produces a nonempty playable recording of the workbench and its webview; a trace or screenshot sequence alone is not the required video. If the Electron build does not expose a Playwright recording context, add a vetted window-only recorder in the harness and pin it. Block the flow if recording is unavailable. Record workbench and webview console errors, uncaught extension errors and trace on failure. Do not record debug protocol or local-viewer token URLs in reports.

Store outputs under `tests/ui/artifacts/<run-id>/<os>/<vscode-version>/<theme>/<viewport>/<flow-id>/`. Use `01-onboarding-open.png`, `02-sample-loaded.png`, `flow.webm`, `trace.zip`, `assertions.json`, `console.txt` and `result.json` within each flow directory. The run ID contains UTC timestamp and source commit, never a token. Each result records:

- Exact source commit, lockfile hash, packaged VSIX hash when relevant, OS/build, VS Code version/commit, Playwright/browser versions and fixture ID.
- Viewport, actual webview width, device scale factor, editor font, UI scale, theme, motion setting and locale.
- Every action, expected state, actual assertion, start/end time, screenshot path and recording time range.
- Pass, fail, blocked or not run; retries with the original failure preserved; reviewer identity and evidence-inspection time.

An action's screenshot is evidence only after the tester opens and inspects it. The tester watches each entire flow recording, logs visual/interaction findings, and signs the evidence manifest. A green assertion count without that inspection is incomplete. Initial failure plus retry success is flaky, not a clean pass; file and resolve the cause before release.

Keep one machine-readable manifest at `tests/ui/artifacts/<run-id>/manifest.json` with file hashes. The manager links the accepted run from STATUS.md. A sign-off names feature IDs, exact commit, tested platforms/versions, flow IDs, inspected screenshots/recordings and remaining limitations. Tester findings go to the feature owner with reproduction and evidence; the tester never patches feature code.

## Core flows

### UI-01: Complete first-run onboarding

1. Launch the extension in a fresh isolated profile. Assert the walkthrough appears once and capture the opening step.
2. Advance through every step using its primary action. Assert current step, progress, back and skip behavior; capture each step.
3. Open the sample review. Assert sample content is labelled and does not replace the active real review or write to its Git index.
4. Complete the walkthrough, open a real working review and relaunch the same profile. Assert onboarding remains completed and can be reopened from Help.

Expected: a new user can discover scope, add a severity comment and find Export. A separate beginner session must complete these three tasks within five minutes with no coaching; record real elapsed time and observer notes. An automated run does not replace this human test.

### UI-02: Open and navigate working changes

1. Use the contributed command to open the fixture review. Assert loading skeleton appears and transitions to the file tree and split diff with no blank panel.
2. Assert current repository, source/base chip, scope, file count and exact additions/deletions against Git output. Verify added, modified, deleted and renamed badges.
3. Filter file names, collapse/expand folders, drag the sidebar divider, select each file, and scroll across a file boundary. Assert active tree row follows navigation and scroll, with sticky headers.
4. Mark a file Viewed. Assert its diff collapses and viewed progress changes; reopen and confirm state survives panel reload.
5. Switch unified/split, whitespace and wrap; select both old/new line gutters and expand context up/down/all. Assert line numbers, content and word highlights match the fixture. Capture binary and before/after image states.
6. Narrow the actual webview below 900 px. Assert the sidebar becomes a drawer and split falls back to unified without losing selection.

Expected: correct visible content, no duplicate or missing rows, usable horizontal scroll and keyboard navigation, no console error. Context expansion must expose the requested real lines; it cannot merely relabel a collapsed region.

### UI-03: Add line and range comments

1. Hover a changed line. Assert the blue gutter plus appears and opens an inline composer directly beneath the selected line.
2. Assert empty Comment is disabled; enter Markdown, switch Write/Preview, choose major severity and bug tag, then submit by Ctrl/Cmd+Enter.
3. Assert body renders safely, selected severity/tag are preserved, author/time are correct and all summary/sidebar counts update. Relaunch and assert persistence.
4. Drag a range in each side's gutter and save a blocker comment. Assert the exact inclusive old/new range in UI and stored review file.
5. Create file and general comments. Assert anchors, grouping and jump behavior do not fabricate a line number.
6. Open another composer, type text and Escape. Test both cancelling and confirming discard; capture both confirmation states.

Expected: every severity (blocker, major, minor, nit, suggestion, question) is selectable with a readable badge; categories remain separate. Include malicious HTML/links as untrusted text in a regression fixture and assert no script or unsafe URL executes.

### UI-04: Thread lifecycle, undo and suggestions

1. Reply to a line thread, edit its root comment and verify the edited label and updated persistent body.
2. Delete a reply and root thread separately, then Undo each. Assert content, IDs, anchors, replies, tags and resolution state restore exactly; unrelated edits remain intact.
3. Resolve the thread. Assert a brief confirmation and a collapsed Resolved row; Show and Reopen must restore navigation/focus and unresolved counts.
4. Insert a suggested change block, inspect its before/after diff and apply it through the UI. Verify only the intended file range changes on disk; show a clear stale-suggestion error after external edits.
5. Navigate next/previous comment and change, apply severity/status/file/tag filters and group the Comments tab by file and severity. Assert consistent counts and jump locations.

Expected: state and focus survive panel reload, resolved thread animation respects reduced motion, Markdown is safe, and stale suggested changes never overwrite unrelated code.

### UI-05: Stage file, hunk and selected lines

1. Stage one file from its file-header menu. Verify index bytes using Git and switch to staged scope to verify the exact diff.
2. Unstage that file. Assert working bytes are unchanged and the index returns to its initial tree.
3. Stage exactly one of two nonadjacent hunks. Assert only the requested hunk is in the index and the other remains unstaged; unstage it and verify reversal.
4. Select a subset of additions/deletions, stage selected lines, and assert exact index content rather than only a toast. Repeat unstage-selected-lines in staged scope.
5. Change the file externally after loading and try staging the stale hunk. Assert a clear reload action and no index mutation.
6. Cancel discard, then confirm discard of one hunk. Assert the cancelled operation changed nothing and the confirmed operation affected only that working-tree hunk, preserving the index and other changes.

Expected: test CRLF, no final newline, Unicode/quoted paths, added/deleted/renamed files and mixed staged/unstaged edits. A patch dry-run failure is actionable and never leaves partial index changes.

### UI-06: Commit navigation, reword and push

1. Open Commits. Assert count badge, ordering, author/date, short hash and file counts against fixture Git history, including root/empty/merge commits.
2. View each commit diff and step next/previous. Assert current scope and selected commit agree with content.
3. Cancel message editing, then amend the latest fixture commit. Assert confirmation, backup ref, new message/hash and preserved tree/parents.
4. Reword an earlier unpushed fixture commit. Assert only expected descendant hashes change, trees remain identical and backup refs exist.
5. Push to the local bare remote and compare actual remote messages/hashes. Repeat against already-pushed history; cancel the explicit lease-push confirmation first, then accept it.
6. Advance the bare remote from a second fixture clone before lease-push. Assert lease rejection preserves that remote commit and offers a clear recovery action.

Expected: no history rewrite or push happens before its required confirmation. Abort/failure restores the initial fixture history and worktree. These tests never target published user history.

### UI-07: Description edit, remote sync and conflicts

1. Pair the review with a fixture pull request for GitHub, then Bitbucket and GitLab adapters. Assert URL, state and reviewers render without leaking fake token values.
2. Edit Markdown with live preview and a template; save locally and assert Local changes without a remote write.
3. Push description explicitly. Assert mock-server received the exact expected body and UI reports In sync only after acknowledgement.
4. Mutate the mock remote description, pull it and assert the exact new body appears. Make simultaneous divergent edits and assert Remote changed plus the small merge view.
5. Resolve the conflict by preserving selected local and remote sections. Assert push uses the current remote revision; a second remote change must reopen the conflict.
6. Test no remote, offline response, expired token and provider permission errors. Assert actionable messages and intact local text, with no false In sync state.

Expected: recorded fixtures/local HTTP servers only; no live provider accounts. Capture Overview card, Markdown preview, each sync status and conflict view.

### UI-08: Export every format and prompt mode

1. Open Export. Capture all formats (Markdown, XML, JSON, HTML, plain text, CSV) and the prompt bundle control.
2. For each format export with prompts disabled and enabled, then open the actual saved file. Validate structured formats with a parser and escaped hostile content, Unicode, multiline bodies and CSV formula-like text.
3. Select severity/status/file/tag filters and verify every output contains exactly the intended comment IDs/replies and no excluded content.
4. Choose each editable prompt template, a per-comment override, and Copy to clipboard. Assert the resulting instruction/body content and clipboard match the chosen filters and template.
5. Cancel a Save dialog and test a nonwritable target. Assert no misleading success or corrupt partial output. Capture a safe HTML report and static report while offline.

Expected: local file content is the evidence; a completed save dialog alone is insufficient. No built-in provider request occurs. Static HTML must be self-contained and must not execute comment content.

### UI-09: Live bridge ingestion

1. Open a thread and observe the canonical `.selfreview/review.json` revision. Write a schema-valid external reply with the supported concurrency contract from a separate test process.
2. Wait on UI state for the reply and its Agent reply badge, without reload. Assert exact body, author type, revision and unchanged original comment.
3. Write a resolution, then reopen it through the UI. Assert the bridge file and counts agree in both directions.
4. Race an external update with an unsaved UI edit, then write malformed JSON, unknown schema, invalid IDs and hostile Markdown. Assert conflict/corruption guidance, preserved previous valid state and no execution or lost edits.
5. Exercise public list/reply/resolve/stage commands with valid and invalid payloads. Assert command results and Git changes match the same safeguards as UI actions.

Expected: watcher debounce is tested by state conditions, never a fixed delay. Atomic replace and partial-write behavior is covered. External data cannot invoke arbitrary commands or change files through a reply body.

### UI-10: Built-in/custom themes and motion

1. Visit every core screen in Follow VS Code (light/dark/high contrast fixtures), GitHub Light, GitHub Dark, Bitbucket Light, Bitbucket Dark and High contrast. Assert token values and inspect screenshots against accepted references.
2. Change editor font and VS Code syntax-token customizations. Assert code font/syntax follow the active editor theme and visible diffs retain sufficient contrast.
3. Open the custom editor, change diff/comment/severity colors and export JSON. Reset, import that JSON and assert exact round trip; malformed or unsafe values must not partially apply.
4. Switch tabs, expand a file/context/thread, resolve a thread and show a toast while recording. Inspect timing between 120 and 220 ms and absence of bounce/layout jump.
5. Enable the extension's reduced motion, then disable it and emulate the OS preference separately. Assert all nonessential CSS and JavaScript/Web Animations transitions stop in both cases.

Expected: screenshots cover each built-in theme and responsive viewport; color values exist in theme tokens rather than component literals. Persist the chosen theme/settings after reload. No telemetry is collected.

### UI-11: Full review tab, browser and static sharing

1. Open the full review tab from the panel. Assert same review/session/selection and an intact responsive toolbar, tabs, tree and diff.
2. Start Open in browser, copy its link and open it in a fresh browser context. Assert the same fixture review with no extension-only API errors.
3. Verify the server listens only on loopback and requires the random token. Test missing/invalid token, unexpected Host/Origin, traversal paths and encoded variants; assert no review data or arbitrary workspace file is returned.
4. Open read-only share mode. Assert writing controls are unavailable and crafted requests cannot reply, resolve, stage or mutate descriptions.
5. Export a self-contained static HTML file, stop the viewer and open the file offline. Assert diff/comments/themes/navigation render without network calls or active write controls.
6. Close the review and deactivate the extension. Assert server sockets and test-owned subprocesses close; an unrelated workspace/server stays running.

Expected: documentation screenshots crop out access-token URLs. Browser tests use the same production bundle and realistic host messages, not a separate mock UI.

### UI-12: Entire review with keyboard and assistive technology

1. Start from the contributed keyboard shortcut. Complete onboarding and choose a review scope with keyboard only.
2. Traverse toolbar, tab list, tree and diff gutters; expand/collapse folders/files/context, select a line/range and add a severity/tagged comment using documented shortcuts.
3. Reply, edit, undo delete, resolve/reopen, navigate next/previous comment/change and apply filters without pointer input.
4. Stage a fixture hunk, edit a description, export and open Settings/shortcut help. Assert focus enters dialogs, remains trapped appropriately and returns to the invoking control after close.
5. Run axe against every tab, composer, dialog, theme editor and responsive drawer. Check all themes' text/nontext contrast, high contrast and forced-colors behavior.
6. A human tester repeats the main review/comment/export path using NVDA on Windows, VoiceOver on macOS and Orca on Linux. Record announced line side/number, severity, status changes, selected tab, progress and error messages.

Expected: no keyboard trap or inaccessible hover-only action; visible focus, logical order and comprehensible accessible names. Escape preserves entered text until discard is confirmed. Automated accessibility checks do not replace the manual pass.

## Visual comparison and approval

Capture real live GitHub Files changed and Bitbucket pull-request pages as references in light/dark themes, plus matching description, commits, threads and composers where available. Use public neutral sample content, no real account data. Store reference PNGs and a provenance manifest containing provider URL, capture UTC date, theme, viewport, device scale and screen; do not use generated mockups as references. Copy equivalent public code into the local fixture for comparison without making external writes.

Use a fixed 1600 x 1000 VS Code window at UI scale 1 and the same editor font for full-window captures. Browser snapshots use 1440 x 1000, 1280 x 800 and 800 x 900 at device scale 1. Record the measured extension webview width because workbench chrome changes its available area. Maintain separate baseline sets by OS, VS Code version and viewport. Follow VS Code theme baselines explicitly include light, dark and high contrast; test the five additional named built-in choices as separate sets.

Use deterministic clocks and neutral commit metadata instead of hiding product content. Wait for font loading and idle transitions before baseline captures; verify motion separately. Proposed comparison calibration is per-channel threshold 0.1 and at most 150 changed pixels for a full snapshot. These values are a starting plan, not an approved waiver: the human reviewer sets/approves the baseline and tolerance after viewing actual captures. Never loosen a threshold to absorb an unexplained regression. Even a visible difference within tolerance is logged for review.

Generate side-by-side reference/current images and a difference image for every core screen. File each visible layout, spacing, color, iconography or interaction difference as a bug with owner slot, severity, reproduction and artifact path. The visual gate passes only when a human reviewer explicitly agrees the products are visually equivalent apart from branding. Record that person's decision against the exact run/commit and baseline hashes. No such decision has occurred yet.

Promote accepted, current real screenshots to `docs/images` and `media`, with descriptive light/dark names and alt text. Use the recorded flows to regenerate clips under ten seconds for comment, resolve, stage-hunk, export and theme switching. Verify each generated clip is playable, correctly framed and current; do not label a tooling probe or browser mock as product media.

## Performance, accessibility and resilience gates

Measure open time from invoking the actual review command to the first usable diff, complete file-tree counts and enabled navigation. A 5,000-line fixture and a separate 300-file fixture each must open in under 2,000 ms. Test cold and warm launches, record wall-clock traces and hardware, and retain every run. Virtualization must bound rendered rows without making offscreen search, comments, navigation, selections or screen-reader access incorrect.

Record scroll on a visible 60 Hz or higher display with browser/Electron frame metrics and trace. The requirement is 60 frames per second; report actual frame intervals and dropped frames and inspect the video for stalls. Measure recording overhead independently without substituting that result for the required recorded product flow. CI or headless timing alone does not prove perceived smoothness. Do not lower the target when a machine or recorder cannot sustain it; document the limitation and rerun on suitable hardware.

Accessibility acceptance is zero unresolved serious/critical axe violations plus manual focus/screen-reader findings resolved. Check WCAG AA: normal text at least 4.5:1, large text and essential nontext indicators at least 3:1, including diff/severity colors, placeholders, disabled states where applicable and focus rings. Cover zoom to 200%, high contrast, forced colors and reduced motion. Record the tested screen reader/version and actual announcements.

Run every core flow on Windows, macOS and Linux in both the minimum supported VS Code version and the latest stable version selected at execution time. Linux CI requires a real virtual display for Electron; retain recordings and screenshots from each platform. Pin versions and never infer current latest from this assessment's installed 1.148.0. Provider fixtures run offline; optional live provider smoke tests cannot replace them.

Resilience flows cover a corrupt/unknown-version review file, partial bridge writes, stale Git snapshot, missing Git executable, empty/root/merge commit, no repository, no remote, offline provider, expired token, failed export path and local-server port contention. The UI must preserve last known valid review data and show a cause plus retry/fix action, without a blank panel or swallowed error.

## Release sign-off

Release stays No-go until product source/build exists; all twelve recorded flows are green across the platform/version matrix; tester inspection and human visual/beginner approvals are recorded; performance/accessibility/security checks pass; the final packaged VSIX passes clean-profile smoke; and there are no blocker or major bugs. This document grants no exception and certifies no product feature.
