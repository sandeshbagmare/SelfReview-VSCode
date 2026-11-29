# Local test tooling feasibility

Observed 2026-11-29 on Windows by Slot 10. This is discovery evidence for the planning workspace, not a product test result. No dependencies were installed, no source tree was cloned, no browser was launched by this inventory and no tests were run.

## Runnable baseline

The following commands completed with exit code 0:

| Command | Observed result |
| --- | --- |
| `git --version` | `git version 2.55.0.windows.5` |
| `node --version` | `v26.13.1` |
| `npm.cmd --version` | `11.20.0` |
| `code --version` | `1.148.0`, commit `661626d0e72f97806550790a98fb87116c9db825`, x64 |
| `Get-Command playwright.exe` | Python installation's Playwright executable is on PATH; not the project's pinned Node dependency |

The build architecture targets Node 24, so the observed Node 26 executable does not establish build compatibility. The installed VS Code CLI establishes CLI availability only; it does not establish a running isolated test instance or the minimum-version test cell.

## npm cache inventory

Discovery used `npm.cmd cache ls <package>` for each exact package. Returned tarball keys are shown below. A matching cache key does **not** prove cache integrity, transitive dependency completeness, installation success, supported runtime, license review or an advisory-free version. These are available candidates for later vetting, not approved dependency selections.

| Package | Cached tarball versions observed |
| --- | --- |
| `typescript` | 5.6.3, 5.9.3, 7.0.2 |
| `esbuild` | 0.21.5, 0.24.2, 0.28.1, 0.28.2 |
| `vitest` | 3.2.7, 5.1.0 |
| `eslint` | 8.57.1 |
| `prettier` | 3.10.1 |
| `@playwright/test` | 1.65.1 |
| `playwright` | 1.65.1 |
| `playwright-core` | 1.65.1 |

The targeted queries returned no matching cache keys for `svelte`, `svelte-check`, `@vitest/coverage-v8`, `@vscode/test-electron`, `@vscode/test-cli`, `electron`, `@axe-core/playwright`, `axe-core`, `@vscode/vsce` and `ovsx`. A final full-cache filter for Svelte, coverage-v8/coverage-istanbul, VS Code test runners, axe, vsce and ovsx also returned no matches with exit code 0. This establishes only absence from the observed npm cache; another uninspected install could exist elsewhere.

Two discovery attempts queried incomplete scoped names (`@vitest` and `@vscode`) and npm rejected them with `EINVALIDTAGNAME`. The corrected full-cache filter above replaced those invalid queries. These failures are tooling-query errors, not product defects or a test run.

A finite package-registry probe, `npm.cmd view svelte version --fetch-retries=0 --fetch-timeout=10000`, failed with EACCES while connecting to `registry.npmjs.org`. This confirms the missing toolchain cannot currently be restored through this registry path; no package was installed.

## Existing runtime artifacts

| Probe | Observed result and limit |
| --- | --- |
| Draft workspace `node_modules` | Absent |
| Local Playwright cache | Directories `chromium-1254`, `chromium-1255`, corresponding headless shells, `ffmpeg-1013` and `winldd-1007` exist; no launch or version compatibility verified |
| Temporary VS Code stable directory | Contains a stable installer, flag and update metadata; no extracted official extension-test runtime established |
| Global `tsc`, `vitest`, `eslint`, `prettier`, `vsce`, `ovsx` command lookup | No commands returned in the targeted PATH query |

Manager and Slot 11 separately recorded failed shell access to GitHub, an unavailable native desktop automation pipe, and two VS Code Electron launch failures caused by the installed AppContainer ACL. A finite `npm.cmd view svelte version --fetch-retries=0 --fetch-timeout=10000` probe also failed with EACCES while connecting to `registry.npmjs.org`; no package was installed. The isolated Chromium Playwright smoke test passed as tooling only, not as product evidence. No ACL or sandbox setting was changed; no UI gate can pass without a source checkout, extension build and inspected product evidence.

## Feasible next work

1. Obtain the actual repository checkout and inspect its lockfile, scripts and current data schema. The draft directory must not be treated as Git history or a release branch.
2. Pin vetted build/test versions in `package.json` and the lockfile; record provenance, license and purpose in `DEPENDENCIES.md`. Cache version availability alone must not choose a dependency.
3. Restore registry/download access or provide the exact vetted offline packages, including Svelte, coverage provider and official VS Code test runners. Run the clean lockfile installation and record any missing transitive artifacts rather than reducing the checks.
4. Add the planned scripts and deterministic fixture generator under the architecture owner's branch. Slot 10 verifies unit/host behavior independently; feature owners fix all reported defects.
5. Provision VS Code 1.90.0 and the recorded stable release for all three CI operating systems, plus matching Playwright browser binaries and Linux virtual display support.
6. Run the full test contract in `TESTING.md`, retain artifacts and coverage, then request the manager's evidence review. Every product suite remains pending until this happens.

## Current verdict

Test harness readiness: **Not established**. Unit tests: **Not run**. Integration tests: **Not run**. Coverage: **Not measured**. Live UI/visual/performance/accessibility/security gates: **Pending**. No feature is Verified by this inventory.
