# T-006 macOS UI hang: retained evidence and progress checkpoints

Report date: December 4, 2026. **Diagnostic only; not a UI pass, root-cause closure or release approval.**

## Existing failed candidate

CI run `47158405219`, candidate `80f573d63c4ec4a91398298b88569380ae59e564`, is terminal cancelled. Five OS/editor cells passed; macOS/stable did not complete Actual VS Code UI. Its native extension-host phase passed, and its uploaded artifacts include the real comment-posted screenshot but not the completed reopen/reload screenshots. This remains an incomplete six-cell matrix, unrelated to verification of the new native source.

The retained 47,185,920-byte recording has SHA-256 `ab9102b2d4f2a0e04749914367b6ca3c76fb84bf97964a650a2f974ad09654d0`. Local input:

`C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261203/ci-47158405219/macos-stable/tests/ui/artifacts/2026-12-03T17-08-58-037Z-stable-80f573d6-0dd51480/darwin/stable/vscode/foundation/video/page@f4c2ca1b61e401d82ebedaa94acd85fd.webm`

## Offline recording inspection

An evidence-only Chromium decoder, with its sandbox enabled and all requests blocked except locally supplied recording bytes, sampled the retained recording without changing it. Initial duration was non-finite; the media decoder's end seek yielded 1,141.4 seconds at 1440 × 900. Ten original-resolution frames were extracted at 2, 10, 20, 30, 45, 60, 120, 300, 600 and 1,141.2 seconds. The frames inspected at 20, 60 and 1,141.2 seconds show the workbench's empty editor rather than an open SelfReview tab or command palette. This narrows investigation to the close/reopen sequence or later failure/teardown; sampled frames cannot establish the exact stalled await or stand in for full playback/test completion.

The first decoder attempt failed at canvas export because its media was cross-origin. The failed receipt and the original decoder source remain preserved. The corrected offline transport uses ordinary anonymous CORS and byte-range responses; no browser security feature was disabled. The successful extraction is labelled `decoded-samples-not-full-playback-or-test-pass`, with `featureVerification: false`.

External local evidence under `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261204/`:

- `macos-video-h6Ee1N/result.json`: failed first inspection; no extracted frames.
- `macos-ui-recording-probe-v1.mjs`: failed decoder source, SHA-256 `b01157a12f219d73235c51c4b8c9d519eab02bbd6250fa381a7d887c3d90a390`.
- `macos-video-FPKAJT/result.json`: extraction metadata and per-frame hashes, SHA-256 `60ced4d103400c9c1060733c1c65cc9b6418055ffb5a53ce66a34a75831fe773`.
- `macos-ui-recording-probe.mjs`: corrected evidence-only decoder, SHA-256 `dd57c9857500460400d622b14d030b3b40d65e79a24a49bdd95b879225c0c799`.

These local paths are retained evidence, not repository-relative downloadable assets or newly generated product screenshots.

## Test-only diagnostic change

`tests/ui/run.mjs` now writes `progress.json` and emits static `[ui-stage]` checkpoints. Each receipt records the source commit, requested editor, ordered timestamps and any caught error; it explicitly identifies itself as progress rather than a test result. It contains neither environment/credential dumps nor arbitrary product content. Existing always-upload artifact coverage includes this file.

`tests/ui/comment-flow.mjs` forwards checkpoints before/after close-keypress, frame detachment, reopen command/frame discovery and reload, preserving every existing product assertion, interaction, timeout and final pass criterion. The runner also records failure screenshot, trace stop, Electron close and video inspection stages, so a teardown hang does not erase the last completed operation or original caught error.

Frozen working-file SHA-256:

- `tests/ui/run.mjs`: `9e8bf7be28872e15384177d81b97f99dd7a1bfaf35f6c4a5fbe8e779fb7b1df8`.
- `tests/ui/comment-flow.mjs`: `0ffd5ce947e68029e8fc1a7ad607ac6aefaa4475ec5d89740011e71446ca4056`.

## Checks and remaining gate

Pinned Node `24.22.3` / npm `11.20.0`: both files passed syntax and targeted formatting checks. Canonical `04-ui-hang-progress-helpers-01` passed **17/17** UI helper tests, zero skips, with no tracked-input drift. Later `04-native-wrapper-lint-02` passed repository ESLint, including these files. Runner receipts are under `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/`; their original UTC timestamps are retained unchanged.

These checks do not exercise the live macOS interaction or prove the new checkpoints have captured a failing run. Independent review and a clean exact-candidate real macOS rerun remain required. No unchanged CI replay, timeout increase, assertion relaxation, product fix, complete UI pass or publication occurred.
