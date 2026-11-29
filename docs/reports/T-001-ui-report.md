# T-001 independent foundation UI verification

Tested commit: `d4c78c0bfbfa61089112ba5fd56b59996c8fd9e9`. Slot 11, 2026-11-29.

**Verdict: PASS for the foundation UI smoke on Windows VS Code 1.148.0 and minimum 1.90.0.** This does not verify the 70 core review features, the complete extension, or release readiness.

## Curated final evidence

This report links only the curated final set suitable for copying into the checkout. Historical failures, raw setup videos/storyboards, machine-specific scripts and full diagnostic logs remain preserved locally outside the source checkout. They are not claimed to ship with the project. Tested data and the original verdict are unchanged; the curated result summary is explicitly a derivative and records checksums of the unchanged original results.

- [Curated final results](T-001-ui-curated/summary.json).
- [Exact build and asset metadata](T-001-ui-curated/build-metadata.json).
- [Inspection manifest and screenshot checksums](T-001-ui-curated/inspection-manifest.json).
- [Safe local diagnostic archive index](T-001-ui-curated/diagnostic-index.json), with relative archive names/checksums and explicit non-distribution flags.

## Execution and provenance

The final runner asserted the exact source HEAD and clean worktree before copying the architect's production build assets, and asserted the same HEAD and clean status after both runs. Source, dependencies, Git state, installed editors, system ACLs and security settings were not edited by the tester. Generated out/media files are ignored build outputs, not Git-tracked files; their exact hashes are below.

- Local commands were `node docs/reports/T-001-ui-artifacts/run.cjs` and `node docs/reports/T-001-ui-artifacts/inspect-videos.cjs`; both exited 0. These local machine-specific scripts are retained diagnostically rather than linked as shipped files.
- Orchestration: Node v26.13.1, cached Playwright 1.65.1, Windows 10.0.26200 x64. This does not establish T-002's future pinned project harness reproducibility.
- Each run used an isolated task-owned profile/extensions directory, an actual extension-development host, the hashed build snapshot, and a neutral generated Git fixture. Only that fixture was trusted through normal UI after asserting the task-owned user-data path. Electron sandbox and workspace trust remained unchanged.
- Minimum 1.90.0 reused the previously downloaded official Microsoft-signed archive. Installed 1.148.0 is an observed local version, not a claim about the current public stable release.

## Final results

| Check | VS Code 1.148.0 | VS Code 1.90.0 |
| --- | --- | --- |
| Normal fixture-only trust and explicit trusted-state wait | Pass | Pass |
| Localized contributed command activates actual webview | Pass | Pass |
| Real transport reaches connected UI and explicit unavailable-tools copy | Pass | Pass |
| External CSS and computed padding/line height | Pass | Pass |
| Actual product script nonce and restrictive product policy | Pass | Pass |
| Actual frame disposal, reopening and connected state | Pass | Pass |
| Developer Reload Webviews: new document and connected state | Pass | Pass |
| Browser CSP rejects inert unsigned inline script | Pass | Pass |
| Three final stage screenshots opened and inspected | Pass | Pass |
| Full recording decoded; entire timeline storyboard inspected locally | Pass | Pass |

### VS Code 1.148.0

- Actual application `1.148.0`, Electron `43.8.10`, Electron main Node `24.22.1`, Chromium `150.0.7871.250`.
- Final run 2026-11-29T14:33:12.045Z to 2026-11-29T14:34:29.988Z; 3 of 3 lifecycle stages passed; no uncaught page errors.
- Computed main padding `24px`, body font `13px`, paragraph line height `20.8px`; external CSS loaded and product nonce matched policy.
- [Connected screenshot](T-001-ui-curated/1.148.0/01-connected.png), [reopened screenshot](T-001-ui-curated/1.148.0/02-reopened.png), [reloaded screenshot](T-001-ui-curated/1.148.0/03-reloaded.png). All three were opened and inspected.
- Original local recording: 2,958,432 bytes, 29.64 seconds, 1440 x 900; full decoder playback reached ended. Raw setup recording and sampled storyboard remain local, indexed by checksums; no broken distribution link is provided.

### VS Code 1.90.0

- Actual application `1.90.0`, Electron `29.4.0`, Electron main Node `20.9.0`, Chromium `122.0.6261.156`.
- Final run 2026-11-29T14:34:30.687Z to 2026-11-29T14:35:38.594Z; 3 of 3 lifecycle stages passed; no uncaught page errors.
- Computed main padding `24px`, body font `13px`, paragraph line height `20.8px`; external CSS loaded and product nonce matched policy.
- [Connected screenshot](T-001-ui-curated/1.90.0/01-connected.png), [reopened screenshot](T-001-ui-curated/1.90.0/02-reopened.png), [reloaded screenshot](T-001-ui-curated/1.90.0/03-reloaded.png). All three were opened and inspected.
- Original local recording: 1,713,995 bytes, 13.28 seconds, 1440 x 900; full decoder playback reached ended. Raw setup recording and sampled storyboard remain local, indexed by checksums; no broken distribution link is provided.

The six screenshots show readable connected foundation copy and the explicit statement that diff/comment tools are still being integrated. No clipping or blank product panel was seen. Surrounding built-in workbench panels differ between versions; they are not SelfReview feature differences.

## CSP and observer limits

The negative CSP probe added only an inert test flag/script to the running test document, never feature code or a successful host message. Both browsers reported `blockedURI: inline`, `effectiveDirective: script-src-elem`; the flag stayed false and the test node was removed. The expected CSP rejection remains part of retained diagnostic logs.

The Svelte product reaches connected state only through its real correlated host transport. No mocked response, reconstructed markup or direct store mutation was used. Exact bootstrap JSON fields, including empty capabilities/null session, were not separately captured live: VS Code rewrites its inner document and early preload listeners do not reliably retain that envelope. The report therefore claims actual connected/unavailable-tools UI, not independently captured JSON body fields.

VS Code also injects its own platform inline script/styles. Product nonce assertions target shipped media/webview.js and pass. Preload CSP arrays are not complete proof of absence during document rewriting; actual asset loading, rendering, retained logs and the post-ready negative CSP probe are the meaningful checks.

## Platform observations and limitations

- Installed 1.148.0 retained repeated VS Code-internal AgentHostCustomizationMarketplace/policy-context-unavailable errors, with stacks inside VS Code platform code. No SelfReview cause is established.
- Minimum 1.90.0 retained one ERR_NAME_NOT_RESOLVED console entry without an attributable resource location. Required product JS/CSS and connected state loaded; this remains an environment/observer investigation for T-002, not a discarded error or claim of an entirely clean workbench console.
- Both final logs retain the expected inline-script CSP rejection; neither run had an uncaught page error.
- All six stage screenshots were directly inspected. Both recordings were fully decoded and their full timeline reviewed via two-second sampled storyboards. This is not frame-by-frame manual video review, human baseline approval, or a 60 fps performance pass.
- Raw local setup recordings can include standard workspace-trust UI and built-in panels; they and their setup storyboards are excluded from the curated checkout evidence. Future public demos must be captured/trimmed after setup.
- Only Windows minimum/installed-version foundation smoke ran. Core review features, packaged VSIX installation, cross-platform CI, accessibility/performance/reference comparisons and release approval remain pending.

## Historical diagnostics retained locally

The safe index records archive names/tree checksums; no historical media is claimed to ship. Originals were not deleted or modified. Earlier failures remain honestly described:

- harness-normalization-failure: tester compared normalized and unnormalized Windows paths; stopped before trust.
- harness-manage-locator-failure: tester selected the settings gear named Manage rather than trust-banner text.
- harness-platform-script-nonce-failure: tester incorrectly required VS Code platform scripts to use the product nonce.
- harness-preload-observer-failure: envelope-observer limitation and a minimum-version command issued before trust propagated; SelfReview correctly rejected the untrusted command. Concurrent architect edits dirtied that earlier worktree, not the final candidate.
- harness-development-frozen7c: successful older-snapshot harness development, not final-candidate evidence.

## Final tested asset SHA-256

- `package.json`: `56a2a0d2a8f1dbd67045b7f5b5f461c1e71a84647c0b42b482e9cde0a5b339ce`
- `package.nls.json`: `7e34a436eb4d654d390d1a132ba785e1920e8d415d1b50c7a0ebbaee7a646427`
- `LICENSE`: `55c055ec43ba4afedf5dccf9909d90b418b7dce4bb513e835632fa25528ac378`
- `extension-icon.png`: `09210552526c57dc9932c77e9641508e59c0b70bb3935baf2a41006e16e4b822`
- `out/extension.js`: `d8c272f4d843758330a5f32bde157852e1d12d32dce0652a050e79f72afe97e4`
- `media/webview.js`: `d3334a8a4cb9f0ec83e5fe60de237fd862d626660c5ed57752079adc23651970`
- `media/webview.css`: `0557d75bf6a08dceeab208c7ddc2d7235ca733b9cd5f76990124ef6a1bda7e86`
- Lockfile: `cbcbf91a3efb80a2ccead9c5a04f4a8e741b6c928fd5d0d97a98322e366c5412`.

**Tester sign-off: foundation UI smoke PASS, commit `d4c78c0bfbfa61089112ba5fd56b59996c8fd9e9`, Windows x64, actual VS Code 1.148.0 and 1.90.0.** No new product UI regression was established in this scope. Observer/platform limits above remain recorded. Core feature verification count is unchanged; no release or publication is authorized by this report.
