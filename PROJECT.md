# SelfReview 1.0.0

Status: Focused-core implementation, 2026-12-02. Foundation and shared contracts are integrated. The T-005 comment-storage backend task is independently Verified; its integration into the 1.0 review/comment flow remains pending T-006. Git scopes, diff rendering and current UI composition have candidate evidence but remain subject to applicable review, test and integration gates. No product feature or release is verified. The owner-approved 1.0.0 scope is recorded in [T-026 owner scope decision](docs/reports/T-026-owner-scope-decision-20261202.md); see STATUS.md and the execution ledger for current evidence and blockers.

## Product

SelfReview 1.0.0 is a focused local code-review workflow in VS Code: inspect current Git changes in split or unified diff, browse changed files, select a changed line, and add/read an inline comment that persists locally across reloads. This release does not promise every planned review, staging, remote, export, bridge, or viewer capability. It does not bundle model providers, model credentials or remote inference.

The visual target for the included diff/comment flows is GitHub's Files changed diff, with Bitbucket's sidebar treatment. Real screenshots and recorded interactions from the running candidate are required evidence; design mockups are not evidence. Per the owner's 2026-12-02 decision, separate owner visual-baseline approval is not a release gate.

## Scope and decisions

| Decision | Selection | Basis |
| --- | --- | --- |
| Release | 1.0.0, tag v1.0.0 | Owner requirement |
| Extension identifier | SandeshBagmare.selfreview | Owner requirement; source manifest uses lower-case publisher spelling, which must be checked against existing listing before packaging |
| Licence | Preserve existing MIT licence | Owner default; public repository identifies MIT |
| Webview | Svelte and strict TypeScript | Owner default |
| Git | Injected GitService, simple-git adapter unless a verified source audit identifies a concrete reason to replace it | Existing public source uses simple-git; preserve a small dependency surface |
| Remotes | No new remote-provider capability is required for the focused 1.0.0 slice | Owner decision, 2026-12-02; advanced items are post-1.0 |
| Browser viewer | Not required for 1.0.0; if added later it remains loopback-only and read-only sharing is separately protected | Owner decision, 2026-12-02; security requirements remain |
| Telemetry | No collection or telemetry transport | Owner default |
| Build tooling | npm with a committed package-lock; Node 24 LTS for development and CI | Architect selection, exact versions to be pinned from verified registries |
| Runtime floor | Retain VS Code 1.90.0 provisionally | Public source manifest; minimum and latest stable must both pass before release |
| Storage | Validated schema version 2 at .selfreview/review.json; non-destructive migration from legacy comments.json | Architect selection |
| 1.0.0 feature scope | Current review core plus working single-line inline comments; no 70-feature completion quota | Owner decision, 2026-12-02; see scope decision record |

No marketplace, Open VSX or GitHub publishing credentials are requested during planning. Release credentials must remain outside files, logs, screenshots and commit history.

## Architecture

The extension host owns trusted operations: repository discovery, Git, persistence, remote authentication, HTTP requests, exports, bridge ingestion and command dispatch. A single ReviewStore serializes accepted state changes. Svelte renders validated snapshots and sends typed requests; it does not execute Git or access credentials. The browser and static export use the same compiled UI through different transports.

Core contracts, storage semantics and module ownership are defined in [architecture.md](docs/plans/architecture.md). Specialist plans refine those contracts without changing them silently. Interface changes are reviewed and merged before dependent implementations.

Repository boundaries are worktree-specific, including the index and review state. A multi-root workspace selects a repository explicitly and never falls back silently to the first workspace folder. No credential or absolute local path is persisted into a portable review document.

## Delivery sequence

1. Phase 0: verify the source/toolchain and contracts; build strict validation and deterministic test harnesses.
2. Phase 1: finish the current review core and basic single-line inline-comment flow: create, display, persist and reload.
3. Phase 2: freeze the feature scope; fix correctness, performance, security, accessibility and usability defects without adding product capabilities.
4. Phase 3: run the full applicable tests and six-cell platform/editor matrix, capture real-product evidence, package once, install in a clean profile, and publish/verify the identical artifact.
5. Post-1.0: implement the remaining FEATURES.md roadmap only after a separate owner decision.

All 70 requests remain tracked in FEATURES.md, but completing all 70 is not a 1.0.0 gate. Only the owner-approved focused scope requires release sign-off; the remaining backlog is explicitly post-1.0. The manager owns FEATURES.md, TASKS.md and STATUS.md. Slots own disjoint implementation paths. A separate tester signs off only with evidence; a merged implementation without live evidence is not Verified.

## Definition of release readiness

- At least 85% overall line coverage and 95% for diff, staging and export modules, without reducing thresholds or skipping failing tests.
- Official extension-host integration tests and real VS Code UI recordings for the included review/comment flows, using deterministic throwaway repositories. Run browser checks only if a browser viewer ships.
- Stable/minimum VS Code across Windows, macOS and Linux; no open blocker or major bugs.
- Measure performance for the supported current review flow. Preserve the existing 5,000-line/300-file and scroll budgets before claiming those larger workloads; they do not authorize adding virtualization or other new features to 1.0.0.
- Security, keyboard, contrast, screen-reader and reduced-motion checks for shipped flows. Real visual evidence is required, but owner approval of screenshot equivalence/baselines is not a separate gate.
- Audited dependencies, restrictive CSP, hostile-content tests and path checks; loopback-server isolation applies only if a browser viewer ships.
- Real, regenerated screenshots of the included product flows in documentation/listing assets; do not show deferred features as shipped.
- STATUS.md records Go only after the applicable checklist and exact-package gates pass. Current decision remains No-go.

## Source provenance and known unknowns

Read-only public-source inspection on 2026-11-29 found package version 0.1.3, a React webview, esbuild, simple-git and a version-1 comments file. The recovered original source is now pinned at upstream main commit `2c0e2e369dfc0bc9d78abd0359483c34f8631165`, with its eight-commit history preserved. Original lockfile installation and production compile passed, but its strict typecheck failed with 29 diagnostics and the dependency audit reported 16 vulnerabilities. The strict foundation and reviewed boundary fixes are integrated after exact-commit two-version UI smoke. T-002 is **Verified for test-harness scope only**; see [the current status record and exact six-cell run](docs/reports/T-002-harness-status-20261202.md). This is not product-feature or release acceptance.

Inspected sources:

- [Repository](https://github.com/sandeshbagmare/SelfReview-VSCode)
- [Manifest](https://raw.githubusercontent.com/sandeshbagmare/SelfReview-VSCode/main/package.json)
- [Extension entry](https://raw.githubusercontent.com/sandeshbagmare/SelfReview-VSCode/main/src/extension.ts)
- [Existing panel](https://raw.githubusercontent.com/sandeshbagmare/SelfReview-VSCode/main/src/panel/ReviewPanel.ts)
- [Existing Git service](https://raw.githubusercontent.com/sandeshbagmare/SelfReview-VSCode/main/src/services/GitService.ts)
- [Existing comment store](https://raw.githubusercontent.com/sandeshbagmare/SelfReview-VSCode/main/src/services/CommentStore.ts)
- [Existing shared types](https://raw.githubusercontent.com/sandeshbagmare/SelfReview-VSCode/main/src/shared/types.ts)

The public source has provider SDKs and credential commands that must be removed, an incorrect repository URL in the manifest, a naive diff parser, a storage load race and silent corruption handling. These observations guide the source audit; they are not a substitute for reproducing findings against the pinned checkout.

Unresolved implementation gates: verify the existing publisher identity before release writes; pass minimum/latest VS Code compatibility for the focused scope; prove safe inline-comment anchor/persistence behavior; finish current real UI, performance, accessibility and six-cell cross-platform evidence; and bind the clean-profile package to its source commit. Advanced syntax-token fidelity and unsupported Git scopes remain post-1.0 unless they are needed by the included workflow. Installed VS Code1.148.0 launch and actual Svelte webview rendering are feasibility evidence, not current feature or compatibility sign-offs.
