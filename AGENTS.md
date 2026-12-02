# AGENTS

## Authority and scope

Implement SelfReview 1.0.0 using the owner-approved scope in `PROJECT.md` and its linked decision record. Keep the existing marketplace identifier (SandeshBagmare.selfreview), MIT licence, Svelte webview and zero telemetry collection. A browser viewer is not required for 1.0.0; if added later, it must remain loopback-only. No bundled model providers or credential commands. External tools integrate through review files, exports and commands. Do not annotate code, commits, documentation or release notes with development-tool attribution.

## Roles

1 Manager: owns TASKS.md, STATUS.md and FEATURES.md; coordinates reviews and merges; writes no feature code.
2 Architect: interfaces, schema, build pipeline and architecture.
3 Git Engineer: scope, staging, discarding, workspaces and worktrees.
4 Diff UI A: parsing, split/unified rendering, context, highlighting and large files.
5 Diff UI B: comments, composer, threads and summaries.
6 Commits and Remote: history, message editing, pushing and description adapters.
7 Export and Bridge: formatters, prompts, watched review file and commands.
8 Theme and Animation: tokens, accessibility, onboarding and settings.
9 Web Viewer: shared browser UI, local server and static export.
10 Unit and Integration Tester: tests and independent findings.
11 Live UI Tester: real VS Code and browser recordings, screenshots and comparison.
12 Release Engineer: packaging, documentation and release assets.

## Handoffs

Read PROJECT.md, TASKS.md, STATUS.md and relevant contracts before work. One task per slot; one branch and worktree per implementation task, named feature/ID-short-name. Reconnaissance and planning drafts may precede the source checkout; do not represent the draft directory as a clone. The manager creates worktrees only after a clean source base is available. Never switch a shared checkout branch while another slot uses it. Parallel work must own disjoint paths. Merge interface changes first. Record changed paths, exact commit, checks and output, concerns, and evidence in a task report. A separate reviewer checks scope and quality. Testers file bugs with reproduction, expected/actual behavior and evidence; they never patch the feature implementation.

## Definition of done

Backlog -> In progress -> In review -> In test -> Verified -> Done. Unit, integration, live UI and applicable quality checks are mandatory. Only tester evidence can authorize Verified; the manager records the sign-off in STATUS.md. Done requires merge to main. No placeholder tests, skipped gates, lowered coverage thresholds or invented evidence. Coverage minimums: 85% overall lines and 95% for diff, staging and export. For 1.0.0, follow the owner-approved focused scope in `docs/reports/T-026-owner-scope-decision-20261202.md`: no 70-feature completion quota; included behaviors require tester evidence and all unbuilt backlog is post-1.0. Release still requires zero blocker/major bugs and the full three-platform/minimum+stable test matrix. Real product UI evidence is mandatory; separate owner visual-baseline approval is not.

## Standards

Strict TypeScript, no implicit any or unused code, small focused modules, injected service interfaces, localised user strings, typed actionable failures, documented public functions, ESLint and Prettier. Use conventional commits with one logical change, squash merge to main. Never rewrite published history or delete user data without the owner's permission. Git patches are checked before applying. Backup refs precede any history rewrite; force push uses force-with-lease and explicit confirmation. Do not swallow storage corruption or overwrite unknown schemas.

## Security and release

Render bridge and remote content as untrusted data. Validate messages, paths and schema. Use strict webview CSP and no remote code. Bind the viewer to loopback and protect links with a random token. Tokens stay in memory, environment or repository secrets and never in files, arguments or logs. No publishing until STATUS.md records Go. Credentials are requested at release only. Screenshots and videos must come from the running product with neutral fixture content, never mockups.
