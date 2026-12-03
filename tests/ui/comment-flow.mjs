import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { command, modifier } from "./workbench.mjs";

const changedLine = 'export const greeting = "Hello, reviewer";';
const commentBody = "T-006 UI comment: persistence check.";
const baselineLine = 'export const greeting = "Hello";';

async function findReviewFrame(page, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const candidate of page.frames()) {
      try {
        if (
          await candidate
            .getByRole("heading", { name: "SelfReview", exact: true })
            .isVisible()
        )
          return candidate;
      } catch {
        // A disposed/reloaded frame is not the current review panel.
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("The actual SelfReview webview did not become available");
}

async function waitForReviewShell(frame) {
  await frame
    .getByRole("heading", { name: "SelfReview", exact: true })
    .waitFor({ state: "visible", timeout: 30000 });
  await frame.locator('main[aria-busy="false"]').waitFor({
    state: "attached",
    timeout: 30000,
  });
  await frame
    .getByRole("heading", { name: /^Files changed\s*\d+$/ })
    .waitFor({ state: "visible", timeout: 30000 });
}

async function waitForReviewDiff(frame) {
  await waitForReviewShell(frame);
  const row = frame.locator(".line.add").filter({ hasText: changedLine });
  await row.waitFor({ state: "visible", timeout: 30000 });
  assert.equal(
    await row.count(),
    1,
    "Expected one rendered added fixture line",
  );
  return row;
}

async function assertCommentVisible(frame, storeFile) {
  const thread = frame.getByRole("region", { name: "Review comments" });
  const threadComment = thread.getByText(commentBody, { exact: true });
  const inlineComment = frame.locator('[data-inline-comment][role="note"] > p');
  await threadComment.waitFor({
    state: "visible",
    timeout: 15000,
  });
  await inlineComment.waitFor({ state: "visible", timeout: 15000 });
  await frame.getByText("sample.ts · New · 1", { exact: true }).waitFor({
    state: "visible",
    timeout: 15000,
  });
  assert.equal(
    await threadComment.count(),
    1,
    "Expected one persisted comment in the rendered thread",
  );
  assert.equal(
    await inlineComment.count(),
    1,
    "Expected the persisted comment on its changed diff line",
  );
  assert.equal(
    await inlineComment.textContent(),
    commentBody,
    "Expected the inline note to render the exact persisted comment body",
  );
  const store = JSON.parse(await fs.readFile(storeFile, "utf8"));
  const matching = store.threads.filter((thread) =>
    thread.comments.some((comment) => comment.body === commentBody),
  );
  assert.equal(
    matching.length,
    1,
    "Expected one comment in host-persisted review.json",
  );
  const { anchor } = matching[0];
  assert.equal(anchor.kind, "range");
  assert.equal(anchor.path, "sample.ts");
  assert.equal(anchor.side, "new");
  assert.equal(anchor.startLine, 1);
  assert.equal(anchor.endLine, 1);
  assert.equal(anchor.mapping, "current");
  assert.match(anchor.snapshotId, /^[0-9a-f-]{36}$/i);
  assert.match(anchor.contextHash, /^[0-9a-f]{64}$/i);
}

/** Exercises the live, trusted VS Code review panel supplied by the UI harness. */
export async function captureCommentFlow({
  page,
  frame,
  fixtureFile,
  storeFile,
  artifactDirectory,
  result,
  recordStage,
}) {
  assert(
    page &&
      frame &&
      fixtureFile &&
      storeFile &&
      artifactDirectory &&
      result?.actions &&
      typeof recordStage === "function",
  );
  await fs.mkdir(artifactDirectory, { recursive: true });
  await waitForReviewShell(frame);
  assert.equal(
    await fs.readFile(fixtureFile, "utf8"),
    `${baselineLine}\n`,
    "Fixture must be at its committed baseline before the post-activation edit",
  );
  await fs.writeFile(fixtureFile, `${changedLine}\n`);
  result.actions.push(
    "Changed only the generated tracked fixture after the real review panel connected",
  );
  await frame
    .getByRole("button", { name: "Refresh review", exact: true })
    .click();
  const addedRow = await waitForReviewDiff(frame);
  await page.screenshot({
    path: path.join(artifactDirectory, "01-diff-ready.png"),
    scale: "css",
  });

  const changedLineButton = addedRow.getByRole("button", {
    name: /^Select new line \d+$/,
  });
  assert.equal(await changedLineButton.count(), 1);
  assert.equal(
    await changedLineButton.getAttribute("aria-label"),
    "Select new line 1",
  );
  await changedLineButton.click();
  await frame
    .getByRole("button", {
      name: "Add comment to selected line",
      exact: true,
    })
    .waitFor({ state: "visible", timeout: 10000 });
  assert.equal(await changedLineButton.getAttribute("aria-pressed"), "true");
  await page.screenshot({
    path: path.join(artifactDirectory, "02-line-selected.png"),
    scale: "css",
  });

  await frame
    .getByRole("button", {
      name: "Add comment to selected line",
      exact: true,
    })
    .click();
  await frame.getByLabel("New comment", { exact: true }).fill(commentBody);
  await frame
    .getByRole("button", { name: "Post comment", exact: true })
    .click();
  await frame
    .getByRole("status")
    .filter({ hasText: "Comment added." })
    .waitFor({ state: "visible", timeout: 15000 });
  await assertCommentVisible(frame, storeFile);
  await page.screenshot({
    path: path.join(artifactDirectory, "03-comment-posted.png"),
    scale: "css",
  });
  await recordStage("comment-posted-and-persistence-verified");

  const detached = page.waitForEvent("framedetached", {
    predicate: (candidate) => candidate === frame,
    timeout: 20000,
  });
  await recordStage("close-review-tab-focus-start");
  await page
    .getByRole("tab", { name: "SelfReview", exact: false })
    .first()
    .click();
  await recordStage("close-review-keypress-start");
  await page.keyboard.press(`${modifier}+w`);
  await recordStage("close-review-keypress-complete");
  await detached;
  await recordStage("close-review-frame-detached");

  const attached = page.waitForEvent("frameattached", { timeout: 30000 });
  await recordStage("reopen-review-command-start");
  await command(page, "SelfReview: Open Review");
  await recordStage("reopen-review-command-complete");
  await attached;
  await recordStage("reopen-review-frame-attached");
  let reopenedFrame = await findReviewFrame(page);
  await recordStage("reopen-review-frame-found");
  await waitForReviewDiff(reopenedFrame);
  await assertCommentVisible(reopenedFrame, storeFile);
  await page.screenshot({
    path: path.join(artifactDirectory, "04-comment-after-reopen.png"),
    scale: "css",
  });
  await recordStage("reopened-comment-and-persistence-verified");

  const reloaded = Promise.any([
    page.waitForEvent("framenavigated", {
      predicate: (candidate) => candidate === reopenedFrame,
      timeout: 20000,
    }),
    page.waitForEvent("framedetached", {
      predicate: (candidate) => candidate === reopenedFrame,
      timeout: 20000,
    }),
  ]);
  await recordStage("reload-webviews-command-start");
  await command(page, "Developer: Reload Webviews");
  await recordStage("reload-webviews-command-complete");
  await reloaded;
  await recordStage("reload-webviews-frame-event");
  reopenedFrame = await findReviewFrame(page);
  await waitForReviewDiff(reopenedFrame);
  await assertCommentVisible(reopenedFrame, storeFile);
  await page.screenshot({
    path: path.join(artifactDirectory, "05-comment-after-webview-reload.png"),
    scale: "css",
  });
  await recordStage("reloaded-comment-and-persistence-verified");

  result.actions.push(
    "Refreshed the live review and selected the changed new-side line 1",
    "Posted a single-line comment and verified its rendered thread plus host review.json persistence",
    "Closed/reopened SelfReview and reloaded the webview; the persisted thread remained rendered",
  );
  return reopenedFrame;
}
