# T-023 minimatch audit remediation

Current status, resumed lease on 2026-12-05: **FOUR-FIELD PATCH APPLIED; independent review pending; no GREEN audit or runtime result claimed.** The manager extended the lease to permit changing the existing manifest override value and the three matching lock-entry fields. The initial BLOCK and RED record below is retained chronologically and describes the earlier, narrower lease, not the current patch state.

## Initial lease — historical BLOCK and RED retained

Date: 2026-12-05. Result: **BLOCKED; no dependency change and no GREEN audit claimed.**

## Scope and provenance

- Worktree: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/T-023-audit-20261205`.
- Branch: `feature/T-023-audit-minimatch-20261205`.
- Exact starting/current commit: `324e4df10ceaeb7da2a776e93318daa72b63fed7`; the worktree was clean before this report. No commit or push was performed.
- Lease permitted only the existing vulnerable `package-lock.json` entry and this new report. Only this report was changed; the lock and manifest remain untouched.

## Blocking condition

The existing manifest contains `overrides["@vscode/vsce"].minimatch = "11.0.9"`. The proposed fixed version `11.0.10` does not satisfy that exact override. A lock-only three-field edit would disagree with the unchanged manifest, so the authorized manual-patch prerequisite is not met. Changing `package.json` is outside this lease; no lock-generation or dependency-mutation command was attempted.

The original lock entry for `@vscode/vsce@4.1.1`, also checked against its official registry manifest, declares `minimatch: ^10.2.6`. The first nominal parent-range assertion failed with exit 1. A subsequent read limited to the relevant existing overrides explains that nominal mismatch: the override intentionally selects `11.0.9`. The original lock is not declared inconsistent merely because of the nominal range. The effective exact override is the actual blocker; see `override-verification.json`.

The other three consumers of the hoisted entry accept `11.0.10`: `@eslint/config-array@0.23.7` (`^11.0.5`), `@typescript-eslint/typescript-estree@8.74.0` (`^11.0.1`) and `eslint@10.16.0` (`^11.0.5`). No nested minimatch entry exists in this lock.

## Registry verification and proposed fields — NOT APPLIED

Official sources inspected on 2026-12-05:

- Advisory: https://github.com/isaacs/minimatch/security/advisories/GHSA-3924-r96c-gp9w — affected `>=11.0.6 <=11.0.9`; patched `11.0.10`.
- Existing manifest: https://registry.npmjs.org/minimatch/11.0.9
- Fixed manifest: https://registry.npmjs.org/minimatch/11.0.10
- Parent manifest: https://registry.npmjs.org/@vscode%2fvsce/4.1.1

Both minimatch registry manifests match the existing lock's dependencies (`@isaacs/nonrecursive-glob-match: ^1.1.0`, `brace-expansion: ^5.0.12`), licence (`BlueOak-1.0.0`), Node engines (`20 || >=22`) and funding metadata. The proposed tarball URL and integrity match the supplied values. These metadata checks do not override the parent constraint.

Exactly these three fields at `packages["node_modules/minimatch"]` were considered; none was changed:

| Field       | Existing                                                                                          | Proposed only                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `version`   | `11.0.9`                                                                                          | `11.0.10`                                                                                         |
| `resolved`  | `https://registry.npmjs.org/minimatch/-/minimatch-11.0.9.tgz`                                     | `https://registry.npmjs.org/minimatch/-/minimatch-11.0.10.tgz`                                    |
| `integrity` | `sha512-KCFkfyjqerNlSstjlhIGNXIKZGA/6O4V4RlhZ+Dsr621SPPw0mzlypE9D9ZOoPiVefHID+j7/XuMMlqfD/F60Q==` | `sha512-L3/cjhQ5E6lft0VCp/2mO3Ic74RnutKy3rz7iGwp/6w1hKcO262g2rbfacFyw6eBig5OdI0nu5PpuA0/WQs9Tw==` |

- Old lock SHA-256: `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993`.
- Current lock SHA-256: `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993` (unchanged).
- Actual old/current version: `11.0.9`; `11.0.10` remains proposed, not installed or locked.

## Single pre-edit audit receipt

Pinned runtime: Node `v24.22.3` at `C:/Users/bagma/AppData/Local/npm-cache/_npx/c9870267d9e0f935/node_modules/node/bin/node.exe`; npm `11.20.0` CLI at `C:/Program Files/nodejs/node_modules/npm/bin/npm-cli.js`. The pinned Node satisfies the unchanged minimatch engine requirement. No execution-policy or global-configuration change was made.

Exactly one baseline command was run through that Node/CLI: `npm audit --package-lock-only --json`. Process-local fetch retries were 0 and fetch timeout was 30000 ms. It ran from `2026-12-05T13:08:41.058Z` to `2026-12-05T13:08:47.490Z`, exited **1**, and reproduced **one low minimatch vulnerability**, advisory `GHSA-3924-r96c-gp9w`, with no audit transport error. Stderr was empty; the lock hash was unchanged afterward. This is RED, not a successful audit.

All new raw receipts are external to the checkout under:

`C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261205/native-read-resource/324e4df/audit-remediation/`

- `baseline-audit.stdout.json`: SHA-256 `a2495d37e44780a14e14b9f6406fc0c76243895815d33d39af77e571240e4a93`.
- `baseline-audit.stderr.log`: SHA-256 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`.
- `baseline-audit.result.json`: command, runtime, timestamps, exit status, hashes and actual counts.
- `registry-minimatch-11.0.9.json`, `registry-minimatch-11.0.10.json`, `registry-vsce-4.1.1.json`: retained official registry responses.
- `metadata-verification.json`: metadata equality, all four consumers, proposed fields and failed nominal-range assertion.
- `override-verification.json`: effective override check, clarification of the nominal-range failure, and unchanged lock/manifest hashes.

The retained canonical `raw-six-cell-failure-summary.json` records **two low vulnerabilities in each of six cells** for the prior run identified in the handoff as `47517743929`. Those raw logs and their RED results remain untouched. The newer baseline's different count is reported as observed, not substituted for or used to erase the six-cell failures.

## Handoff and remaining checks

The coordinator must first authorize a narrowly scoped manifest-override change, or provide another resolution consistent with the unchanged manifest and this lease. Only then can a consistent lock-only update be generated/reviewed. An independent reviewer must check the exact resulting manifest/lock diff; the separate coordinator can then run the authorized post-review audit and applicable candidate checks. No post-edit/GREEN audit, install, npm ci, lifecycle/script, native build, build, coverage, test, CI, commit, push or further delegation was performed. No boards, source, tests, workflows, thresholds, licences, identity or other dependency entries were changed. The vulnerability and release gates remain open; the author lease is released with this blocker.

## Resumed author lease — four-field patch applied, 2026-12-05

The coordinator confirmed the existing override as the root cause and explicitly authorized exactly four data-field changes across the two existing JSON files, plus this report. The same isolated worktree, branch and exact HEAD `324e4df10ceaeb7da2a776e93318daa72b63fed7` were retained. Preflight confirmed that only this report was untracked, all tracked files and the index were clean, and the four old values matched the initial evidence before any write.

Applied using a targeted patch, with no lock-regeneration command:

- `package.json`: `overrides["@vscode/vsce"].minimatch`, `11.0.9` to `11.0.10`.
- `package-lock.json`: `packages["node_modules/minimatch"].version`, `11.0.9` to `11.0.10`.
- The same lock entry's `resolved` and `integrity` now contain exactly the fixed tarball URL and integrity shown in the historical proposed-fields table above. Those two values were not applied during the initial lease; they are applied now under the extended lease.

No override was added, and the original parent metadata `@vscode/vsce.dependencies.minimatch = "^10.2.6"` was not changed. The existing override strategy now selects exactly `11.0.10`. Retained official registry responses were read again before writing: the old/new dependencies, licence, engines and funding metadata match, as do the fixed tarball URL and integrity. Static semver checks accept `11.0.10` for all four effective consumers, including the amended existing override. This does not claim an installed-tree or runtime result.

### Static verification and exact source hashes

Verification at `2026-12-05T13:27:45.526Z` parsed both JSON files and recursively compared them with fresh external preimages. The structural diff contains exactly the four authorized paths above. Reversing only those four string-value substitutions reproduced both original files byte-for-byte, proving that all other bytes, whitespace, root identity, dependency metadata and lock entries are unchanged. No formatter was needed. `git diff --check` passed. All other tracked files, HEAD and index remained unchanged; nothing was staged.

| File                | Preimage SHA-256                                                   | Patched SHA-256                                                    |
| ------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `package.json`      | `3f82affd2cb64dfbc0d8bbbca1a919bc54a2b6d5019d11d5995079015e4a6383` | `ed364903aad11dfdcbcb958377be7244fcc7a2ee474581dbd63dc4fdeb09a3d4` |
| `package-lock.json` | `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993` | `a330ceaa7ede36d2c2f41f4339d9ee7bda153dc0ef094763b11c4e9ca9e41b88` |

The unchanged index SHA-256 is `011062c7ca6cbb7e00e158851057a170fe0356e93d133e8ffb00f17d9e4209cf`. Changed paths are exactly `package.json`, `package-lock.json` and this owned report. Verification used the previously pinned Node `v24.22.3`; no new npm command was run.

New evidence uses distinct `authorized-four-field.*` filenames in the external `audit-remediation/` directory identified above. The original baseline and blocker receipts are retained untouched:

- `authorized-four-field.preimage.package.json`, `authorized-four-field.preimage.package-lock.json`, `authorized-four-field.preimage.report.md`: exact fresh pre-write bytes.
- `authorized-four-field.preflight.json`: starting values, HEAD, index hash, file hashes and authorized target values.
- `authorized-four-field.data-verification.json`: exact four-path structural diff, inverse-byte checks, effective-consumer checks and patched source hashes.
- `authorized-four-field.tracked.diff` and `authorized-four-field.report.diff`: raw dependency and chronological report diffs.
- `authorized-four-field.report.final.md` and `authorized-four-field.final-receipt.json`: frozen report bytes and exact final hashes for the three owned files and evidence diffs.

### Review boundary and lease release

The initial one-low baseline remains **RED**; the retained earlier six-cell two-low failures are not erased or reclassified. No new audit, npm command, install, lifecycle execution, native/build/test/coverage run, CI, commit, push or delegation was performed during the resumed lease. No post-patch audit/runtime GREEN is claimed, and no release gate is waived. The exact patch is frozen for independent review; the separate coordinator owns any authorized post-review checks. The author lease is released.

## Independent review and coordinator execution — 2026-12-05

After the patch author's lease closed, the separate coordinator inspected the raw diff and independently reconstructed both original JSON files. Exactly four data fields differ; all other manifest/lock data, normalized source bytes, licence, publisher, package version and dependency metadata agree with the Git base. The fixed tarball URL and integrity match the retained official registry response. All four effective consumers and the pinned Node engine are compatible. The index was empty, HEAD unchanged, and only the two JSON files and this new report were changed. `coordinator-independent-review.json` records **source-scope PASS**, not product approval.

The coordinator then executed the following fresh checks serially with Node **v24.22.3** / npm **11.20.0**. Both patched JSON hashes remain those in the table above throughout; no deadline, assertion, audit policy or dependency exclusion was changed.

| Check                                  | Actual result                                                                                                                                                   | Evidence                                                                |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `npm audit --package-lock-only --json` | **Exit 0; zero vulnerabilities** at every severity. All 425 lock dependency counts match the pre-edit RED exactly.                                              | External `post-patch-audit.stdout.json`, `.stderr.log`, `.result.json`. |
| Fresh `npm ci --ignore-scripts`        | **Exit 0**; 355 packages installed, normal audit reports zero vulnerabilities, actual installed minimatch is **11.0.10**. All **322 tracked inputs unchanged**. | External `clean-install.*`; no pre-existing `node_modules` was deleted. |
| Production build                       | **Exit 0**, no input drift.                                                                                                                                     | Canonical `23-minimatch-build-01`.                                      |
| Lint                                   | **Exit 0**, no input drift.                                                                                                                                     | Canonical `23-minimatch-lint-01`.                                       |
| Formatting check                       | **Exit 0**, no input drift.                                                                                                                                     | Canonical `23-minimatch-format-01`.                                     |
| TypeScript and Svelte checks           | **Exit 0**; Svelte reports **0 errors / 0 warnings**, no input drift.                                                                                           | Canonical `23-minimatch-typecheck-01`.                                  |

External audit/install/review receipts remain in the `audit-remediation/` directory identified above. Canonical `23-*` run results and raw logs are under `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/`. The failed baseline, initial scope BLOCK, original two-low six-cell logs, preimages and author-frozen report remain preserved.

This establishes the **local dependency-audit correction and manifest/lock install consistency only**. Install lifecycle scripts were deliberately not executed, no local native compilation is claimed, and these checks apply to this isolated dependency branch based on `324e4df`, not the dirty T-030 runtime candidate. In particular, they do not resolve T-030's legacy type diagnostics, journal/controller timeouts, native/platform failures or real-product evidence. Full applicable unit/coverage/native/UI/matrix/package gates remain required. The full T-023 task is not Verified and release remains **No-go**.
