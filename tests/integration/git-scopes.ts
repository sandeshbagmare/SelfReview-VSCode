import * as assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { GitServiceImpl } from "../../src/git/GitServiceImpl";
import { ProcessGitRunner } from "../../src/git/runner";
import type { Oid, ReviewScope } from "../../src/shared/git";
import { createScopeFixture, value } from "../fixtures/git-scopes";

/** Exercises the actual Git service in the extension host's own Node runtime. */
export async function runGitScopeChecks(
  checks: string[],
  isWorkspaceTrusted: () => boolean,
): Promise<void> {
  const fixture = await createScopeFixture();
  try {
    await fixture.write(".gitattributes", "tracked.txt text eol=lf\n");
    await fixture.write("tracked.txt", "base\r\n");
    const baseOid = (await fixture.commit()) as Oid;
    await fixture.git(["branch", "baseline", baseOid]);
    await fixture.write("tracked.txt", "staged\r\n");
    await fixture.git(["add", "--", "tracked.txt"]);
    await fixture.write("tracked.txt", "working\r\n\u96ea\r\n");
    const indexPath = join(fixture.repo, ".git", "index");
    const indexBefore = await readFile(indexPath);
    const service = new GitServiceImpl({
      isWorkspaceTrusted,
      runner: new ProcessGitRunner({ env: fixture.env }),
    });
    const repositories = value(
      await service.discoverRepositories([fixture.uri]),
    );
    assert.equal(repositories.length, 1);
    const repository = repositories[0]!;
    assert.equal(repository.branchName, "main");
    assert.equal(repository.headOid, baseOid);
    checks.push(
      "T-003 native service discovers its own real repository and HEAD",
    );

    const staged = value(
      await service.getDiff(repository.id, { kind: "staged" }),
    );
    assert.equal(staged.files.length, 1);
    const stagedFile = staged.files[0]!;
    assert.equal(stagedFile.newPath, "tracked.txt");
    assert.equal(
      value(
        await service.getFileContent(
          staged.snapshotId,
          stagedFile.fileId,
          "old",
        ),
      ).content,
      "base\n",
    );
    assert.equal(
      value(
        await service.getFileContent(
          staged.snapshotId,
          stagedFile.fileId,
          "new",
        ),
      ).content,
      "staged\n",
    );
    assert.equal(await fixture.git(["show", ":tracked.txt"]), "staged");
    checks.push(
      "T-003 native staged scope uses HEAD to the actual index's canonical bytes",
    );

    const working = value(
      await service.getDiff(repository.id, { kind: "working" }),
    );
    assert.equal(working.files.length, 1);
    const workingFile = working.files[0]!;
    assert.equal(workingFile.newPath, "tracked.txt");
    assert.equal(workingFile.additions, 2);
    assert.equal(workingFile.deletions, 1);
    assert.equal(
      value(
        await service.getFileContent(
          working.snapshotId,
          workingFile.fileId,
          "old",
        ),
      ).content,
      "staged\n",
    );
    assert.equal(
      value(
        await service.getFileContent(
          working.snapshotId,
          workingFile.fileId,
          "new",
        ),
      ).content,
      "working\n\u96ea\n",
    );
    assert.deepEqual(
      value(
        await service.getContext(
          working.snapshotId,
          workingFile.fileId,
          "new",
          { startLine: 1, endLine: 2 },
        ),
      ),
      [
        { lineNumber: 1, text: "working", noFinalNewline: false },
        { lineNumber: 2, text: "\u96ea", noFinalNewline: false },
      ],
    );
    assert.ok(
      value(
        await service.getFilePatch(working.snapshotId, workingFile.fileId),
      ).patchText.includes("+working\n+\u96ea\n"),
    );
    assert.equal(
      await readFile(join(fixture.repo, "tracked.txt"), "utf8"),
      "working\r\n\u96ea\r\n",
    );
    assert.deepEqual(await readFile(indexPath), indexBefore);
    await fixture.write("tracked.txt", "later raw bytes\r\n");
    assert.equal(
      value(
        await service.getFileContent(
          working.snapshotId,
          workingFile.fileId,
          "new",
        ),
      ).content,
      "working\n\u96ea\n",
    );
    checks.push(
      "T-003 native working scope, patch and context retain converted Unicode bytes without changing the index or raw file",
    );

    await fixture.write("tracked.txt", "working\r\n\u96ea\r\n");
    const headOid = (await fixture.commit()) as Oid;
    const scopes: readonly ReviewScope[] = [
      { kind: "commit", commitOid: headOid },
      { kind: "range", startOid: baseOid, endOid: headOid },
      { kind: "branch", baseRef: "baseline", headRef: "main" },
    ];
    for (const scope of scopes) {
      const document = value(await service.getDiff(repository.id, scope));
      assert.equal(document.files.length, 1, scope.kind);
      assert.equal(document.headOid, headOid, scope.kind);
      const file = document.files[0]!;
      assert.equal(
        value(
          await service.getFileContent(document.snapshotId, file.fileId, "old"),
        ).content,
        "base\n",
        scope.kind,
      );
      assert.equal(
        value(
          await service.getFileContent(document.snapshotId, file.fileId, "new"),
        ).content,
        "working\n\u96ea\n",
        scope.kind,
      );
      checks.push(
        `T-003 native ${scope.kind} scope uses the expected immutable endpoints`,
      );
    }

    const controller = new AbortController();
    const pending = service.getDiff(
      repository.id,
      { kind: "working" },
      { signal: controller.signal },
    );
    const abort = setTimeout(() => controller.abort(), 0);
    try {
      const cancelled = await pending;
      assert.equal(cancelled.ok, false);
      if (!cancelled.ok) assert.equal(cancelled.error.code, "cancelled");
    } finally {
      clearTimeout(abort);
    }
    checks.push(
      "T-003 native service returns typed cancellation from the host's AbortSignal",
    );
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
}
