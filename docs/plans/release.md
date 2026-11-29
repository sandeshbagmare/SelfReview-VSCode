# SelfReview 1.0.0 Release Implementation Plan

> Execute these tasks through the assigned release slot, with independent review and tester sign-off. Steps use checkboxes so incomplete gates stay visible.

**Goal:** Ship the verified rework as 1.0.0 through the existing Marketplace identity, Open VSX and a GitHub Release containing the tested VSIX.

**Architecture:** One reproducible build produces a VSIX and a SHA-256 manifest. The candidate is installed and tested before the manager records Go; the tag workflow publishes that same artifact to both registries and attaches it to GitHub. Documentation media is derived from real recorded product flows at the candidate revision.

**Tech stack:** npm with committed package-lock, pinned Node 24 build toolchain, vsce, ovsx, GitHub Actions, official VS Code extension runner and Playwright. Exact package/action revisions are pinned only after acquisition and vetting.

**Spec:** [PROJECT.md](../../PROJECT.md), [AGENTS.md](../../AGENTS.md), [TESTING.md](../../TESTING.md), and the owner's master build brief, sections 8, 11, 13-15. This document expands T-025 (documentation/media), T-026 (candidate package), and T-027 (publication) in [TASKS.md](../../TASKS.md).

## Global constraints

- Keep the existing marketplace identifier `SandeshBagmare.selfreview`; the observed source manifest uses publisher `sandeshbagmare` and name `selfreview`. Preserve the existing publisher account and identity rather than creating a new listing.
- Retain MIT and minimum VS Code `^1.90.0`. Test 1.90.0 and the resolved latest stable version on Windows, macOS and Linux. Build-time Node 24 does not change the extension-host runtime requirement.
- Ship Svelte, local-only browser sharing and no telemetry collection. No bundled model provider SDK, provider configuration or credential command may remain.
- All 70 features require verification or an explicit owner-approved post-1.0 move. No open blocker or major bug; minor/cosmetic accepted issues are documented in the changelog.
- Enforce 85% overall line coverage and 95% individually for diff, staging and export. Never skip tests or lower thresholds to obtain Go.
- Webview JavaScript plus CSS must be at most 500 KiB gzip, minified host JavaScript at most 2 MiB excluding source maps, and installed VSIX at most 10 MiB, as selected in the architecture plan.
- Real live UI recordings, owner-approved visual baselines, performance, accessibility, security and beginner evidence are release requirements. Planning drafts and browser-only runs cannot satisfy extension-host gates.
- No development-tool attribution in source, comments, commits, documentation or release notes. All product images come from the running extension, never mockups.
- Tokens stay only in environment, memory or repository secrets. Do not ask for release credentials until every credential-independent gate is complete.

## Current disposition

**No-go, 2026-11-29.** This directory is a preparation workspace, not a clone. There is no local manifest, lockfile, source build, tested package or release approval. Shell GitHub/raw/codeload access failed; public web reads establish reconnaissance only. Native browser/desktop automation reports a missing pipe; the independent Playwright route is being assessed by Slot 11. Required uncached packages include Svelte, coverage, official VS Code runners, axe, vsce and ovsx. See [tooling feasibility](../testing/tooling-feasibility.md) and [STATUS.md](../../STATUS.md).

Do not synthesize repository history from web snippets. Acquire the original checkout/history, preserve user changes and inspect its actual manifest/lockfile before implementing any task below. There have been no package, tag, registry or GitHub release writes.

## Review focus

| Failure mode | Required regression/evidence |
| --- | --- |
| Publishing the wrong identity, version, commit or VSIX | Release check rejects altered publisher/name, tag/version mismatch and changed package hash; both registry downloads match the approved artifact. |
| Building successfully only on the developer's newer Node or VS Code | Six OS/editor matrix cells run with pinned build tools; minimum-editor clean-profile install activates without unavailable runtime APIs. |
| Publishing stale documentation or screenshots containing private content | Media manifest links each output to reviewed neutral fixture recordings, capture revision/build hash and transformations; missing/stale media blocks release. |
| Retrying after partial publication creates conflicting assets or a second untested package | Rerun inspects existing tag/registry versions and asset checksums; only a missing identical artifact is published; mismatches halt for investigation. |
| Unintended files, tokens, executable remote content or removed provider surface survive packaging | Exact archive allowlist, dependency tree and packaged manifest/CSP/network checks pass; tests fail when a forbidden fixture file or command is injected. |

## Interfaces and files

| File or output | Owner and contract |
| --- | --- |
| `package.json`, `package-lock.json`, `.vscodeignore` | Architect owns foundation changes; release slot changes only approved metadata/version/package inclusion on its task branch. |
| `.github/workflows/ci.yml` | Slot 10 owns required checks and matrix; release slot consumes their immutable run evidence. |
| `.github/workflows/release.yml` | Slot 12 owns tag validation, candidate verification, registry publishing and GitHub assets. |
| `scripts/release-check.mjs` | Slot 12 owns fail-closed checks for identity/version/tag, manager Go at the exact commit, required evidence, assets, package hash and budgets. |
| `scripts/docs-images.mjs` | Slot 12 owns deterministic copying/framing/transcoding of Slot 11's approved real captures; it cannot manufacture product pixels. |
| `tests/unit/release-check.test.ts` | Slot 10 independently tests gate failures and package inclusion rules; feature owner fixes findings. |
| `docs/images/manifest.json` | Records capture source artifact, fixture, UI build hash, product-source revision, theme, viewport, crop/transcode parameters and output SHA-256. |
| `artifacts/release/1.0.0/` | Untracked or CI artifact output: `selfreview-1.0.0.vsix`, `SHA256SUMS`, evidence index and extracted release notes. Do not commit tokens, profiles or raw user logs. |

Shared npm scripts follow TESTING.md: `lint`, `format:check`, `typecheck`, `build`, `test:unit`, `test:coverage`, `test:integration`, `test:ui`, `test:performance`, `test:accessibility`, `test:security`, `check:bundle`, `docs:images`, `package`. Add `release:check` for the release-specific contract above. These commands are planned, not runnable in the preparation directory. On this Windows PowerShell host invoke `npm.cmd`; do not change execution policy.

## Board branch mapping

R-1 source/toolchain/contracts support T-001 and T-002, with the package inclusion/release contract carried into T-026; R-2 candidate CI evidence maps to T-026; R-3 docs/media maps to T-025; R-4 go/no-go maps to T-026; R-5 publishing maps to T-027. The manager-owned board branch remains canonical.

## Task R-1: Reproducible CI and packaging contract

**Consumes:** Architect's clean checkout, merged strict build and versioned store; Slot 10's test scripts, fixture matrix and evidence schema.

**Produces:** Candidate workflow contract and a VSIX containing only intended runtime and listing assets.

- [ ] Record original upstream commit, actual `publisher`, `name`, licence, engine, activation events, contributes and lockfile. Verify the existing publisher identity before any external write. Preserve the command `selfreview.open` and update the incorrect repository URL to `https://github.com/sandeshbagmare/SelfReview-VSCode`.
- [ ] Inspect dependencies and source together; remove the old provider SDKs and their commands/settings/service routes, then test that neither manifest nor bundle exposes them. Do not retain stale README sections or secrets-handling commands for removed providers.
- [ ] Acquire exact vetted build/test/package dependencies, update DEPENDENCIES.md and committed package-lock, and run `npm ci` in a fresh checkout using pinned Node 24. Record licences, advisory results, lock hash and dependency tree. Unavailable advisory data is pending, not a clean audit.
- [ ] Make `npm run package` perform the production build, bundle budgets and `vsce package`, writing `selfreview-1.0.0.vsix` without publishing. Verify pinned CLI help before implementing flags; all CLI binaries come from the lockfile, with no implicit `npx` download.
- [ ] Build a package inclusion policy covering the manifest, compiled host/webview assets, licence, changelog, README, icon and required documentation media. Exclude source-only plans, temporary reviews, tests/artifacts, profiles, secret/config files, unneeded dependencies and debug maps. Inspect archive paths and extracted contents, not just the filename.
- [ ] Slot 10 adds failing release-check tests: publisher/name mismatch, version other than 1.0.0, stale evidence commit, missing matrix cell, unapproved baseline, unresolved major bug, media mismatch, forbidden file/command and package hash mismatch. Release slot implements the minimal gate and the tester reruns those cases.
- [ ] Review manifest categories, keywords, gallery banner, support/repository links, PNG icon, licence and privacy statement. Ensure activation and all contributed commands/settings resolve, localisation tables are packaged and no debug console output is enabled.
- [ ] Preserve `CHANGELOG.md` history and add a Keep a Changelog `1.0.0` entry dated on publication. List migration behavior, changed workflows and accepted known issues; do not imply unverified providers/features are shipped.

## Task R-2: Six-cell CI and candidate evidence

**Consumes:** R-1 package contract and all feature branches merged through their independent review/test gates.

**Produces:** Green checks for one exact release candidate revision and an indexed evidence bundle.

- [ ] CI runs on every pull request and main, with OS `windows-latest`, `macos-latest`, `ubuntu-latest` crossed with VS Code `1.90.0` and `stable`. Resolve and record stable's actual version and commit at run start; pin the candidate rerun to that editor build so the evidence is reproducible.
- [ ] Each OS runs lockfile installation, lint, formatting, strict type/Svelte check, production build, unit coverage, official extension-host integration, real Electron UI and browser viewer tests. Linux supplies a virtual display. Do not treat successful browser tests as successful VS Code tests.
- [ ] Run performance, accessibility and security checks with documented hardware/readers and local mock remotes. Store all failures, retries, per-step screenshots, videos, traces, coverage and logs under the run's evidence index. Upload artifacts on success and failure; never make failed required tests optional.
- [ ] Default workflow permission is read-only. Test pull requests without publisher tokens, no authenticated external services and no secrets made available to untrusted code. Pin third-party actions by reviewed commit SHA; retain the human-readable version in dependency records.
- [ ] Candidate workflow packages once, records SHA-256 and installs that exact VSIX in clean profiles on all three operating systems. Official dev-host tests alone do not prove the packaged asset includes everything it needs.
- [ ] Slot 11 repeats onboarding, working review, comment/reply/resolve/export, bridge update, theme and local-browser smoke on the installed asset. Slot 10/11 sign-off links include exact candidate commit and VSIX hash. No editable or untracked local source substitutes for candidate bytes.
- [ ] Release slot prepares an evidence index linking all 70 feature sign-offs, six matrix cells, accepted minor/cosmetic findings, baseline approval, contrast/screen-reader/beginner records, budgets, audit, media manifest and package smoke. Manager reviews that index before Go.

## Task R-3: Product documentation, media and listing

**Consumes:** Slot 11's approved real captures and recordings from neutral demo fixtures, plus verified product behavior.

**Produces:** Current README, feature documentation, Marketplace media and release notes with no fabricated visuals.

- [ ] Rewrite README with a light/dark split-view hero, beginner quick start with numbered steps and images, feature-group tour and links to detailed docs. Use relative image paths for GitHub, meaningful alt text and public HTTPS image resolution for registry rendering. Validate rendered Marketplace README through pinned vsce image/base URL options when needed.
- [ ] Create `docs/getting-started.md`, `docs/diff-viewer.md`, `docs/comments.md`, `docs/git.md`, `docs/remotes.md`, `docs/export-and-bridge.md`, `docs/theming.md`, `docs/web-viewer.md`, `docs/keyboard-shortcuts.md` and `docs/troubleshooting.md`. Each feature page shows actual UI and its tested workflow; document no-remote/offline/corrupt-file recovery and safe migration without claiming data was deleted.
- [ ] `docs:images` consumes only approved captures from `tests/ui/artifacts`: split heroes light/dark; sidebar status/progress; comment thread/reply/resolved state and composer; commits/editor; overview/description/sync; export formats/prompts; bridge reply badge; all six themes/custom editor; full tab/browser and onboarding steps. Use names such as `comment-thread-dark.png` under `docs/images`, with listing copies under `media` only where required.
- [ ] Generate five demos from actual UI videos: add comment, resolve, stage hunk, export and switch theme. Every output is shorter than 10 seconds, cropped to fixed framing and compressed by a pinned tool. Record source/video timestamps and transforms; do not add labels over product UI that misrepresent behavior.
- [ ] Save capture provenance/output hashes in `docs/images/manifest.json`. A docs-only commit may follow a capture without recapturing unchanged product source: the release gate compares product-source and bundle hashes, verifies capture provenance is an ancestor of the candidate, and rejects changed UI assets or fixtures without new recordings.
- [ ] Prepare at least six consistently framed gallery images within current registry limits and three or four release-note images. Query current listing limits when assets are acquired; do not invent dimensions or file caps from memory. Review actual registry rendering before declaring listing verification.
- [ ] Run link/alt-text/media freshness checks. The human reviewer approves baseline and reference comparison changes; the release engineer checks no image includes private paths, account content or credentials. Keep original videos as evidence artifacts, not unnecessary VSIX payload.
- [ ] Include the privacy note: local review storage; no telemetry or background data collection; external requests occur only for user-triggered remote actions. Explain the local viewer's loopback, link-token and read-only behavior accurately. Release notes remain focused on the product.

## Task R-4: Candidate freeze and Go

**Consumes:** R-1 through R-3 green evidence and zero blocker/major findings.

**Produces:** Manager-recorded Go tied to a release commit and immutable package hash.

- [ ] Cut `release/1.0.0` from the reviewed main commit. Changes on this branch are final fixes only, each with regression evidence and independent review. Return fixes through the repository's squash-merge process; do not rewrite published branches.
- [ ] Set package version to `1.0.0` and matching lockfile metadata. Add dated changelog notes and verified image references. Rebuild/rerun any evidence affected by these final changes; never carry an old package hash over a new bundle.
- [ ] Run the entire release pipeline on the candidate, fresh lockfile install and package inspection included. Confirm the 500 KiB/2 MiB/10 MiB size limits, under-two-second large-review open and 60 fps scroll evidence, accessibility and resilience results.
- [ ] Install the exact package into a new profile with no other extensions, complete onboarding and core review flows, and record hash/version from the installed extension. Upgrade a fixture with legacy review data without deleting original storage.
- [ ] Run `release:check`. Manager records Go in STATUS.md with exact commit, package SHA-256, evidence index and any owner-approved feature deferrals. A later product/package change invalidates Go and requires an updated decision and covering checks.
- [ ] Only now request Marketplace, Open VSX and GitHub publishing access if the expected account/secrets are unavailable. Verify GitHub account `sandeshbagmare` and existing publisher ownership without printing credentials. Owner handles any account/publisher agreement not already completed; no secret is written into a file, URL, argument, transcript or screenshot.

## Task R-5: Single tag workflow publishes identical bytes

**Consumes:** Go at the exact candidate commit, approved package/hash and release access.

**Produces:** Existing Marketplace listing version 1.0.0, Open VSX counterpart, tag `v1.0.0` and GitHub Release with matching artifact/notes/media.

- [ ] Push the approved release commit, verify its remote identity, then create and push `v1.0.0` referencing that exact commit. Do not repoint an existing tag. A tag-triggered workflow must refuse any mismatch among tag, manifest version, approval commit and package checksum.
- [ ] The tag workflow reuses the approved retained candidate VSIX or packages deterministically and requires byte-identical checksum before publishing. Missing candidate retention or mismatch is No-go. Repeat required checks on the tag revision and compare evidence to the candidate.
- [ ] Serialize publishing with a release concurrency key; do not run a separate manual `vsce publish` path in parallel. A protected release job reads secrets only after the gate succeeds. Use child environment variables `VSCE_PAT`, `OVSX_PAT` and an appropriately scoped GitHub token; verify the pinned CLI's environment contract without logging values.
- [ ] Publish the prebuilt VSIX using the pinned CLI's package-path option for vsce and prebuilt-file option for ovsx. Confirm current CLI syntax from local help before execution. Do not let either CLI bump version or rebuild different bytes; never place tokens on the command line.
- [ ] Verify each registry reports the existing namespace/name and version 1.0.0. Download their package through documented channels, compare SHA-256 to the approved VSIX and inspect manifest identity. Authentication/namespace/agreement errors stop that channel and remain visible; a successful other channel does not justify marking the whole release complete.
- [ ] Create GitHub Release only for the existing verified tag, with `selfreview-1.0.0.vsix`, `SHA256SUMS`, release notes extracted from CHANGELOG and three or four approved screenshots. Use a structured API body or a temporary notes file with the CLI body-file option; preserve real newlines. Upload notes/media through the authorized release operation without adding development attribution.
- [ ] On rerun, inspect existing tag, registry versions and release assets. If identity/hash matches, verify and continue missing steps. If different bytes already exist under 1.0.0, stop and investigate; do not delete/recreate versions, force tags, overwrite assets or pretend publication is atomic across services.
- [ ] Install 1.0.0 from Marketplace in an isolated clean profile/machine, confirm publisher/version, then repeat onboarding and a severity-comment/export workflow. Verify the Open VSX install separately for supported editors. A local VSIX install cannot substitute for registry installation verification.
- [ ] Update accurate README badges and STATUS.md with verified listing/release URLs, remote commit/tag, package hash and install evidence. Do not send an announcement to third parties without explicit destination/content authorization. Record partial publication honestly if any channel remains pending.

## Post-release

- [ ] Maintain a dated issue/review triage log daily for 14 days; record real observations and dates. Set up a repository-owned scheduled read-only triage report if desired; do not imply a task will remain running after the session.
- [ ] Every patch uses semantic versioning, a focused regression test, the full applicable checks and a fresh tested package. Preserve immutable historical artifacts and tags.
- [ ] Keep the 1.1 roadmap in FEATURES.md; only the owner may move a promised 1.0 feature there. Minor/cosmetic known issues remain linked until verified fixes close them.

## Official references checked for this plan

- [VS Code publishing](https://code.visualstudio.com/api/working-with-extensions/publishing-extension): vsce packaging/publishing and image restrictions. Recheck registry limits and pinned CLI options during acquisition.
- [VS Code extension tests](https://code.visualstudio.com/api/working-with-extensions/testing-extension): extension-host tests and the official test CLI/Electron runners.
- [Open VSX publishing](https://github.com/eclipse-openvsx/openvsx/wiki/Publishing-Extensions): publisher namespace/account/agreement prerequisites. Owner consent is required for any outstanding agreement.
- [GitHub release creation](https://cli.github.com/manual/gh_release_create): verify the existing tag and attach the intended release assets through the pinned client.

No commands in this plan have packaged, tested or published SelfReview. The only completed work in this document is release preparation.
