import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dispatchRequest } from "../../../src/commands/dispatch";
import { parseUnifiedPatch } from "../../../src/diff/parser";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner } from "../../../src/git/runner";
import { ReviewController } from "../../../src/panel/reviewController";
import type { ReviewOperationEnvelope } from "../../../src/shared/review";
import type { RepositoryId } from "../../../src/shared/git";
import { ReviewStoreImpl } from "../../../src/store/ReviewStoreImpl";
import { createScopeFixture, value } from "../../fixtures/git-scopes";

const uuid = (n: number) =>
  `40000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

describe("ReviewController single-line comments", () => {
  it("derives a selected changed-line anchor and persists its host-authored comment", async () => {
    const fixture = await createScopeFixture();
    let controller: ReviewController | undefined;
    try {
      await fixture.write("src/example.ts", "before\n");
      await fixture.commit("seed review file");
      await fixture.write("src/example.ts", "after\n");
      await writeFile(
        join(fixture.repo, ".git", "info", "exclude"),
        ".selfreview/\n",
      );

      let gitId = 0;
      const git = new GitServiceImpl({
        runner: new ProcessGitRunner({ env: fixture.env }),
        now: () => new Date("2026-12-01T00:00:00.000Z"),
        createId: () => uuid(++gitId),
        isWorkspaceTrusted: () => true,
      });
      let storeId = 100;
      controller = new ReviewController({
        git,
        workspaceUris: () => [fixture.uri],
        chooseRepository: async (repositories) => repositories[0]?.id,
        isTrusted: () => true,
        isReadOnly: () => false,
        locale: "en",
        clock: () => "2026-12-01T00:00:00.000Z",
        createId: () => uuid(++storeId),
        createStore: (options) =>
          new ReviewStoreImpl({
            repositoryRoot: options.repositoryRoot,
            repositoryId: options.repositoryId,
            clock: options.clock,
            createId: options.createId,
          }),
      });

      const bootstrap = value(await controller.bootstrap());
      const initial = bootstrap.activeSession;
      expect(initial).not.toBeNull();
      if (!initial) return;
      const captured = value(
        await controller.getDiff(
          initial.session.repositoryId as RepositoryId,
          initial.session.scope,
        ),
      );
      const summary = captured.files[0];
      expect(summary).toBeDefined();
      if (!summary) return;
      const patch = value(
        await controller.getPatch(captured.snapshotId, summary.fileId),
      );
      const model = value(parseUnifiedPatch(patch));
      const changed = model.hunks
        .flatMap((hunk) => hunk.rows.map((row) => ({ hunk, row })))
        .find(({ row }) => row.kind === "add" && row.newLine !== null);
      expect(changed).toBeDefined();
      if (!changed?.row.newLine) return;

      const envelope: ReviewOperationEnvelope = {
        operationId: uuid(900),
        sessionId: initial.session.id,
        expectedRevision: initial.revision,
        operation: {
          type: "thread.add",
          anchor: {
            kind: "range",
            path: summary.newPath!,
            side: "new",
            startLine: changed.row.newLine,
            endLine: changed.row.newLine,
            snapshotId: captured.snapshotId,
            contextHash: "untrusted-client-value",
            mapping: "unmapped",
          },
          severity: "minor",
          tags: [],
          body: "Please keep this validation.",
        },
      };
      const response = await dispatchRequest(
        {
          protocolVersion: 1,
          requestId: "comment-request",
          type: "review.apply",
          payload: envelope,
        },
        {
          trusted: true,
          readOnly: false,
          bootstrap: () => controller!.bootstrap(),
          applyReview: (request) => controller!.applyReview(request),
        },
      );

      expect(response?.result).toMatchObject({ ok: true });
      const persisted = value(
        await new ReviewStoreImpl({
          repositoryRoot: fixture.repo,
          repositoryId: initial.session.repositoryId,
          clock: () => "2026-12-01T00:00:00.000Z",
          createId: () => uuid(++storeId),
        }).load(initial.session.repositoryId),
      );
      expect(persisted.session.threads[0]).toMatchObject({
        anchor: {
          kind: "range",
          path: "src/example.ts",
          side: "new",
          startLine: changed.row.newLine,
          endLine: changed.row.newLine,
          snapshotId: captured.snapshotId,
          mapping: "current",
        },
        comments: [{ body: "Please keep this validation." }],
      });
      expect(persisted.session.threads[0]?.anchor).toMatchObject({
        contextHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      });
      expect(persisted.session.threads[0]?.anchor).not.toHaveProperty(
        "contextHash",
        "untrusted-client-value",
      );
    } finally {
      controller?.dispose();
      await rm(fixture.root, { recursive: true, force: true });
    }
  });
});
