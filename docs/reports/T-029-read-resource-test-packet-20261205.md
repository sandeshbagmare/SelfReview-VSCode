# T-029 native read allocation: test packet

2026-12-05. **Test-only authoring; UNEXECUTED. Independent review is required before any push or CI execution. No resource RED, native fix, source self-approval or release acceptance is claimed.**

## Authority and bounded plan

Worktree `T-029-read-resource-20261205`, branch `feature/T-029-read-resource-20261205`, base `d31d8c72bb6e834b2042f9e04cb9fcc9db2c181e`, tree `49fe71e22e43430f3e5da28c6321318cf40ab1c5`. Read AGENTS, PROJECT, TASKS and STATUS. Own only new `tests/native-read-resource/` assets, the new standalone workflow and this report. No existing source/test/native/wrapper/package/lock/workflow/board edits or delegation.

The supplied resource-test description is the approved scope. The implementation plan stays here rather than creating another document:

- [x] Author a glibc/Linux malloc interposer that forwards to `__libc_malloc`, suppresses tracing recursion and observes only real addon-stack allocations during a fixed read window.
- [x] Author an actual-wrapper child with exact bytes/identity and closure checks, plus an evidence-first parent enforcing positive-control-before-resource-assertion ordering.
- [x] Author standalone Ubuntu CI using the existing native build and installed esbuild, preserving compiler/raw trace/provenance receipts and always uploading evidence.
- [x] Read back every new file, syntax-check only owned JavaScript, hash all owned files and prove tracked inputs unchanged. No local install/build/native/test/CI run. Checkmarks mean source authoring/readback only.

Fixed oracle: actual 8192-byte read with cap 8192 must first yield a traced native-stack malloc request of at least 8192 bytes. Only then may a successful actual 1024-byte read at cap 16777216 be tested against the predeclared largest observed native-stack malloc bound of **4096 bytes**. Setup/loader/compiler/trace/read/identity/closure failures are not resource RED.

## Assets and evidence rules

- `allocator-trace.c`: glibc-only pass-through `malloc`; real successful requested sizes, thread-local recursion guard, warmed `backtrace` plus exact `dladdr` module-path filtering. Scalar JSONL contains only fixed phase plus ready/bytes/done. Trace write/stack/mapping failures stop the child as SETUP. It neither fails allocations nor intercepts/freezes/replaces the production ABI.
- `read-child.cjs`: uses the actual bundled TypeScript wrapper and its normal packaged-root loader, verifies the sole loaded addon path against the tracer filter and records that binary's hash. A one-byte test-only shared mapping marks just the actual `readNoFollow` interval, avoiding addon startup allocations and malloc-unsafe environment changes in the hook. It writes known neutral files, verifies exact raw bytes/physical identities, closes both handles, proves subsequent actual operations reject EBADF, verifies retained bytes again and writes its receipt. Roots remain retained on pass/fail.
- `probe.cjs`: verifies Node24.22.3/npm11.20.0/Linux-x64/glibc, frozen source/wrapper/lock/build-script hashes, exact branch/commit/tree and additions-only scope against the base. Tracked-input before/after hashes bind the run. The actual compiler output must match the packaged binary; both are hashed, not copied by the probe. Installed esbuild bundles only the unchanged wrapper; native source/binary are loaded in place.
- The standalone workflow uses Ubuntu24.04, installed gcc/g++, existing `npm run build:native`, and always uploads hidden `.test-out` receipts/roots/traces plus both actual binaries. Existing `verify.yml` and every old gate stay unchanged and mandatory. No PR trigger, force operation, publishing permission or production activation is added.

The parser's synthetic self-check is confined to in-memory parser inputs, explicitly labelled, and cannot create measured traces or resource results. Its execution is still pending. A malformed/empty/truncated trace, unsupported loader/header, timeout/signal, input drift, failed read/identity/closure, missing native allocation or failed positive control exits **2 / SETUP_FAILURE**, never RESOURCE_RED. A 30-second child watchdog is only a setup-failure ceiling, not a product deadline waiver.

Raw phase traces, child/process/read receipts and build/toolchain/bundle hashes exist before the final resource assertion. `positive-control.json` is written only after a successful actual control. Only a subsequent verified tiny read exceeding 4096 writes `result.json: RESOURCE_RED` and exits **1** at the explicit allocation assertion. An observed successful request of **16777217 bytes** is the expected current-source result, not an authored measurement. A result within the bound is not rejected merely because RED was expected.

### Coordinator commands — only after independent review

The new workflow encodes these exact stages; do not run them from this author handoff:

```bash
npm install --global npm@11.20.0
node tests/native-read-resource/probe.cjs prepare
npm ci --no-fund
npm run build:native 2>&1 | tee .test-out/native-read-resource/native-build.log
node --check tests/native-read-resource/probe.cjs
node --check tests/native-read-resource/read-child.cjs
gcc -std=gnu11 -Wall -Wextra -Werror -fsyntax-only tests/native-read-resource/allocator-trace.c
gcc -std=gnu11 -Wall -Wextra -Werror -O2 -fPIC -fno-builtin-malloc -fno-omit-frame-pointer -shared -Wl,-z,defs tests/native-read-resource/allocator-trace.c -ldl -o .test-out/native-read-resource/allocator-trace.so
node tests/native-read-resource/probe.cjs run
```

Use the workflow, including its `set -euo pipefail`, toolchain receipt and npm/interposer logs, rather than omitting prerequisites in a hand-run copy. `prepare` must precede the normal native build. Receipt names are exclusive/fail-on-existing; a repeated attempt needs a fresh checkout/evidence directory, not deletion of an old failed root. No push/dispatch authority is conferred by this report.

## Performed checks and frozen assets

Both owned JavaScript files passed **syntax only**, exit 0/no output, through the existing pinned executable:

```powershell
& 'C:/Users/bagma/AppData/Local/npm-cache/_npx/c9870267d9e0f935/node_modules/node/bin/node.exe' --check 'tests/native-read-resource/probe.cjs'
& 'C:/Users/bagma/AppData/Local/npm-cache/_npx/c9870267d9e0f935/node_modules/node/bin/node.exe' --check 'tests/native-read-resource/read-child.cjs'
```

No node_modules installation is present/needed for these parse-only checks. The harness self-check, esbuild bundling, C syntax/linking, LD_PRELOAD activation, positive control and actual reads were **not executed**. Read-only `git diff --exit-code` returns 0 with no output: all tracked production/native/tests/configuration/boards remain unchanged. Status contains only the five newly owned files. No formatter, npm, compiler, build, test/native/CI, Git mutation or nested delegation ran.

| New asset                                      | SHA-256                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------ |
| `tests/native-read-resource/allocator-trace.c` | `c78d8084be23ac1662c6baa3e87db3e37d9f55d3058d090ef3d30927544f6c3f` |
| `tests/native-read-resource/read-child.cjs`    | `d2a56dedda101ab1a5bc66c6b6e6e9f2e52d613dd979bf95a3f164879b1a0035` |
| `tests/native-read-resource/probe.cjs`         | `5aabdd7e1bcd62e35e69445efe9abd9f3a2cb60ca901523af10b23c50afdad7d` |
| `.github/workflows/native-read-resource.yml`   | `79afb99deb456f986cf067b5a6d472152148fe162501857b14cce31049433556` |

## Freeze and limitations

Native Windows working-byte SHA-256 is `59e662982d821ed98b221fb0eafe99c8bebffb9902a532519a184f1a35da3d50`; its LF-normalized SHA-256 is `5da7fe18baabff0e36b2f64fa01c7441a52850ce4a74cb0f5ebd66d2678fc1e9`. Normal Linux checkout line endings may change the raw hash; receipts record both, and no source normalization is written. Wrapper remains `8984b5ec5e780ec27b83b4c477b74901af7cb5f0f056ba3e5228a7dafcfd53e1`; lockfile remains `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993`.

This is not a general allocation profiler, fault injector, native ABI change, Windows concurrency result, durability test or replacement for any existing gate. It observes successful **malloc requests with the actual addon in the stack**, including other allocations inside that read; it does not claim every allocator family, total RSS, scratch-only attribution, timing speedup or cross-platform acceptance. The actual positive control must establish that this runtime's allocation path is visible; no inferred count/size can replace it. Dynamic loader/unwinder/glibc behavior remains an unverified instrumentation dependency until real CI.

Native optimization remains unauthorized until an independently reviewed genuine resource RED. Compilation and Linux interposition cannot be verified on this Windows authoring host; coordinator-owned CI must establish them using raw normal native build logs. This new author cannot self-approve it. After final report readback/hash and source/freeze recheck, the test-author lease is released for independent review; no build/run/push/native-change/merge/release permission follows. Report checksum is supplied separately. Release remains **No-go**.

## Coordinator follow-up before execution

A separate source reviewer PASSes the original four test/workflow assets, explicitly without claiming compilation or native execution. Coordinator formatting then flags only the two new JavaScript assets and this report; installed Prettier formats those three files only. Both pinned Node syntax checks pass again, and the four named formatting checks pass. The table above records the resulting JavaScript hashes; C and workflow bytes are unchanged. A second independent reviewer PASSes the final five files for source readiness, with no must-fix finding. This permits committing/pushing only the test packet for actual CI; no Linux compile, interposition, positive control, resource outcome or native-source change is implied by formatting or source review. Existing verification gates remain required; no merge or release permission follows.

## Actual CI setup failure and bounded diagnostic-write correction

2026-12-05. Coordinator committed/pushed `75a1e16d53babf18675f66e98154efee5f27c713`. Actual run **47476287670**, job **145536418565**, reached successful pinned Node24.22.3/npm11.20.0 installation and the normal unchanged-addon build (`job-145536418565.log:171–183,259–269`). Ubuntu gcc13.3.0/glibc2.39 then rejected the test interposer at `allocator-trace.c:29`: `(void)write(...)` still violates glibc's `warn_unused_result` under the unchanged `-Wall -Wextra -Werror` flags (`:283–288`). The positive-control/probe step was skipped. **This is SETUP failure, not resource RED; no native optimization is authorized.** Earlier unexecuted statements above describe the original authoring checkpoint, not this later CI result.

Preserved external evidence directory: `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261205/native-read-resource/47476287670/`:

- `job-145536418565.log`: SHA-256 `ab95aba7629f295e8400dfda7d223c822bbad1e738b03bc6632a89882ddfc57d`.
- Actual artifact `artifact-15913363880.zip`: SHA-256 `1c46dbb648c8eb363975c61c7ac96f05d39cf6b1808885bf76a995822ec5a71a`, matching the job's uploaded-zip digest at line 316. Its name includes the hyphen; an initial read-only hash lookup without it failed and changed nothing. No artifact/root/evidence was overwritten or deleted.

This correction owns only `allocator-trace.c` and this appended report section, starting from verified clean HEAD `75a1e16`. `fatal()` now consumes every diagnostic `write` result: advances on short writes, retries EINTR, stops best-effort output on zero/other failure, and retains unconditional `_exit(86)`. Nothing calls the fatal helper recursively. Allocation forwarding/tracing, oracle bounds, wrapper/JavaScript/workflow, native source/ABI, flags, dependencies and public schemas are unchanged.

| Correction freeze             | SHA-256                                                            |
| ----------------------------- | ------------------------------------------------------------------ |
| C before, exact CI input      | `c78d8084be23ac1662c6baa3e87db3e37d9f55d3058d090ef3d30927544f6c3f` |
| C after, actual working bytes | `abd08bfb48bf46f32a3f0a2448e8562ef61ee853d2e2322bbedcc875ca032bd0` |
| Held `probe.cjs`              | `5aabdd7e1bcd62e35e69445efe9abd9f3a2cb60ca901523af10b23c50afdad7d` |
| Held `read-child.cjs`         | `d2a56dedda101ab1a5bc66c6b6e6e9f2e52d613dd979bf95a3f164879b1a0035` |
| Held workflow                 | `79afb99deb456f986cf067b5a6d472152148fe162501857b14cce31049433556` |
| Held production C++           | `59e662982d821ed98b221fb0eafe99c8bebffb9902a532519a184f1a35da3d50` |
| Held native wrapper           | `8984b5ec5e780ec27b83b4c477b74901af7cb5f0f056ba3e5228a7dafcfd53e1` |
| Held lockfile                 | `c7b0000b24bdf7c26d36ff3a3a1691983fde966ef853259bb21c3395a144c993` |

Only source readback, read-only Git diff/check/status and hashes are performed for this correction. The C-only diff is the fatal diagnostic loop; no compiler, tests, native loading, npm/build/CI, formatter, commit/push or delegation is run here. Linux compilation remains unverified for the corrected bytes. Fresh independent review, then a **new commit and new exact-candidate CI run**, are required; do not rerun the unchanged failed commit and call it a fix. The old setup failure remains retained, with no measured allocation result or resource/pass claim.

After final appended-report readback/hash and held-file verification, this bounded authoring lease is released. No self-approval, native unfreeze, execution/commit/push/merge or release permission follows. Release remains **No-go**.

Coordinator receives independent source-only PASS for corrected C `abd08bfb…`: the checked write loop, EINTR retry, short-write progress and unconditional exit are sound; successful allocation tracing and all flags/oracles remain unchanged. Linux compilation is still unexecuted. The next push is limited to the two reviewed test/report paths on this test branch; no native optimization or release action follows from the review.
