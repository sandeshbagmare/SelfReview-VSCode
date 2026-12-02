# Owner decision: SelfReview 1.0.0 scope

Date: 2026-12-02
Decision: release the current focused product as 1.0.0 after it is fully tested and hardened. The release is **not** gated on completing all 70 roadmap features.

## 1.0.0 product scope

Keep the current working review flow: detect the current Git workspace, inspect changes in split or unified diff, browse changed files, and select a changed line. Finish the missing basic inline-comment loop: author a comment on a selected changed line, see it attached to that line, and retain it across panel reload/extension restart using the existing local store.

Do not add new product capabilities to 1.0.0 beyond completing that inline-comment flow. Work after this decision is limited to implementation needed for this scope, correctness fixes, security/privacy, accessibility/usability, performance, documentation, packaging, and release engineering. Existing code outside this release slice is not to be expanded; the owner explicitly approves the remaining feature backlog as post-1.0 work. Keep the 70-item list as a roadmap, not a release-count target. Do not mark unbuilt or deferred features Verified or advertise them as shipped.

Before release, compare the candidate with the existing 0.1.3 listing. Any previously advertised capability absent from the 1.0.0 candidate must be explicitly identified as outside this release scope, and README/listing/release notes must not imply it is included. Preserve existing user data and extension identity.

## Release gates retained

- Independent tester evidence for every behavior in the 1.0.0 scope and for the exact release candidate; no blocker or major issue, and no unresolved data-loss or security defect.
- Full test suite, strict type/Svelte checks, lint, format, build, dependency/security audit, and existing coverage floors: at least 85% overall and 95% for the critical diff/staging/export scopes. Do not skip tests or lower thresholds to get a green result.
- The six-cell Windows/macOS/Linux × VS Code 1.90.0/current-stable matrix, including official extension-host and real VS Code UI checks for the scoped flows. Any browser check is required only if the release candidate ships the browser viewer.
- Performance, accessibility and hostile-input/security checks for the shipped flows. Preserve the existing large-review performance budgets before claiming those workloads are supported; do not add virtualization or other new features to meet them.
- Build once from the approved merged commit, install that exact VSIX in a clean profile, and bind checksums/evidence to its commit and package. Publish only after the manager records Go; verify registry listings and installed distributions.
- Real screenshots/recordings from the running candidate remain test and media evidence. Separate owner approval of visual baselines is no longer a blocking release criterion; do not substitute mockups for product evidence.

The release stays **No-go** until these applicable gates pass. This decision changes scope, not the evidence required for the included product.
