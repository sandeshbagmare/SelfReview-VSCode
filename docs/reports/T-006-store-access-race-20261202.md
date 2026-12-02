# T-006 store access parent-replacement race regression

## Scope

Added `tests/unit/integration/storeAccess.parentRace.test.ts` only. Production code and existing fixtures were not changed. The test uses the existing generated comment-store fixture and injected native filesystem boundary; its outside sentinel and replacement link are confined to that fixture and are restored/removed in `finally`.

## Contract and probe

The storage contract places review data under the repository's `.selfreview` directory, uses same-directory temporary files and atomic renames, and requires cleanup not to delete unrelated files (`docs/plans/architecture.md`, “Storage and migration”). `StoreFileSystem` injects `unlink`, `rename`, and `lstat` (`src/store/persistence.ts`). The current access guard records the parent directory identity and checks it during owned-file verification (`src/panel/storeAccess.ts`).

The regression creates an access-owned `review.lock` and an outside `review.lock` containing a sentinel. Immediately before the injected native `unlink` executes, the seam moves `.selfreview` aside and installs a directory symlink to the controlled outside directory (a Windows junction on Windows). It then checks for the exact typed context-change denial and unchanged outside bytes. It has no platform skip.

## Expected versus source-predicted behavior

| | Result |
| --- | --- |
| Safe expectation | The unlink is denied with `notAllowed` / `review.contextChanged`; the outside sentinel remains unchanged. |
| Observed on Windows | `unlink` resolved successfully and the outside sentinel read returned `ENOENT`. The injected swap was performed immediately before the native path-based unlink. |

This is an experimentally confirmed failure, not merely source prediction. The failed test exercised the expected safe-denial assertions and preserved the outside fixture until the `finally` cleanup.

## Verification status

Pinned run `02-t006-store-race-red-17` used Node 24.22.3/npm 11.20.0, Windows 10.0.26300, lock SHA-256 `f20d0074eda585598ad9c5d457ffeddaa9e7a265e841363aa99bd1cb6a562904`; exit 1, one test failed, and no tracked input drift was recorded. Raw evidence: `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/02-t006-store-race-red-17/` (result SHA-256 `82A83DAA63F7660D9727D5B2547E54BA2077947C486D9AF8FF89C3512B23D275`). Test SHA-256 `0c3e88b2b9e22540d235ca48ebd5b44bcb18e25ee3ec1478ad173a4320df2b3e`. No production fix or existing test/fixture change was made. The test's `finally` removes the replacement link, restores the moved directory, and cleans the generated fixture.

Portable remediation is not available using Node 24 path-based `fs/promises` operations and the current injected path-only interface. A native directory-handle adapter would be an architectural expansion. Until the owner accepts a narrower same-user threat model or authorizes that redesign, this is a release-blocking security finding; do not mark the guard accepted or enable its production Store construction.
