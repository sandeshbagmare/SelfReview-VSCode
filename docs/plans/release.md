# SelfReview 1.0.0 Release Implementation Plan

> Execute these tasks through the assigned release slot, with independent review and tester sign-off. Steps use checkboxes so incomplete gates stay visible.

**Goal:** Ship the verified rework as 1.0.0 through the existing Marketplace identity, Open VSX and a GitHub Release containing the tested VSIX.

**Scope amendment (2026-12-02):** The owner-approved focused 1.0.0 scope is the current Git-change review flow plus functional single-line inline comments (create, show, persist and reload). All 70 remain roadmap items, not a completion quota. Unbuilt capabilities are explicitly post-1.0; only correctness, hardening, usability, documentation, packaging and release work may expand the current branch. Follow [the owner decision](../reports/T-026-owner-scope-decision-20261202.md).

**Architecture:** One reproducible build produces a VSIX and a SHA-256 manifest. The candidate is installed and tested before the manager records Go; the tag workflow publishes that same artifact to both registries and attaches it to GitHub. Documentation media is derived from real recorded product flows at the candidate revision.

**Tech stack:** npm with committed package-lock, pinned Node 24 build toolchain, vsce, ovsx, GitHub Actions, official VS Code extension runner and Playwright. Exact package/action revisions are pinned only after acquisition and vetting.

**Spec:** [PROJECT.md](../../PROJECT.md), [AGENTS.md](../../AGENTS.md), [TESTING.md](../../TESTING.md), and the owner's master build brief, sections 8, 11, 13-15. This document expands T-025 (documentation/media), T-026 (candidate package), and T-027 (publication) in [TASKS.md](../../TASKS.md).

## Global constraints

- Keep the existing marketplace identifier `SandeshBagmare.selfreview`; the observed source manifest uses publisher `sandeshbagmare` and name `selfreview`. Preserve the existing publisher account and identity rather than creating a new listing.
- Retain MIT and minimum VS Code `^1.90.0`. Test 1.90.0 and the resolved latest stable version on Windows, macOS and Linux. Build-time Node 24 does not change the extension-host runtime requirement.
- Ship Svelte and no telemetry collection. A browser viewer is not required for 1.0.0; if later included, keep it loopback-only. No bundled model provider SDK, provider configuration or credential command may remain.
- Every behavior in the owner-approved 1.0.0 scope requires independent verification; no 70-feature completion quota applies. Unbuilt roadmap items are owner-approved post-1.0 and must not be represented as shipped. No open blocker or major bug; minor/cosmetic accepted issues are documented in the changelog.
- Enforce 85% overall line coverage and 95% individually for diff, staging and export. Never skip tests or lower thresholds to obtain Go.
- Webview JavaScript plus CSS must be at most 500 KiB gzip, minified host JavaScript at most 2 MiB excluding source maps, and installed VSIX at most 10 MiB, as selected in the architecture plan.
- Real live VS Code UI recordings for the included flows, performance, accessibility, security and beginner evidence are release requirements. A separate owner visual-baseline approval is not required by the owner decision. Planning drafts and browser-only runs cannot satisfy extension-host gates.
- No development-tool attribution in source, comments, commits, documentation or release notes. All product images come from the running extension, never mockups.
- Tokens stay only in environment, memory or repository secrets. Do not ask for release credentials until every credential-independent gate is complete.

## Current disposition

**No-go, 2026-12-02.** This is a source checkout with manifest, lockfile, implementation and existing test harness. T-002 is Verified for harness scope only; see [its status and exact six-cell CI link](../reports/T-002-harness-status-20261202.md). T-005 is Verified for backend task scope only; see [its status record](../reports/T-005-backend-status-20261202.md). Its [run 46698338120](https://github.com/sandeshbagmare/SelfReview-VSCode/actions/runs/46698338120) passed six cells, but feature/UI sign-off and integration are pending. T-003's [run 46707323541](https://github.com/sandeshbagmare/SelfReview-VSCode/actions/runs/46707323541) has five completed green cells, with the stable Linux UI cell incomplete. T-006 is unaccepted and its full suite has retained failures. Detailed T-003/T-006 logs are in a separate local execution archive, not this checkout. There is no final package, final PR, tag or publication.

The original history and source checkout are already available. Preserve them and inspect the exact candidate before release work; never reconstruct Git history or assume a package is verified merely because the package scripts exist. There have been no 1.0.0 package, tag, registry or GitHub release writes.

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

Script availability is recorded against the current manifest in [TESTING.md](../../TESTING.md). Existing build, unit, coverage, integration, UI, bundle and package scripts are present; performance, accessibility, security, documentation-image and release-check commands are not all exposed as npm scripts and still require reproducible evidence. Script presence is never a passing result. On Windows invoke `npm.cmd`; do not change execution policy.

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
- [ ] Slot 10 adds failing release-check tests: publisher/name mismatch, version other than 1.0.0, stale evidence commit, missing matrix cell, missing owner scope record, unresolved major bug, inaccurate/stale media, forbidden file/command and package hash mismatch. Release slot implements the minimal gate and the tester reruns those cases.
- [ ] Review manifest categories, keywords, gallery banner, support/repository links, PNG icon, licence and privacy statement. Ensure activation and all contributed commands/settings resolve, localisation tables are packaged and no debug console output is enabled.
- [ ] Preserve `CHANGELOG.md` history and add a Keep a Changelog `1.0.0` entry dated on publication. List migration behavior, changed workflows and accepted known issues; do not imply unverified providers/features are shipped.

## Task R-2: Six-cell CI and candidate evidence

**Consumes:** R-1 package contract and the focused 1.0.0 behaviors merged through their independent review/test gates.

**Produces:** Green checks for one exact release candidate revision and an indexed evidence bundle.

- [ ] CI runs on every pull request and main, with OS `windows-latest`, `macos-latest`, `ubuntu-latest` crossed with VS Code `1.90.0` and `stable`. Resolve and record stable's actual version and commit at run start; pin the candidate rerun to that editor build so the evidence is reproducible.
- [ ] Each OS runs lockfile installation, lint, formatting, strict type/Svelte check, production build, unit coverage, official extension-host integration and real Electron UI tests. Run browser viewer tests only if that feature is included. Linux supplies a virtual display. Do not treat successful browser tests as successful VS Code tests.
- [ ] Run performance, accessibility and security checks for the current scope with documented hardware/readers. Use local mock services only for external integrations actually included in the candidate. Store all failures, retries, per-step screenshots, videos, traces, coverage and logs under the run's evidence index. Upload artifacts on success and failure; never make failed required tests optional.
- [ ] Default workflow permission is read-only. Test pull requests without publisher tokens, no authenticated external services and no secrets made available to untrusted code. Pin third-party actions by reviewed commit SHA; retain the human-readable version in dependency records.
- [ ] Candidate workflow packages once, records SHA-256 and installs that exact VSIX in clean profiles on all three operating systems. Official dev-host tests alone do not prove the packaged asset includes everything it needs.
- [ ] Slot 11 repeats current changed-file review and inline-comment create/show/persist/reload on the installed asset. Test additional behavior only when it is actually included in the candidate. Slot 10/11 sign-off links include exact candidate commit and VSIX hash. No editable or untracked local source substitutes for candidate bytes.
- [ ] Release slot prepares an evidence index linking every included-scope sign-off, all six matrix cells, the explicit post-1.0 scope list, accepted minor/cosmetic findings, real UI artifacts, contrast/screen-reader/beginner records, applicable performance budgets, audit, media manifest and package smoke. Manager reviews that index before Go; there is no all-70 sign-off requirement.

## Task R-3: Product documentation, media and listing

**Consumes:** Slot 11's real captures and recordings from neutral demo fixtures, plus verified behavior in the 1.0.0 scope.

**Produces:** Current README, feature documentation, Marketplace media and release notes with no fabricated visuals.

- [ ] Rewrite README around the verified current diff/comment workflow, with a beginner quick start and accurate known-scope note. Use only real current-product images, relative paths for GitHub, meaningful alt text and public HTTPS image resolution for registry rendering. Do not advertise post-1.0 capabilities. Validate rendered Marketplace README through pinned vsce image/base URL options when needed.
- [ ] Create `docs/getting-started.md`, `docs/diff-viewer.md`, `docs/comments.md`, `docs/git.md` and `docs/troubleshooting.md` for the included scope. Each page shows actual UI and its tested workflow; document no-repository/corrupt-file recovery and safe migration without claiming data was deleted. Do not present post-1.0 capabilities as available.
- [ ] `docs:images` consumes only real captures from `tests/ui/artifacts` for the shipped diff and basic inline-comment flow. Do not create images/demos for deferred features. Keep the source run, neutral fixture, build hash and output digest in the media manifest.
- [ ] Create only short demos needed to accurately explain the shipped current flows, if listing assets require them. Derive each from actual UI video; record source/video timestamps and transforms; do not add labels over product UI that misrepresent behavior.
- [ ] Save capture provenance/output hashes in `docs/images/manifest.json`. A docs-only commit may follow a capture without recapturing unchanged product source: the release gate compares product-source and bundle hashes, verifies capture provenance is an ancestor of the candidate, and rejects changed UI assets or fixtures without new recordings.
- [ ] Prepare truthful gallery/release-note images for the shipped scope within current registry limits. Query current listing limits when assets are acquired; do not invent dimensions or file caps from memory. Review actual registry rendering before declaring listing verification.
- [ ] Run link/alt-text/media freshness checks. The release engineer checks that media matches the current candidate and contains no private paths, account content or credentials. Owner visual-baseline approval is not a gate. Keep original videos as evidence artifacts, not unnecessary VSIX payload.
- [ ] Include the privacy note: local review storage; no telemetry or background data collection; describe only external operations that the candidate actually supports. Do not document a browser viewer as available unless it ships. Release notes remain focused on the product.

## Task R-4: Candidate freeze and Go

**Consumes:** R-1 through R-3 green evidence and zero blocker/major findings.

**Produces:** Manager-recorded Go tied to a release commit and immutable package hash.

- [ ] Cut `release/1.0.0` from the reviewed main commit. Changes on this branch are final fixes only, each with regression evidence and independent review. Return fixes through the repository's squash-merge process; do not rewrite published branches.
- [ ] Set package version to `1.0.0` and matching lockfile metadata. Add dated changelog notes and verified image references. Rebuild/rerun any evidence affected by these final changes; never carry an old package hash over a new bundle.
- [ ] Run the entire release pipeline on the candidate, fresh lockfile install and package inspection included. Confirm the 500 KiB/2 MiB/10 MiB size limits and performance for the supported 1.0 flow. Require the under-two-second/60-fps large-review budget only if the release claims those large workloads; do not add virtualization to meet it. Complete applicable accessibility and resilience checks.
- [ ] Install the exact package into a new profile with no other extensions, complete the included review/comment flows, and record hash/version from the installed extension. Upgrade a fixture with legacy review data without deleting original storage.
- [ ] Run `release:check`. Manager records Go in STATUS.md with exact commit, package SHA-256, evidence index, verified current-scope behaviors and explicit post-1.0 backlog. A later product/package change invalidates Go and requires an updated decision and covering checks.
- [ ] Only now request Marketplace, Open VSX and GitHub publishing access if the expected account/secrets are unavailable. Verify GitHub account `sandeshbagmare` and existing publisher ownership without printing credentials. Owner handles any account/publisher agreement not already completed; no secret is written into a file, URL, argument, transcript or screenshot.

## Task R-5: Single tag workflow publishes identical bytes

**Consumes:** Go at the exact candidate commit, approved package/hash and release access.

**Produces:** Existing Marketplace listing version 1.0.0, Open VSX counterpart, tag `v1.0.0` and GitHub Release with matching artifact/notes/media.

- [ ] Push the approved release commit, verify its remote identity, then create and push `v1.0.0` referencing that exact commit. Do not repoint an existing tag. A tag-triggered workflow must refuse any mismatch among tag, manifest version, approval commit and package checksum.
- [ ] The tag workflow reuses the approved retained candidate VSIX or packages deterministically and requires byte-identical checksum before publishing. Missing candidate retention or mismatch is No-go. Repeat required checks on the tag revision and compare evidence to the candidate.
- [ ] Serialize publishing with a release concurrency key; do not run a separate manual `vsce publish` path in parallel. A protected release job reads secrets only after the gate succeeds. Use child environment variables `VSCE_PAT`, `OVSX_PAT` and an appropriately scoped GitHub token; verify the pinned CLI's environment contract without logging values.
- [ ] Publish the prebuilt VSIX using the pinned CLI's package-path option for vsce and prebuilt-file option for ovsx. Confirm current CLI syntax from local help before execution. Do not let either CLI bump version or rebuild different bytes; never place tokens on the command line.
- [ ] Verify each registry reports the existing namespace/name and version 1.0.0. Download their package through documented channels, compare SHA-256 to the approved VSIX and inspect manifest identity. Authentication/namespace/agreement errors stop that channel and remain visible; a successful other channel does not justify marking the whole release complete.
- [ ] Create GitHub Release only for the existing verified tag, with `selfreview-1.0.0.vsix`, `SHA256SUMS`, release notes extracted from CHANGELOG and three or four verified real screenshots of the scoped product. Use a structured API body or a temporary notes file with the CLI body-file option; preserve real newlines. Upload notes/media through the authorized release operation without adding development attribution.
- [ ] On rerun, inspect existing tag, registry versions and release assets. If identity/hash matches, verify and continue missing steps. If different bytes already exist under 1.0.0, stop and investigate; do not delete/recreate versions, force tags, overwrite assets or pretend publication is atomic across services.
- [ ] Install 1.0.0 from Marketplace in an isolated clean profile/machine, confirm publisher/version, then repeat changed-file review and inline-comment create/show/persist/reload. Verify the Open VSX install separately for supported editors. A local VSIX install cannot substitute for registry installation verification.
- [ ] Update accurate README badges and STATUS.md with verified listing/release URLs, remote commit/tag, package hash and install evidence. Do not send an announcement to third parties without explicit destination/content authorization. Record partial publication honestly if any channel remains pending.

## Post-release

- [ ] Maintain a dated issue/review triage log daily for 14 days; record real observations and dates. Set up a repository-owned scheduled read-only triage report if desired; do not imply a task will remain running after the session.
- [ ] Every patch uses semantic versioning, a focused regression test, the full applicable checks and a fresh tested package. Preserve immutable historical artifacts and tags.
- [ ] Keep the post-1.0 roadmap in FEATURES.md. Only the owner may change the 1.0 scope. Minor/cosmetic known issues remain linked until verified fixes close them.

## Official references checked for this plan

- [VS Code publishing](https://code.visualstudio.com/api/working-with-extensions/publishing-extension): vsce packaging/publishing and image restrictions. Recheck registry limits and pinned CLI options during acquisition.
- [VS Code extension tests](https://code.visualstudio.com/api/working-with-extensions/testing-extension): extension-host tests and the official test CLI/Electron runners.
- [Open VSX publishing](https://github.com/eclipse-openvsx/openvsx/wiki/Publishing-Extensions): publisher namespace/account/agreement prerequisites. Owner consent is required for any outstanding agreement.
- [GitHub release creation](https://cli.github.com/manual/gh_release_create): verify the existing tag and attach the intended release assets through the pinned client.

No commands in this plan have packaged, tested or published SelfReview. The only completed work in this document is release preparation.
