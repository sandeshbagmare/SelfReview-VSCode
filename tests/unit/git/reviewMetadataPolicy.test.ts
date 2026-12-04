import { expect, it } from "vitest";
import { isLocalReviewData } from "../../../src/git/reviewMetadata";

it.each([
  ".selfreview/review.json",
  ".selfreview/comments.json",
  ".selfreview/review.lock",
  ".selfreview/sessions/10000000-0000-4000-8000-000000000001.json",
  ".selfreview/recovery/10000000-0000-4000-8000-000000000001.json",
  ".selfreview/review.json.10000000-0000-4000-8000-000000000001.tmp",
  ".selfreview-safe-write-v1.anchor",
  ".selfreview/transactions-observed-v1",
  ".selfreview/transactions-observed-v1/d-00/e-00.frame",
])(
  "classifies only the fixed private role %s and its ASCII case alias",
  (path) => {
    expect(isLocalReviewData(path)).toBe(true);
    expect(isLocalReviewData(path.toUpperCase())).toBe(true);
  },
);

it.each([
  "visible.txt",
  ".selfreview/review.json.notes",
  ".selfreview/review-rules.md",
  ".selfreview/review.json.not-a-uuid.tmp",
  ".selfreview-safe-write-v1.anchor.notes",
  ".selfreview/transactions-observed-v10/e-00.frame",
  ".selfreview/transactions-observed-v1.notes",
  "docs/.selfreview-safe-write-v1.anchor",
  "docs/.selfreview/transactions-observed-v1/e-00.frame",
  ".selfreview%2Ftransactions-observed-v1",
])(
  "keeps the ordinary literal Git path %s outside the private policy",
  (path) => {
    expect(isLocalReviewData(path)).toBe(false);
  },
);
