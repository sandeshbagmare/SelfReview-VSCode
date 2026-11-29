# Theme and Experience Implementation Plan

> Execute these tasks through the assigned feature slot, followed by independent review and tester sign-off. Steps use checkbox (`- [ ]`) syntax for tracking. The owner's supplied build authorization and execution method apply.

**Goal:** Deliver features 63–70 with the six specified themes, editable theme tokens, controlled motion, a beginner walkthrough, keyboard operation, accessible states and localised settings.

**Architecture:** Pure shared types validate serializable theme data; webview adapters resolve VS Code CSS variables into the same token map used by the browser viewer. Presentation preferences live separately from review data. Svelte components consume tokens and a single effective motion preference; host commands validate and persist explicit settings.

**Tech stack:** Strict TypeScript, Svelte, CSS custom properties, VS Code configuration and memento APIs, Vitest, Playwright, axe. Exact package versions belong to the foundation lockfile and DEPENDENCIES.md; this plan adds no package by itself.

**Spec:** PROJECT.md and FEATURES.md, features 63–70; owner brief sections 13 and 15. The complete source brief was supplied to the manager. This plan repeats the experience values needed to implement its tasks.

**Current state:** Planning draft, 2026-11-29. The directory is not a cloned checkout. No implementation, tests, screenshots, visual approval or accessibility pass is claimed. Proposed paths below are created after foundation interfaces merge; only this document is owned by Slot 8 now.

## Global constraints

- Keep the existing marketplace identifier (SandeshBagmare.selfreview), MIT licence, Svelte webview, local-only browser viewer and zero telemetry collection.
- No bundled model providers or credential commands. External tools integrate through files, exports and commands.
- No development-tool attribution in shipped code, commits, comments, documentation or release notes.
- Strict TypeScript, no implicit any or unused code; lint, format, tests and documented public functions.
- UI follows GitHub Files changed for diffs and Bitbucket for sidebar and severity treatment; no new visual language.
- All colours are CSS variables defined per theme, never hard coded in components.
- Six built-ins: follows VS Code, GitHub Light, GitHub Dark, Bitbucket Light, Bitbucket Dark, high contrast.
- Motion durations between 120 and 220 ms, ease-out; nothing bounces. Reduced motion setting and operating system preference both disable non-essential motion.
- UI font: Segoe UI, Helvetica, Arial, sans serif, 14 px, with 12 px metadata. Spacing uses a 4 px grid; card radius 6 px and button/chip radius 4 px. Diff font uses the editor font, approximately 12–13 px with 20 px line height.
- Default sidebar width 280 px; below 900 px use a slide-over drawer and unified diff without overwriting the user's stored split preference.
- Only real running-product screenshots/videos count as evidence. Human approval of visual equivalence and a beginner review within five minutes remain release gates.

## Review focus

1. Theme JSON or a colour text field must never introduce executable CSS, remote resources or prototype keys; X-02 tests rejected values and retained prior settings.
2. OS reduced motion changing while an animation runs must end motion immediately and leave a usable, focused UI; X-03 tests the preference event during comment resolution.
3. A walkthrough launched over a real review must never stage, modify, replace or export the user's source as sample data; X-04 tests session identity and files before/after.
4. Virtualized and responsive UI must remain operable without a pointer or a lost keyboard target; X-05 tests navigating to an offscreen line and closing the narrow drawer.
5. Missing translations, long translated labels and invalid saved preferences must produce a usable English fallback without hiding actions or overwriting review JSON; X-06 tests each condition.

## Ownership and handoffs

Slot 8 owns `src/shared/theme.ts`, `src/theme/`, `src/settings/`, `src/shared/i18n.ts`, `webview/app/experience/`, `webview/styles/tokens.css`, `webview/styles/motion.css`, locale tables and their unit tests. Architect owns bootstrap/message unions and the manifest; coordinate additions before editing those shared files. Diff Slot 4 owns the app shell, file tree and diff components. Comments Slot 5 owns composers and threads. Slot 8 supplies their token/motion/focus contracts and reviews their consumption. Viewer Slot 9 consumes resolved tokens; it does not reimplement theme rules. Tester Slots 10/11 own independent integration and UI acceptance suites and file findings back to Slot 8.

X-01 through X-03 are checklist sections of board task T-019 and use `feature/T-019-themes`. X-04 through X-06 are checklist sections of board task T-020 and use `feature/T-020-experience`. Do not create extra branches for a plan subsection.

## Contracts

`src/shared/theme.ts` exports:

```ts
type ThemeId = 'vscode' | 'github-light' | 'github-dark' |
  'bitbucket-light' | 'bitbucket-dark' | 'high-contrast';
type HexColor = string; // Runtime validator permits only #RRGGBB or #RRGGBBAA.
type ThemeSelection = { kind: 'builtin'; id: ThemeId } |
  { kind: 'custom'; id: string };
interface ThemeDocument {
  schemaVersion: 1;
  name: string;
  base: ThemeId;
  colors: Record<ThemeToken, HexColor>;
}
interface ThemeEnvironment {
  kind: 'light' | 'dark' | 'high-contrast' | 'high-contrast-light';
  editorFontFamily: string;
  editorFontSize: number;
}
interface ThemeSnapshot {
  colors: Readonly<Record<ThemeToken, HexColor>>;
  editorFontFamily: string;
  editorFontSize: number;
}
```

`ThemeToken` is a closed union of the rows below. `validateTheme(input: unknown): Result<ThemeDocument>` uses the architect's Result/error model. `resolveTheme(selection: ThemeId | ThemeDocument, environment: ThemeEnvironment): Readonly<Record<ThemeToken, HexColor>>` is pure and never mutates its input. `contrastRatio(foreground: HexColor, background: HexColor, canvas: HexColor): number` composites alpha against an opaque canvas and uses WCAG relative luminance. These functions are implemented in `src/theme/{validate,resolve,contrast}.ts`.

The VS Code webview resolves its `--vscode-*` CSS variables using `getComputedStyle`, normalizes allowed computed values to literal hex, and fills missing values from the light/dark/high-contrast fallback. The host supplies `ThemeEnvironment` (theme kind and editor font settings), but cannot enumerate resolved UI colors through the stable extension API. The webview produces a separate validated `ThemeSnapshot` for browser and static rendering; it does not place resolved colors on `ThemeEnvironment`. Observe theme changes and re-resolve; dispose observers when the panel closes. See the [official webview theming guide](https://code.visualstudio.com/api/extension-guides/webview#theming-webview-content).

The webview submits a `ThemeSnapshot` using the architect's strict message protocol. The host treats it as untrusted: allow only the closed colour map and bounded font data, never arbitrary CSS. Serialized browser/static output receives the last validated resolved tokens and editor font fallback; it does not load VS Code stylesheet URLs. Before such a handoff, theme resolution must complete. Native syntax token rendering remains Slot 4's separate feasibility gate; UI CSS variables alone cannot satisfy feature 5.

### Closed colour token set

Application CSS names are `--sr-` plus the kebab-case token name. Every colour declaration in components references one of these names, including severity styles, skeletons, focus and suggested changes. Syntax-highlight spans consume the separately validated highlighting palette.

| Token family | Exact token names | Purpose |
| --- | --- | --- |
| Canvas | `canvas`, `subtle`, `border`, `controlBorder`, `text`, `muted` | Main surfaces, decorative borders, input boundaries and readable labels |
| Interaction | `accent`, `accentText`, `focusRing`, `hover`, `selection` | Links, primary buttons, focus and current row |
| Diff | `addedBackground`, `deletedBackground`, `addedGutter`, `deletedGutter`, `addedWord`, `deletedWord`, `addedText`, `deletedText`, `hunkBackground`, `hunkText` | Line/word changes, statistics and hunk controls |
| Comments | `commentBackground`, `commentBorder` | Thread/composer surfaces |
| Severity | `blockerForeground`, `blockerBackground`, `majorForeground`, `majorBackground`, `minorForeground`, `minorBackground`, `nitForeground`, `nitBackground`, `suggestionForeground`, `suggestionBackground`, `questionForeground`, `questionBackground` | Badges, matching icons and thread accent bars |

There are 35 tokens. Severity foreground also supplies its thread accent; use text, an icon and a label in addition to colour. Never derive a severity from comment tags. The six priorities remain blocker, major, minor, nit, suggestion and question.

### Reference seeds and derivation

These seeds repeat the owner's approximate targets, not measured screenshots. Each table cell is a token value. Remaining engineering candidates must pass contrast and the live reference comparison before baseline approval.

| Token | GitHub Light | GitHub Dark | Bitbucket Light | Bitbucket Dark |
| --- | --- | --- | --- | --- |
| canvas | `#ffffff` | `#0d1117` | `#ffffff` | `#1d2125` |
| subtle | `#f6f8fa` | `#161b22` | `#f4f5f7`* | `#22272b`* |
| border | `#d0d7de` | `#30363d` | `#dfe1e6` | `#3d474f` |
| text | `#1f2328` | `#e6edf3` | `#172b4d` | `#b6c2cf` |
| muted | `#656d76` | `#7d8590` | `#5e6c84`* | `#9fadbc`* |
| accent | `#0969da` | `#2f81f7` | `#0052cc` | `#579dff` |
| addedBackground | `#e6ffec` | `#2ea04326` | `#e3fcef` | `#164b35`* |
| deletedBackground | `#ffebe9` | `#f8514926` | `#ffebe6` | `#5d1f1a`* |
| addedWord | `#abf2bc` | `#2ea04366`* | `#abf5d1`* | `#216e4e`* |
| deletedWord | `#ff818266` | `#f8514966`* | `#ffbdad`* | `#ae2a19`* |

An asterisk marks a Slot 8 starting choice where the brief supplies no exact value. Derive `commentBackground=canvas`, `commentBorder=border`, `hover=subtle`, `selection=mix(accent,canvas,12%)`, `focusRing=accent`, `hunkBackground=mix(accent,canvas,8%)`, `hunkText=text`, gutters from the corresponding line background with a further 8% foreground-colour mix. `mix` performs a deterministic per-channel sRGB blend with nearest integer rounding and returns opaque hex. All resulting values are materialized in the built-in token map; components perform no colour arithmetic. `controlBorder` chooses the nearest neutral shade to decorative `border` that reaches 3:1 on `canvas`. `accentText` chooses black or white with the higher contrast against `accent`. `addedText`/`deletedText` and severity foregrounds choose their named hue with at least 4.5:1 against their rendered background; theme tests pin the resulting literal values after reference calibration. If the seed fails a required pair, adjust the affected foreground minimally, record the divergence in the visual bug, and seek the required baseline approval; do not lower thresholds.

Light severity starting foreground hues: red `#b42318`, orange `#9a3412`, yellow/ochre `#735c0f`, grey `#59636e`, blue `#0969da`, purple `#8250df`. Dark hues: red `#ff938a`, orange `#ffb86c`, yellow `#f2cc60`, grey `#b6bec8`, blue `#79b8ff`, purple `#d2a8ff`. Backgrounds are an 8% foreground mix into canvas. Preserve hue identity; exact accepted values are frozen only after contrast and screenshot review.

Follow-VSCode maps canvas/text to editor background/foreground, subtle to editorWidget background, border to panel border, controlBorder to input border, muted to descriptionForeground, accent to textLink foreground, accentText to button foreground, focusRing to focusBorder, hover/selection to list hover/active selection, and changed lines to diffEditor inserted/removed backgrounds. Undefined values use the appropriate complete fallback map; do not emit invalid empty CSS. `--vscode-editor-font-family` and configuration supply code typography with `Consolas, 'Courier New', monospace` fallback. In the standalone viewer, use the exported snapshot and the fallback font if unavailable.

High contrast is a complete built-in, independent of a VS Code high-contrast installation: black canvas/subtle/comment backgrounds, white text/muted/borders/control borders/hunk text; yellow `#ffff00` accent/selection outline, black accentText, cyan `#00ffff` focus ring; added background/gutter `#003312`, deleted `#4a0010`, added word `#006622`, deleted word `#770022`, addedText `#b6ffb6`, deletedText `#ffb6c1`, hunk background black. Severity foregrounds use the dark hue set and all severity backgrounds black; hover/selection fill remains black with a visible focus/selected outline. Aim for at least 7:1 main and badge text. Under `forced-colors: active`, map CSS tokens to system Canvas/CanvasText/Highlight/HighlightText; keep system adjustments enabled. Test both dark and light OS forced-colour modes.

## X-01 — Built-in theme resolution (feature 63)

**Dependencies:** source checkout; architect shared Result/messages and Svelte build; diff shell mounts. **Owner:** Slot 8, with Slot 4 integration review.

**Files:** create `src/shared/theme.ts`, `src/theme/resolve.ts`, `src/theme/contrast.ts`, `src/theme/builtins.ts`, `webview/app/experience/theme-environment.ts`, `webview/app/experience/ThemePicker.svelte`, `webview/styles/tokens.css`; tests `tests/unit/theme-resolution.test.ts` and `tests/ui/themes.spec.ts`.

**Produces:** contracts above, a picker containing exactly the six built-ins plus saved custom themes, selected theme persisted through the settings interface in X-06. Preview changes only tokens; it does not remount review state or change diff/comments.

- [ ] Write failing tests `resolves_all_six_complete_maps`, `missing_vscode_variables_use_mode_fallback`, `unknown_builtin_id_is_rejected`, `theme_change_does_not_mutate_session` and `composites_transparent_diff_colours`. Assert exactly 35 keys, no empty colours, no input mutation and unrounded contrast thresholds.
- [ ] Run `npm run test:unit -- tests/unit/theme-resolution.test.ts`; record the intended failure before implementation.
- [ ] Implement pure resolution/contrast functions and the webview CSS-variable adapter. Declare non-colour spacing/type/radius tokens centrally. Re-resolve on VS Code theme change and preserve scroll, selection and unsent comments.
- [ ] Implement `ThemePicker.svelte` as a labelled keyboard-accessible dialog with selection preview, Apply and Cancel. Cancel restores the previously selected map. Escape returns focus to the theme toolbar button.
- [ ] Run unit tests, lint/type check and the six-theme UI sweep at 1440×960 and 800×900. Confirm responsive fallback and unchanged review state. Tester captures `themes/<theme>-<viewport>.png`, compares references, files differences and signs off only after approval.
- [ ] Commit the reviewed, tested deliverable as `feat: add built-in review themes`. Do not mark feature Verified from unit tests alone.

## X-02 — Custom theme editor, import and export (features 64–65)

**Dependencies:** X-01 and foundation settings/message contract. **Files:** `src/theme/validate.ts`, `src/theme/import-export.ts`, `webview/app/experience/ThemeEditor.svelte`, `tests/unit/theme-import.test.ts`, `tests/ui/custom-theme.spec.ts`.

**Interfaces:** `validateTheme(input: unknown): Result<ThemeDocument>`, `serializeTheme(theme: ThemeDocument): string`; host imports/exports through an explicit user file picker, UTF-8 and validated JSON. No arbitrary filesystem path arrives from the webview. Saved custom themes receive a local generated ID outside the portable ThemeDocument and live in extension globalState. Store at most 20; replacing an existing name requires explicit confirmation.

- [ ] Write failing tests `rejects_css_injection_and_prototype_keys`, `rejects_wrong_or_missing_tokens`, `rejects_future_schema_without_overwriting`, `roundtrips_alpha_and_unicode_name`, `rejects_oversized_theme_before_parse` and `cancel_preserves_current_theme`. Inputs include `url(https://example.invalid/a)`, `var(--x)`, `#fff`, `javascript:`, null, nested arrays, unknown keys and `__proto__`.
- [ ] Run the theme import tests to demonstrate the validation gap, then implement validation: plain object with own permitted keys only; version 1; trimmed name 1–80 Unicode code points; known base; exactly the closed 35-key map; each value matches `^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$`; input UTF-8 at most 64 KiB. Normalize hex to lowercase. Canvas must be fully opaque for deterministic rendering; reject every canvas alpha below `ff`. Other alpha colours are composited for contrast.
- [ ] Implement stable two-space JSON export with final newline and deterministic token order; exclude internal ID, local paths, state and review contents. Import failure preserves prior theme/selection and names the invalid field with a fix action.
- [ ] Implement grouped colour controls for canvas/diff/comments/severity, native colour picker plus alpha-capable hex text entry and live sample preview. All edits use draft tokens; Restore base resets the draft; Cancel discards it. Surface per-pair contrast ratios, accessible colour names, and actionable validation errors. Apply remains disabled for invalid or insufficient-contrast drafts; following an external VS Code theme reports any inherited limitation without changing the user's editor theme.
- [ ] Run unit/lint/type checks; tester imports/exports the same file in VS Code and browser, verifies matching token snapshots, edits each group, cancels and reapplies, and captures the editor. Confirm malicious input creates no resource requests or style/script execution.
- [ ] Commit as `feat: add portable custom themes`; independent tester records feature 64/65 evidence.

## X-03 — Motion and loading/error/empty states (feature 66)

**Dependencies:** X-01 and owner components. **Files:** `webview/app/experience/motion.ts`, `webview/styles/motion.css`, `webview/app/experience/StatusPanel.svelte`, `tests/unit/motion.test.ts`, `tests/ui/motion.spec.ts`; coordinate call-site edits with Slots 4/5/6.

**Interfaces:** `effectiveReducedMotion(setting: boolean, osPreference: boolean): boolean`; `motionDuration(kind: 'press' | 'tab' | 'panel' | 'comment' | 'hunk' | 'toast', reduced: boolean): number`. Return 0 if reduced, otherwise press=120, tab=160, panel=180, comment=180, hunk=180, toast=160 milliseconds. Use a shared ease-out timing curve; no spring, bounce or parallax.

- [ ] Write failing tests for the four setting/OS combinations, runtime preference changes, zero JS durations under reduced motion, and cancellation of an active resolve animation without dropping focus or leaving a phantom comment.
- [ ] Run the motion tests, then implement a reactive matchMedia listener for `(prefers-reduced-motion: reduce)` with cleanup. Effective preference is logical OR; an app switch cannot force animation over OS reduction. When effective preference becomes true, cancel ongoing animations and finalize their layout/state immediately.
- [ ] Wire duration 0 into Svelte transition/animate parameters and programmatic `Element.animate`; CSS media overrides alone do not cover runtime animations. Supply CSS duration tokens and remove smooth scrolling and shimmer when reduced. Skeleton blocks and an accessible loading label remain visible without motion. Svelte transition duration is an explicit option in the [official transition reference](https://svelte.dev/docs/svelte/svelte-transition).
- [ ] Apply motion to tab underline, panel/chevron expansion, new/resolved comments, hunk expansion, toast and button press; coordinate owner patches one path set at a time. Do not animate thousands of rows when a review loads; animate the panel boundary. No layout loop on scroll.
- [ ] Provide state components per screen: local decorative icon/illustration marked aria-hidden, one explanatory sentence, primary recovery/choose-scope action; skeleton while loading; typed error explanation plus likely cause and Retry/Fix. Announce loading/status politely, errors once, and never every diff row. No blank screen or indefinitely spinning loader.
- [ ] Run unit checks and live UI tests with normal motion, application reduction, OS reduction, and a change during animation. Save short recordings and screenshots of each state. Animation tests inspect computed/runtime durations and final focus/state, avoiding arbitrary sleeps.
- [ ] Commit as `feat: add accessible review transitions`; tester signs feature 66 after inspecting recordings.

## X-04 — First-run walkthrough and isolated sample review (feature 67)

**Dependencies:** core review/comment/export functionality, not a decorative tour of absent actions. **Files:** `src/settings/onboarding.ts`, `webview/app/experience/Walkthrough.svelte`, `webview/app/experience/sample-review.ts`, `tests/unit/onboarding.test.ts`, `tests/ui/onboarding.spec.ts`; architect owns manifest walkthrough contribution.

**Interfaces:** `OnboardingState { version: 1; status: 'new' | 'dismissed' | 'completed' }` stored in globalState; `selfreview.walkthrough` always reopens it. Use one deterministic, labelled in-memory sample session and temporary sample exports; never put sample files in the active repository or replace `.selfreview/review.json`. Sample Git mutations and remote actions are disabled and explained; completion is driven by real sample comment/export actions through the same components.

- [ ] Write failing tests `sample_never_replaces_active_review`, `sample_has_no_git_mutation_capability`, `walkthrough_status_survives_restart`, `dismissed_walkthrough_does_not_reopen`, and `reopen_can_restart_after_completion`.
- [ ] Run those tests, then implement first-run entry after activation, using the complete core UI once ready. Offer Start sample review, Review my changes and Skip. Choosing real changes leaves a gentle checklist and never stages automatically. An unfinished sample may restart from its initial fixture after reopening; its lifecycle never affects a real review.
- [ ] Implement five steps: choose scope and inspect file tree; toggle split/unified; add a line comment and severity; reply then resolve/reopen; choose an export format and save/copy. Each step focuses a labelled real control, explains one action and has Back/Next/Skip/Close. Keep overlays out of the target control's keyboard path; do not close/discard an existing composer to start the tour.
- [ ] Mark completion only after the required comment and export actions occur, or an explicit Finish walkthrough choice. Explain how to reopen from Help. Persist dismissed/completed status after successful host acknowledgement; do not imply an in-memory sample survives process exit.
- [ ] Tester runs a clean profile and a profile with an active review/unsent comment, closes/reopens the extension, and verifies all original files/session IDs and drafts. Capture every step from the actual extension. A person unfamiliar with SelfReview must finish scope→severity comment→export within five minutes using only the walkthrough; record time, failure points and consented anonymized notes. This human usability check is separate from Playwright automation.
- [ ] Commit as `feat: guide first-time reviews`. Feature 67 stays unverified until both live and beginner evidence exist.

## X-05 — Keyboard, semantics, contrast and responsive focus (features 68–69)

**Dependencies:** implemented feature surfaces; participates in every owner review rather than deferred repair. **Files:** `webview/app/experience/shortcuts.ts`, `webview/app/experience/ShortcutSheet.svelte`, `webview/app/experience/focus.ts`, `tests/unit/shortcuts.test.ts`, `tests/ui/keyboard.spec.ts`, `tests/ui/accessibility.spec.ts`, `docs/keyboard-shortcuts.md`.

**Contracts:** all feature actions have a reachable labelled button/menu item and keyboard path; the shortcut sheet is generated from the same descriptor table used by handlers. Never install a global single-letter handler while typing in input, textarea, select, contenteditable, code editor or a composition session. Host chord only opens the panel; panel-specific keys act only inside it. Respect user VS Code binding overrides.

| Action | Default key/path inside the review |
| --- | --- |
| Open review | Existing Ctrl+Shift+R / Cmd+Shift+R contribution, checked for conflicts on the supported VS Code versions |
| Shortcut sheet | `?` outside an editor; also labelled Help button |
| Next / previous changed hunk | `Alt+ArrowDown` / `Alt+ArrowUp` outside an editor |
| Next / previous comment | `Alt+Shift+ArrowDown` / `Alt+Shift+ArrowUp` outside an editor |
| Tab selection | ArrowLeft/ArrowRight/Home/End while the tablist has focus; Enter/Space activates |
| File tree | Up/Down, Home/End, Right expands/enters, Left collapses/parent; Enter reveals file; separate labelled viewed checkbox |
| Comment focused line | Enter/Space on the focusable gutter action; Shift+ArrowUp/Down extends a keyboard range before Enter opens composer |
| Submit comment/reply | Ctrl+Enter / Cmd+Enter in the composer |
| Cancel / close | Escape; non-empty draft opens discard confirmation and retains draft when cancelled |
| Stage hunk/lines, edit commits, descriptions, export, theme, settings | Tab to labelled action or its menu, Enter; all available in the sheet with focus instructions |

Exact direct shortcuts are a Slot 8 default; supported-platform conflict tests may require a revised binding before shipping. Do not take over platform text-selection/browser shortcuts. No action is mouse-only merely because it lacks its own chord.

- [ ] Write failing shortcut/focus tests: no command during IME/text input; chooser Escape restores opener; successful comment save returns to its line; resolution preserves target; a removed file moves focus to its nearest surviving file; drawer close returns to Files toggle.
- [ ] Run tests, implement descriptor-based handlers and focus helpers, then coordinate owner changes. Use semantic headings/landmarks, tab/tabpanel links, tree levels and expanded state, labels naming path/side/line, aria-pressed toggles, live status and progress value/text. Mark decorative icons hidden. Expose all hover actions on `:focus-within`; do not rely on tooltip text as the accessible name.
- [ ] Preserve keyboard targets during virtualization. Jump commands materialize and scroll the destination before focusing it; line/range navigation is deterministic without dragging. Provide a screen-reader-friendly unified path with explanatory side/old/new line text; confirm the virtualizer's accessible representation with Slot 4 before accepting it.
- [ ] Add labelled draggable/keyboard-resizable sidebar divider; arrow keys adjust width, Home restores 280 px. Responsive drawer traps focus only while open, closes with Escape, restores the opener and cannot obscure the currently focused control. At 200% zoom no controls become unreachable; tab and toolbar overflow use an accessible menu.
- [ ] Test unrounded minimum contrast on computed/composited colours: 4.5:1 all normal UI/code text, metadata, line numbers and badge labels; 3:1 required control indicators and focus against each adjacent surface. Decorative card borders need not meet 3:1 when readable content already identifies the region. Use reference tokens and fix failing functional pairs without silently replacing the design. The thresholds follow [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) and [non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html).
- [ ] Tester runs axe on every tab/dialog/composer and all themes at wide/narrow sizes, inspects both forced-colour modes, completes the entire review/export using only keys, and performs a manual screen-reader pass (NVDA on Windows; platform equivalents in compatibility runs). Log announcements, focus sequence and remaining failures; an axe pass alone is insufficient. Store contrast pair results and actual screenshots per theme alongside the UI run.
- [ ] Commit as `feat: support keyboard and accessible reviews`; feature 68/69 sign-off requires recordings, manual reading evidence and zero unresolved major accessibility bugs.

## X-06 — Settings, persistence and localised strings (feature 70)

**Dependencies:** foundation host settings request/ack and X-01 types. **Files:** `src/shared/i18n.ts`, `src/settings/preferences.ts`, `webview/app/experience/Settings.svelte`, `webview/app/experience/messages/en.json`, `package.nls.json`, `tests/unit/preferences.test.ts`, `tests/unit/i18n.test.ts`, `tests/ui/settings.spec.ts`; architect merges manifest configuration entries.

**Interfaces:** `ReviewPreferences { schemaVersion: 1; theme: ThemeSelection; reducedMotion: boolean; defaultView: 'split' | 'unified'; wrapLines: boolean; ignoreWhitespace: boolean }`; `translate(key: MessageKey, params?: Readonly<Record<string, string | number>>): string`. Keys form a closed English-source union. Unknown locale falls back to English; missing translation falls back per key, including plural variants. A debug/test-only pseudo-locale expands text 40% and introduces accented characters/RTL content to find clipped layouts; it is not labelled as a supported translation.

- [ ] Write failing tests `rejects_unknown_setting_and_wrong_type`, `corrupt_saved_preferences_keep_review_untouched`, `host_failure_leaves_last_saved_value`, `missing_locale_and_key_fall_back_to_english`, `placeholder_values_render_as_text`, and `pluralized_counts_match_zero_one_many`.
- [ ] Run tests, implement strict preference validation and host-side allowlist updates. Persist user defaults in VS Code configuration, custom themes/onboarding in globalState, and view-only per-workspace widths/filter/collapsed navigation in workspaceState. No preference is stored in review JSON. Recover invalid persisted preferences with a localized explanation and safe defaults; never reset the user's review.
- [ ] Implement a labelled settings dialog containing theme/custom editor, default diff mode, wrap, whitespace and reduced motion controls, plus keyboard/onboarding links. Settings remain keyboard reachable in the browser's read-only view; read-only refers to review/Git data, not local presentation choices. Save is acknowledged by the host; failure preserves the previous value with Retry. Standalone presentation changes use local browser storage only and never post review mutations.
- [ ] Route every visible label, accessible name, empty/error state, command title and tooltip through the locale table or `package.nls.json`. Host-facing messages use `vscode.l10n` where supported by the retained minimum VS Code version; bundle fallback strings. Avoid concatenated sentence fragments, innerHTML interpolation and locale-dependent persisted IDs. Use Intl for dates/counts/relative time with valid locale fallback; preserve author/code text as user data.
- [ ] Implement no telemetry collector, network analytics call, unique usage identifier or analytics dependency. Settings state plainly that usage data is not collected; do not add a switch promising unsupported collection. The privacy note explains only user-triggered remote operations. Verify the static/browser shell cannot load remote fonts, icons or analytics assets.
- [ ] Run unit/lint/type checks; tester changes each setting, reopens the panel and profile, injects invalid preferences, denies persistence, tests pseudo-locale/RTL strings and records a network trace showing no unsolicited requests. Confirm locale table exhaustiveness and a source scan for user-visible literal strings. Existing external remote tests remain separate.
- [ ] Commit as `feat: add local review preferences and localized messages`; tester records feature 70 evidence.

## Required evidence and release handoff

For each task report record the implementation commit, exact checks and results, feature IDs, known defects, screenshot/video paths and independent reviewer. Tester sign-off goes through the manager into STATUS.md; this planning file cannot authorize Verified.

Slot 11 must capture real GitHub/Bitbucket light/dark references and compare actual SelfReview screens, including six-theme gallery, theme editor, settings, keyboard focus and all walkthrough steps. Store product screenshots under `tests/ui/artifacts/<run>/`, publish selected approved copies to `docs/images/` with descriptive alt text, and produce a theme-switch clip under 10 seconds from the test recording. References are testing evidence, not fabricated product assets. The root release pipeline regenerates assets; no screenshot baseline is approved here.

Open feasibility dependencies: complete source checkout and pinned dependencies; live desktop automation availability; native syntax-token extraction across installed themes; exact reference calibration; human baseline and beginner sign-off. These are explicit unverified gates, not scope deferrals. Features 63–70 stay in the 1.0 backlog until the required implementation and evidence exist.
