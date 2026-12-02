# T-006 comment-capture regression tests

## Scope

Independent Unit/Integration Tester coverage for the T-006 `ReviewController` bugfix only. The test owns `tests/unit/integration/commentCaptureRegression.test.ts`; no production or board files are changed.

Base reviewed production commit: `2c59ec32293701016ba0b129dbdbba936363b6d2`.

## Failure-first source changes

1. The stale-recapture test fails if `ReviewController.applyReview` trusts the latest captured document without checking the request anchor's `snapshotId`. After captures A and B have the same path and line but different text, an A request must not be rebound to B or reach `ReviewStoreImpl.apply`; the saved review must remain comment-free.
2. The sequential-comment test fails if the Store subscription clears a valid capture for a same-scope comment-only revision. It captures once, performs two successful mutations at revisions 0 and 1, checks `getPatch` after the first mutation, and reloads the real persisted document to prove both same-snapshot anchors and bodies survived.
3. The missing-snapshot regression submits `thread.add` with the optional anchor `snapshotId` absent. It requires `review.contextChanged`, verifies the real `ReviewStoreImpl.apply` method was not called, and confirms `.selfreview/review.json` still has no threads.
4. The scope-change regression emits a typed scope-changing snapshot through a real `ReviewStoreImpl` subscription seam and requires the old patch request to return `review.contextChanged`. It then asks for the newly saved `staged` scope, verifies the injected Git seam returns a staged document, and reads that document's patch successfully.

## Test design

- Uses a temporary filesystem root and a deterministic injected Git read seam; no real Git process is needed for these controller-only cases.
- Uses the real `ReviewStoreImpl`, atomic persistence, subscriber attachment, raw `.selfreview/review.json` bytes, and a fresh Store load.
- The `Store.apply` spy is call-through and observes the real Store instance; it is expected to have zero calls in the missing-snapshot case.
- The Git seam returns a distinct staged-scope document and matching patch for the post-scope-change recapture; it does not replace the controller or Store.
- Does not modify `tests/unit/integration/controllerComment.test.ts`.
- Pinned serial run `02-t006-comment-extra-green-13` on 2026-12-02 passed **4/4** tests on Windows 10.0.26300, Node 24.22.3/npm 11.20.0; lock SHA-256 `f20d0074eda585598ad9c5d457ffeddaa9e7a265e841363aa99bd1cb6a562904`, no tracked-input drift. Raw run evidence: `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/02-t006-comment-extra-green-13/` (result SHA-256 `F71DF626864C4AB3F05A43A7B14796DF7EA17B43D83BADEC47BFFC3AC0ACBFC1`).
- A bounded two-case run against the original `HEAD` controller skeleton failed at `protocol.routeNotAvailable` during bootstrap, so it is explicitly **not counted as behavioral RED** for the missing-snapshot or scope-recapture assertions. It is not substituted for a RED against a functioning pre-fix controller.

## Proposed RED command

```text
npm.cmd run test:unit -- tests/unit/integration/commentCaptureRegression.test.ts
```

## Fixture concerns

- The temporary root is not a Git checkout; the injected `GitService` supplies valid repository metadata and deterministic A/B captures. This intentionally isolates controller capture identity from the slower native Git path.
- The stale-case patch assertion intentionally reads snapshot B after recapture; the submitted `thread.add` still carries snapshot A. This avoids asking the public `getPatch` seam to read an already-replaced capture and keeps the regression focused on stale comment submission.
- The scope-change case uses a test-only emitting subclass solely to deliver a structurally valid scope-changing subscriber snapshot; persistence and controller results remain real.
- The existing dirty worktree contains unrelated coordinator changes. This handoff adds only the named test and report paths.

## Handoff

Current test file SHA-256 is recorded below. The source reviewer passed the current controller capture fixes (review report `T-006-comment-capture-review-20261202`, separate source-only review); tester acceptance for these four regressions is limited to the pinned 4/4 unit run above and does not imply integration/live UI verification.

Test file SHA-256: `A3228CFE2976D7236B7E7AC0B11F8E27ED721BE438D26C12EE3BC15260B8ED05`.
