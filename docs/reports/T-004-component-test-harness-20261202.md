# T-004 component test harness findings — 2026-12-02

## Result

Applied test-only harness corrections in the three assigned component specs.
No product code or behavior assertions were changed. Tests/build were not run
because the coordinator's serial test lease is active.

## Diagnosis

- `state.test.ts`, `interactions.test.ts`, and `views.test.ts` did not establish
  or restore a desktop browser viewport. The supplied browser run used
  414×896, below the `DiffView.svelte` 899px breakpoint. At that width the view
  intentionally switches to unified mode and hides the sidebar until its drawer
  is opened. This accounts for the state cases locating initially visible
  sidebar controls and the split-interaction case finding no split gap rows.
  `geometry.test.ts` already sets a 1200×800 baseline and changes viewport only
  in the tests explicitly exercising responsive behavior.
- Those three specs mounted directly into `document.body` and queried the whole
  document. The two hostile-content checks' `script` selector therefore also
  matched the browser runner's injected script, unrelated to rendered diff
  content. The screenshots show the tests rendering the expected diff markup;
  the 333×720 retained screenshots also show the narrow, drawer-hidden layout.
- One additional timeout was reported, but the exact failing test name and
  stack trace were not present in the retained local attachments (which contain
  screenshots only). I have not attributed it to a specific test or production
  defect. If it is another lookup for hidden desktop controls at the narrow
  viewport, the viewport correction addresses that same harness condition; it
  remains unverified until the serial run.

## Diff

| File | Change |
| --- | --- |
| `tests/components/diff/state.test.ts` | Set/reset 1200×800 per test; mount into a dedicated component container; scope all component queries and text assertions to it. |
| `tests/components/diff/interactions.test.ts` | Set/reset 1200×800 per test; mount into a dedicated component container; scope line, gap, EOF, and mode-toggle queries to it. |
| `tests/components/diff/views.test.ts` | Set/reset 1200×800 per test; mount into a dedicated component container; scope hostile text and unsafe-element queries to it. |

Assertions, callbacks, expected values, and timeouts are unchanged. No skips,
retries, threshold changes, or production edits were made. Existing viewport
specificity remains covered separately by `geometry.test.ts`.

## Verification and hashes

- `git diff --check` on the three test files: passed (no output).
- Focused pinned Chromium run `02-t006-components-corrected-18` passed **24/24** across `app.integration.test.ts`, `diff/interactions.test.ts`, `diff/state.test.ts`, and `diff/views.test.ts`; Windows 10.0.26300, Node 24.22.3, lock SHA-256 `f20d0074eda585598ad9c5d457ffeddaa9e7a265e841363aa99bd1cb6a562904`. Output and exit code are retained at `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/02-t006-components-corrected-18/` (exit 0; `output.log` SHA-256 `4D738D4F69AAF39F86782A733FB5850086955AB137736D72A05FF8F22C87BD3B`). Vitest printed a deprecation warning for `@vitest/browser/context`; it did not fail the run and was not changed in this scoped harness fix.
- Build/typecheck/lint: separate pinned checks passed (see current execution evidence); this component run did not substitute for the full test suite.
- Retained failure screenshots were inspected; no retained runner log was found
  with the missing timeout's exact stack.
- Working-tree SHA-256:

| File | SHA-256 |
| --- | --- |
| `tests/components/diff/state.test.ts` | `E46ABB51E255779AB07F696660A9220DD8F47F11960B5DCCFF040CA962CCEA0C` |
| `tests/components/diff/interactions.test.ts` | `D9269E2194158CC0832FB8C4BA1B8E4B4B3654CE5D3208E673B930C25BE7B566` |
| `tests/components/diff/views.test.ts` | `151F8A0C2982EACD4D40654005091126D1A8173CC10CCD030BCA6300D5A200EA` |
