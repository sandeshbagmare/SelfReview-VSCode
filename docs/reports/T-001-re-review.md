# T-001 scoped re-review: fix round 1

What this change does: Replaces enum coercion with strict string checks, contains parser/identity failures inside the dispatcher, and adds bounded JSON/request/remote-metadata validation. This re-review checks only the original Important findings 1 and 2 and new breakage introduced by their fixes.

- Date: 2026-11-29.
- Fix base: `7c5ed387f3143ca1d0f47649c4d591c1c98cea6d`.
- Reviewed frozen head: `d4c78c0bfbfa61089112ba5fd56b59996c8fd9e9`.
- Source: `C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/foundation`, clean before and after the scoped probes.
- Read: original `T-001-independent-review.md`, appended fix report in `T-001-foundation-report.md`, `T-001-fix1-review.diff`, all 10 changed source/test files, and `T-001-fix1-checks-node24.json`.
- The supplied fix package's file/blob identities match the committed delta.

**Verdict: Important 1 ADDRESSED; Important 2 ADDRESSED. No new Critical or Important breakage was established in the scoped fix. No review blocker remains from those two findings; proceed to the applicable tester/manager integration gates.** This is approval of the scoped fix, not feature verification or publication approval.

## Important 1 — ADDRESSED

**Original issue:** Arrays passed as string enums, and plain JSON such as `{mode:{toString:null}}` could throw through the active dispatcher.

**Fix inspected:** `src/shared/validation.ts:11-14` introduces `isStringEnum`, requiring an actual string before membership checks. The protocol, provider identity, operation severity/tags/anchor mapping, stored description sync state, and theme base/source use strict checks. `src/commands/dispatch.ts` now encloses identity extraction, parsing, trust/read-only checks and bootstrap execution in its error boundary.

**Independent confirmation:** In-memory source probes reject array/object enum cases in request payloads, remote provider identity, review-session sync state, operation anchor mapping and theme base/source. The original `viewer.open` object case now resolves to a correlated `invalidInput` response without throwing. An unreadable identity resolves safely to `null`. The added tests cover these regressions. A focused probe completed 35 enum/dispatcher assertions successfully.

## Important 2 — ADDRESSED

**Original issue:** A 17,825,805-byte remote origin was accepted, and there was no compensating request-size boundary.

**Fix inspected:** `src/shared/validation.ts:5-9,93-155,158-256` supplies the approved metadata limits and bounded JSON traversal. `src/shared/protocol.ts` applies the traversal before envelope/route validation and checks remote metadata limits before `validLocator` reaches URL parsing. `src/store/schema.ts` uses the bounded traversal for the existing persisted-document ceiling. The counter walks decoded strings/keys, literals and structure, tracks JSON escape expansion separately, rejects excessive depth/cycles/non-JSON shapes, and does not stringify the input object.

**Approved policy retained:** decoded request accounting **1,064,960 bytes**; separate escaped/serialized accounting **6,307,840 bytes**; origin **2,048 UTF-8 bytes**; namespace segment/repository name **256 UTF-8 bytes**; namespace path **4,096 UTF-8 bytes**, at most 20 segments; maximum traversed depth **64**. The persisted review ceiling remains the separate 16 MiB limit.

**Independent confirmation:**

- The original 17 MiB-origin case now returns `sizeLimit`.
- A 2,048-byte origin passes; 2,049 bytes returns `sizeLimit`.
- ASCII and multibyte namespace segments respect the 256-byte boundary. An exact 4,096-byte namespace path passes; the next byte returns `sizeLimit`. Repository names respect the 256-byte boundary.
- Full 1 MiB description bodies pass for ASCII, mixed quotes/backslashes, NUL, two-byte Unicode, surrogate-pair Unicode, and lone-surrogate content measured as UTF-8. This preserves the manager-approved escape-heavy description allowance.
- Oversized unknown payloads return `sizeLimit` before route validation. Depth 64 passes the size traversal; depth 65 is rejected.
- A focused boundary probe completed 17 cases successfully. An additional 500 deterministic generated JSON values were compared against independent decoded-byte accounting and `Buffer.byteLength(JSON.stringify(value))`: each exact boundary passed, and reducing either budget by one byte failed with `sizeLimit` (1,500 assertions). No byte-count mismatch was found.

## Evidence and remaining gates

The independent probes compiled TypeScript into memory with esbuild `write:false` and ran under the installed default Node **26.13.1**. They did not install dependencies, write implementation/test files, regenerate bundles, or alter the branch/index. Unicode probe source used escapes to preserve the intended code points through PowerShell. This is targeted behavior evidence, not an independent Node 24 or VS Code compatibility claim.

I inspected the author's supplied Node **24.22.3**/npm **11.20.0** evidence. It records type/Svelte checks, lint, formatting, **82 tests in six files**, build, bundle budgets (host 15,378 bytes; UI 23,998 bytes gzip), and audit with zero vulnerabilities. The fix report also records the 16 initial red regression failures. I did not repeat the full sequence or independently reproduce the pre-fix red run.

Original Minor findings **3 (activity semantics)** and **4 (safe diagnostics)** remain deferred under the manager's explicit instruction. This fix does not claim to address them. No unrelated findings or full foundation/product re-review were added.

Integration remains through `feature/selfreview-1.0.0`, with the applicable independent live UI/tester and manager gates. No main merge, push, publication, feature status change, storage migration or full-feature verification is authorized by this report.

Verdict: approve the scoped fix; Important findings 1 and 2 are addressed.

Not checked: unrelated foundation code, full-feature behavior, live VS Code UI, migration/races, three-platform/runtime-floor compatibility, or a release package. This report is the only intended file write.
