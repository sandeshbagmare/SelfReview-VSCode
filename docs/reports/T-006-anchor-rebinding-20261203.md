# T-006 persisted inline-comment rebinding — 2026-12-03

## Change

When a persisted range comment comes from an older diff snapshot, `DiffBody` now attaches it to a rendered row only if the anchor has both IDs and its blob OID equals the exact blob for the anchor's side in the current file model. The existing path, side, line range, and `mapping: current` checks still apply. Same-snapshot anchors retain the existing behavior, including anchors without a blob OID.

Changed files:

- `src/webview-svelte/diff/DiffBody.svelte` — SHA-256 `6B931BDD619F0424F488BDEED27DFA78CA2555868358A66E3FA81DCD3B2BAD5C`.
- `tests/components/diff/views.test.ts` — SHA-256 `3D21974A9D2C2094F52780A4B445A1E8F1DE547AE472C3FF5FF92E2A116C2937`.

The browser regression first failed in both split and unified modes before the implementation (0 inline comments found). It now proves an unchanged-side blob rebinds while a changed blob, missing snapshot ID, and missing blob ID do not; the existing positive same-snapshot case remains.

## Verification

- Independent source review: PASS, exact hashes above; reviewer confirmed same-side blob, path, side, range and mapping constraints and all positive/negative fixtures.
- Diff component browser tests: 35/35 across 5 files, Chromium, one worker.
- `npm run typecheck`: exit 0; Svelte reported 0 errors and 0 warnings.
- `npm run lint`: exit 0.
- `npm run build`: exit 0.
- Prettier check on both changed files: exit 0.
- `git diff --check`: exit 0.

## Disposition

This is a local integration correction, not feature verification or release approval. It has not yet passed the six-cell CI matrix or a fresh real VS Code comment-flow run. The current branch's previous CI run 47011860312 failed all six UI jobs because the reopened comment was absent inline; that run predates this source fix. Other release gates, including the Store path-replacement data-loss finding, remain open.
