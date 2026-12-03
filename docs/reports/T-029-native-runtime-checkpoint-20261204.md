# T-029 native runtime checkpoint

Date: 2026-12-04. **Receiver regression verified within its Node-unit scope; whole native task, journal, product and release remain unaccepted.**

## Actual changed-source receiver result

Getter correction `1b83eb3425cb689c63ea2f536447331fc3152efb` and its eight-line provenance diagnostic were tested in documentation-head candidate `a7b0d75c644fdcbe40bdf4ed3a39597bad2e42a6`, CI **47210238394**, attempt 1. The run is terminal **failure**, not a green matrix.

All six native builds, official extension-host protocol steps and actual VS Code UI steps succeeded. Full raw job logs independently show the unchanged four receiver oracles passing in every unit and coverage invocation: **24/24 unit, repeated 24/24 under coverage**. Exact case markers cover valid, plain, legacy and proxy receivers, followed by passing test-file summaries; markers alone are not treated as passes.

| Cell           | Job          | Receiver unit / coverage | Remaining unit result |
| -------------- | ------------ | ------------------------ | --------------------- |
| Windows stable | 144625366172 | 4/4; 4/4                 | 2 failed / 695 passed |
| macOS stable   | 144625366807 | 4/4; 4/4                 | 3 failed / 694 passed |
| macOS 1.90.0   | 144625366834 | 4/4; 4/4                 | 3 failed / 694 passed |
| Windows 1.90.0 | 144625366866 | 4/4; 4/4                 | 2 failed / 695 passed |
| Linux stable   | 144625366955 | 4/4; 4/4                 | 3 failed / 694 passed |
| Linux 1.90.0   | 144625367045 | 4/4; 4/4                 | 3 failed / 694 passed |

Every remaining failure is in `process-boundaries.test.ts`: original active/recovery preservation, plus the synchronized retained-descriptor case on POSIX. Coverage repeats those failures. Windows' descriptor case retains its checked pre-mutation refusal branch; it is not evidence that the reached/resumed descriptor schedule passed there.

Evidence is local, not bundled or a portable repository link: `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/ci-47210238394-getter-six-cell-summary.json`, its aggregation script, six `.gh.log` files and hash receipts. Aggregation checks all raw-log hashes, eight correlated markers per job and both passing four-case summaries. Git-normalized C++ SHA-256 is `5da7fe18baabff0e36b2f64fa01c7441a52850ce4a74cb0f5ebd66d2678fc1e9`; the deterministic Windows CRLF profile is `59e662982d821ed98b221fb0eafe99c8bebffb9902a532519a184f1a35da3d50`. Neither is silently substituted for the source review's mixed working-byte profile `1dd6fd15…`.

These unit children use pinned **Node 24.22.3**, not either editor's embedded runtime. Successful editor steps do not prove these new Safe APIs were invoked inside the editor. This closes only the observed receiver-return regression in the stated runtime scope, not ABI/fault/race/durability/multi-environment or product gates.

## Next actual-native operation candidate

Commit **`ef3252db4b955ad917576192613908aee973cbdb`** adds six real-addon operation cases without changing production or existing tests. The non-force push and exact remote SHA are verified. First fresh runtime receipts for those cases remain pending collection at this checkpoint; the push is not an unchanged CI rerun.

The [independent test-source review](T-029-native-operation-test-independent-review-20261204.md), SHA `15ad76930a6efb02d20d6f43bcd678bb038c9f0743f23b6b4ed2781b835cbdf0`, is PASS-for-test-scope only. Current parent SHA is `22bd16b632f06f5b3308248978698f1c5514a2ff647bb5aa8ba3b66b772795c4`; child is `ee2306d2f0c37bc84ededd0c17b8032f057b709eff40237a8efdba371f7efd63`.

Pinned `04-native-operation-typecheck-02` passed host/test TypeScript and Svelte with no input drift; targeted ESLint, Node24 CJS syntax and pinned Prettier checks passed. The first compile failure and original authored bytes are retained. The sole compatibility change preserves the cleanup error's non-enumerable cause without raising ES2021. No oracle, deadline, refusal branch or coverage floor changed.

Separately, downloaded Windows artifact **15775494896** contains PE32+ x64 binary SHA `eb32e4ad814995bb19c7904795292998ea2283cbf7e2f16f2e3d9c5ea373aaae`, matching that exact job's printed marker digest. A standalone execution of this artifact in place passed real control read, exclusive write, owned-file sync, namespace barrier and reopened read/sync-only flushing on this Windows Node24 machine. Its physical fixture and receipt `native-ci-read-sync-probe-1796337662015.json` remain local. This is **not a local compilation, the six-case suite, journal execution or power-loss evidence**; the archive digest was not independently recomputed.

That exact CI prebuild was subsequently installed only at the journal worktree's normal packaged runtime path, with an exclusive copy and matching hashes. No compiler output or freshness timestamp was fabricated; `native/store-cleanup/build/Release` remains absent. Fresh-compiler unit harnesses must not be declared locally passed from this installation. The local installation receipt is `journal-ci-prebuild-install-15775494896.json`.

## Journal and integration blockers

The isolated T-030 source review is **BLOCK**, local report `T-006-journal-20261204/docs/reports/T-030-journal-independent-review-20261204.md`, SHA `78d7075bca6b3f02a26adb8d3b4343f00e75379ef8ad2d0ce472a5eb591a2db2`. Its nine source/report originals were preserved byte-for-byte before corrections.

Compatibility-only changes now pass a scoped production-host TypeScript check, Node24/TS6.0.3, exit 0 with all seven production hashes unchanged during the check. This is **not** the full test/Svelte gate or behavior. Five functional findings remain: truthful Git metadata exclusion/composition; transaction-specific trusted reconciliation; latching post-effect native lineage uncertainty; pre-active recovery-guard validation/conflict exit; and fresh foreign-lock classification after a failed pre-scan. Independent real-native schedules are being authored before the race fixes. No original Store oracle is waived.

The reviewed native dependency was locally fast-forwarded into the still-unaccepted journal task at `1b83eb3`, preserving every journal source hash. No main/release merge, Store activation, package, tag, publication or feature acceptance follows. Production composition still refuses activation rather than supply an optimistic metadata attestation. **Release remains No-go.**
