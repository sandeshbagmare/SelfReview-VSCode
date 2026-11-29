# SKILLS

Capability and procedure register for SelfReview 1.0.0. Planning does not certify proficiency or product verification. Tool acquisition is tracked in [DEPENDENCIES.md](DEPENDENCIES.md); exact versions and licences must be verified before installation. See [AGENTS.md](AGENTS.md) for role boundaries and [TESTING.md](TESTING.md) for evidence rules.

| Capability | Slots | Procedure and required knowledge | Reusable source |
| --- | --- | --- | --- |
| VS Code extension API | All feature slots | Activation, contributes, commands, workspace trust, webview lifecycle, authentication, SecretStorage and SCM; stay compatible with minimum 1.90.0 | [Extension API](https://code.visualstudio.com/api) |
| Webview engineering | 4,5,8,9 | Strict CSP/nonces, local assets, unknown-message validation, repository-scoped state, Svelte rendering, virtualization and disposal | Architecture and subsystem plans under `docs/plans/` |
| Git internals | 3,6 | NUL-delimited paths, binary/rename/root/merge diffs, index/worktree distinction, checked patch application, backup refs, amend/reword and lease semantics | `docs/plans/git.md`, `docs/plans/remotes-commits.md` |
| Diff algorithms | 4 | Line/hunk parsing, split alignment, word spans, context expansion and exact patch accounting; distinguish native syntax tokens from UI CSS variables | `docs/plans/diff.md`, architecture highlighting feasibility gate |
| Remote APIs | 6 | GitHub/Bitbucket/GitLab adapters, pagination, rate limits, token scopes, conditional description updates and conflict guarantees | `docs/plans/remotes-commits.md`; official provider docs verified during implementation |
| Export and templating | 7 | Markdown/XML/JSON/HTML/text/CSV validity, escaping, formula injection prevention, prompt substitution and filters | `docs/plans/export-bridge.md` |
| External tool integration | 7 | Stable review file, bounded data-only parsing, revisions, idempotency, safe watcher updates and public command validation | `docs/plans/export-bridge.md`, architecture schema/protocol |
| UI design and motion | 4,5,8 | GitHub diff/Bitbucket sidebar reference matching, token-only colors, focus, reduced motion in CSS and JavaScript, responsive layout | `docs/plans/experience.md`, real reference comparisons from Slot 11 |
| Local server and sharing | 9 | Loopback/token capability, Host/Origin/path validation, read-only enforcement, lifecycle and safe offline HTML serialization | `docs/plans/web-viewer.md` |
| Unit and integration testing | 10 | Vitest, meaningful fixtures, independent regression findings, coverage 85%/95%, official extension host, local Git/bare remote and fake provider fixtures | TESTING.md and `docs/testing/tooling-feasibility.md` |
| Live UI and visual testing | 11 | Playwright Electron against real VS Code and browser viewer, per-step images/video, axe, platform baselines, human comparison, beginner and frame-time evidence | `docs/testing/live-ui.md`; TESTING.md |
| Packaging and release | 12 | vsce/ovsx prebuilt artifact publishing, identity preservation, six-cell CI, checksum/provenance, listing media and partial-release recovery | `docs/plans/release.md`; [official publishing guide](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) |
| Accessibility | 5,8,11 | Semantic labels, screen reader announcements, focus/keyboard flows, contrast, high contrast, zoom and reduced motion | TESTING.md and experience/live-UI plans |
| Dependency review | 2,10,12 | Official/maintained source, exact lock versions, compatible licence, advisory applicability, install-script review and deletion of unused tools | DEPENDENCIES.md; root lockfile after source acquisition |

## Acquisition procedure

1. Read the relevant plan and this register before selecting a new tool. Reuse a project procedure or installed dependency when it meets the requirement.
2. Use official documentation and maintained upstream packages. Verify the actual requested version, runtime compatibility, licence, advisory status, transitive footprint and install scripts. A cache entry alone does not establish any of these.
3. Pin the accepted version in package.json and package-lock, or pin external tools/actions by their supported exact revision. Use Node 24 for build/CI; avoid assuming it is the runtime inside minimum VS Code.
4. Record package/source/version, purpose, owner/date, licence/audit checks and installation result in DEPENDENCIES.md. Add the concrete reusable procedure here or in `.skills/` if an existing project plan does not cover it.
5. Run the smallest meaningful tool check, then the task's required verification. Record actual commands/output in the task report. Never replace missing test tooling with claimed verification.

## Shared environment findings, 2026-11-29

- Slot 1 established that `npm.ps1` is blocked by Windows execution policy; invoke `npm.cmd` without changing security settings.
- Slots 1/2 found no source checkout in examined project locations. Shell GitHub/raw/codeload downloads fail; web source reads are reconnaissance only. Do not construct fake upstream history.
- Slot 10 inventoried cached packages but no project `node_modules`. Svelte, official VS Code runners, coverage-v8, axe and packaging tools are missing from the cache. See the tooling report for exact commands and limits.
- Slot 11 verified a standalone Playwright/Chromium tooling smoke only. Direct and copied VS Code Electron launches failed on an AppContainer ACL. The native desktop helper is unavailable; no UI gate is waived.
- Architect selected npm/committed lockfile and a pinned Node 24 build toolchain. The observed local Node 26 is an environment fact, not proof of toolchain compliance.
- Slot 12 added release preparation and this capability register; no new tool or package was installed and no release operation was performed.
