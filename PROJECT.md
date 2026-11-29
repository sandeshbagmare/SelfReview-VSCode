# SelfReview 1.0.0

Status: Phase 0 recovery in progress, 2026-11-29. This planning workspace is separate from the recovered original source and foundation task worktree. Independent source audit and real VS Code launch feasibility now exist; no product feature or release is verified. See STATUS.md and docs/reports/resume-20261129.md.

## Product

SelfReview brings a pull request review into VS Code before changes are pushed. Authors inspect their changes, discuss severity-tagged findings, stage code and hand structured review context to external tools. It provides the review surface, portable exports and a file-and-command bridge. It does not bundle model providers, model credentials or remote inference.

The visual target is GitHub's Files changed diff, with Bitbucket's sidebar and severity treatment. The reference layout and interactions in the owner's master brief are requirements. Real screenshots, recorded interactions and owner-approved visual baselines are release evidence; design mockups are not evidence.

## Scope and decisions

| Decision | Selection | Basis |
| --- | --- | --- |
| Release | 1.0.0, tag v1.0.0 | Owner requirement |
| Extension identifier | SandeshBagmare.selfreview | Owner requirement; source manifest uses lower-case publisher spelling, which must be checked against existing listing before packaging |
| Licence | Preserve existing MIT licence | Owner default; public repository identifies MIT |
| Webview | Svelte and strict TypeScript | Owner default |
| Git | Injected GitService, simple-git adapter unless a verified source audit identifies a concrete reason to replace it | Existing public source uses simple-git; preserve a small dependency surface |
| Remotes | GitHub and Bitbucket in full; GitLab adapter planned with its completion tracked explicitly | Owner default; no feature is deferred without owner approval |
| Browser viewer | Local loopback only; authenticated owner view and separate read-only share capability | Owner default and security requirements |
| Telemetry | No collection or telemetry transport | Owner default |
| Build tooling | npm with a committed package-lock; Node 24 LTS for development and CI | Architect selection, exact versions to be pinned from verified registries |
| Runtime floor | Retain VS Code 1.90.0 provisionally | Public source manifest; minimum and latest stable must both pass before release |
| Storage | Validated schema version 2 at .selfreview/review.json; non-destructive migration from legacy comments.json | Architect selection |

No marketplace, Open VSX or GitHub publishing credentials are requested during planning. Release credentials must remain outside files, logs, screenshots and commit history.

## Architecture

The extension host owns trusted operations: repository discovery, Git, persistence, remote authentication, HTTP requests, exports, bridge ingestion and command dispatch. A single ReviewStore serializes accepted state changes. Svelte renders validated snapshots and sends typed requests; it does not execute Git or access credentials. The browser and static export use the same compiled UI through different transports.

Core contracts, storage semantics and module ownership are defined in [architecture.md](docs/plans/architecture.md). Specialist plans refine those contracts without changing them silently. Interface changes are reviewed and merged before dependent implementations.

Repository boundaries are worktree-specific, including the index and review state. A multi-root workspace selects a repository explicitly and never falls back silently to the first workspace folder. No credential or absolute local path is persisted into a portable review document.

## Delivery sequence

1. Phase 0: obtain and verify the source checkout; inventory existing data and interfaces; build strict scaffolding, validation, migrations and deterministic test harnesses.
2. Phase 1: deliver an actual working slice for split/unified diff, file tree, line comments, severity, replies, edit/delete/undo, resolve/reopen and scope detection/selection.
3. Phase 2: complete context expansion, highlighting, navigation, images, virtualization, advanced comments, staging and commit operations.
4. Phase 3: add remote descriptions, all exports, editable prompt templates, bridge ingestion and validated command automation.
5. Phase 4: complete theming, browser/static views, animations, onboarding, settings, localization and accessibility.
6. Phase 5: run the full fix-and-retest loop, including real VS Code, browser, performance, security, accessibility and three operating systems.
7. Phase 6: package the final VSIX, install it into a clean profile, obtain required approvals and credentials, publish, then verify installed distributions.

All seventy requested features remain in FEATURES.md. The manager owns FEATURES.md, TASKS.md and STATUS.md. Slots own disjoint implementation paths and one branch per task. A separate tester signs off only with evidence; a merged implementation without live evidence is not Verified.

## Definition of release readiness

- At least 85% overall line coverage and 95% for diff, staging and export modules, without reducing thresholds or skipping failing tests.
- Official extension-host integration tests and real VS Code and browser UI recordings, using deterministic throwaway repositories.
- Stable/minimum VS Code across Windows, macOS and Linux; no open blocker or major bugs.
- A 5,000-line file and 300-file review open within two seconds; scrolling budget measured on documented reference hardware.
- Theme, contrast, keyboard, screen-reader and reduced-motion checks; owner approval of screenshot equivalence and all visual baselines.
- Audited dependencies, restrictive CSP, hostile-content tests, path checks and loopback-server isolation.
- Real, regenerated screenshots and short recordings in documentation and marketplace assets.
- STATUS.md records Go only after the full checklist is satisfied. Current decision is No-go.

## Source provenance and known unknowns

Read-only public-source inspection on 2026-11-29 found package version 0.1.3, a React webview, esbuild, simple-git and a version-1 comments file. The recovered original source is now pinned at upstream main commit `2c0e2e369dfc0bc9d78abd0359483c34f8631165`, with its eight-commit history preserved. Original lockfile installation and production compile passed, but its strict typecheck failed with 29 diagnostics and the dependency audit reported 16 vulnerabilities. Interrupted foundation changes are preserved in the canonical task worktree and undergoing implementation/review.

Inspected sources:

- [Repository](https://github.com/sandeshbagmare/SelfReview-VSCode)
- [Manifest](https://raw.githubusercontent.com/sandeshbagmare/SelfReview-VSCode/main/package.json)
- [Extension entry](https://raw.githubusercontent.com/sandeshbagmare/SelfReview-VSCode/main/src/extension.ts)
- [Existing panel](https://raw.githubusercontent.com/sandeshbagmare/SelfReview-VSCode/main/src/panel/ReviewPanel.ts)
- [Existing Git service](https://raw.githubusercontent.com/sandeshbagmare/SelfReview-VSCode/main/src/services/GitService.ts)
- [Existing comment store](https://raw.githubusercontent.com/sandeshbagmare/SelfReview-VSCode/main/src/services/CommentStore.ts)
- [Existing shared types](https://raw.githubusercontent.com/sandeshbagmare/SelfReview-VSCode/main/src/shared/types.ts)

The public source has provider SDKs and credential commands that must be removed, an incorrect repository URL in the manifest, a naive diff parser, a storage load race and silent corruption handling. These observations guide the source audit; they are not a substitute for reproducing findings against the pinned checkout.

Unresolved implementation gates: audited exact dependency/Node24 readiness, current marketplace publisher spelling, minimum/latest VS Code runtime compatibility, syntax-token fidelity, cross-process file races, split-index behavior, actual UI reference comparison and cross-platform test machines. Installed VS Code1.148.0 launch and actual Svelte webview rendering are proven feasible with sandbox unchanged; these are not feature or compatibility sign-offs.
