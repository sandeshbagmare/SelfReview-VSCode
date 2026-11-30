import { afterEach, expect, it } from "vitest";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner } from "../../../src/git/runner";
import { parseUnifiedPatch } from "../../../src/diff/parser";
import { createScopeFixture, value } from "../../fixtures/git-scopes";
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});
it("parses actual working and staged Git snapshots without losing canonical CR BOM or EOF", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("literal.txt", "\ufeffbefore\r\nkeep\r\nlast");
  await fixture.commit();
  await fixture.write("literal.txt", "\ufeffafter\r\nkeep\r\nlast!");
  const indexBefore = await readFile(join(fixture.repo, ".git", "index"));
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const repository = value(
    await service.discoverRepositories([fixture.uri]),
  )[0]!;
  const document = value(
    await service.getDiff(repository.id, { kind: "working" }),
  );
  const file = document.files.find((f) => f.newPath === "literal.txt")!;
  expect(file).toMatchObject({ additions: 2, deletions: 2, isBinary: false });
  const patch = value(
    await service.getFilePatch(document.snapshotId, file.fileId),
  );
  expect(patch.patchText).toBe(
    "@@ -1,3 +1,3 @@\n-\ufeffbefore\r\n+\ufeffafter\r\n keep\r\n-last\n\\ No newline at end of file\n+last!\n\\ No newline at end of file\n",
  );
  const model = value(parseUnifiedPatch(patch));
  const stream = (side: "old" | "new") =>
    model.hunks
      .flatMap((h) => h.rows)
      .filter((r) => (side === "old" ? r.oldLine !== null : r.newLine !== null))
      .map((r) => r.text + (r.noFinalNewline ? "" : "\n"))
      .join("");
  expect(stream("old")).toBe("\ufeffbefore\r\nkeep\r\nlast");
  expect(stream("new")).toBe("\ufeffafter\r\nkeep\r\nlast!");
  expect(await readFile(join(fixture.repo, ".git", "index"))).toEqual(
    indexBefore,
  );
  await fixture.git(["add", "--", "literal.txt"]);
  const staged = value(
    await service.getDiff(repository.id, { kind: "staged" }),
  );
  const stagedPatch = value(
    await service.getFilePatch(staged.snapshotId, staged.files[0]!.fileId),
  );
  expect(stagedPatch.patchText).toBe(patch.patchText);
  expect(
    value(parseUnifiedPatch(stagedPatch)).hunks.map((h) =>
      h.rows.map((r) => r.text),
    ),
  ).toEqual(model.hunks.map((h) => h.rows.map((r) => r.text)));
  await fixture.write("literal.txt", "later\n");
  expect(
    value(await service.getFilePatch(document.snapshotId, file.fileId)),
  ).toEqual(patch);
  expect(value(parseUnifiedPatch(patch))).toEqual(model);
});
it("parses actual Git added empty deleted binary and rename summaries without phantom lines", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("remove.txt", "gone\n");
  await fixture.write("before.txt", "rename contents\n");
  await fixture.write("binary.dat", new Uint8Array([0, 1, 2]));
  await fixture.commit();
  await fixture.git(["mv", "--", "before.txt", "after.txt"]);
  await fixture.git(["rm", "--", "remove.txt"]);
  await fixture.write("empty.txt", "");
  await fixture.write("added.txt", "new\n");
  await fixture.write("binary.dat", new Uint8Array([0, 3, 4]));
  await fixture.git(["add", "--all"]);
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const repository = value(
    await service.discoverRepositories([fixture.uri]),
  )[0]!;
  const document = value(
    await service.getDiff(repository.id, { kind: "staged" }),
  );
  expect(document.files).toHaveLength(5);
  for (const file of document.files) {
    const patch = value(
      await service.getFilePatch(document.snapshotId, file.fileId),
    );
    const model = value(parseUnifiedPatch(patch));
    if (file.newPath === "added.txt")
      expect(model.hunks[0]!.rows).toMatchObject([
        { kind: "add", oldLine: null, newLine: 1, text: "new" },
      ]);
    else if (file.oldPath === "remove.txt")
      expect(model.hunks[0]!.rows).toMatchObject([
        { kind: "delete", oldLine: 1, newLine: null, text: "gone" },
      ]);
    else {
      expect(model.hunks).toEqual([]);
      expect(patch.patchText).toBe("");
    }
  }
  expect(document.files.find((f) => f.newPath === "after.txt")).toMatchObject({
    status: "renamed",
    oldPath: "before.txt",
    additions: 0,
    deletions: 0,
  });
  expect(document.files.find((f) => f.newPath === "binary.dat")?.isBinary).toBe(
    true,
  );
});
it.each(["commit", "range", "branch", "untracked"] as const)(
  "accepts actual %s producer source coordinates",
  async (kind) => {
    const fixture = await createScopeFixture();
    roots.push(fixture.root);
    await fixture.write("source.txt", "root\n");
    const rootOid = await fixture.commit();
    await fixture.git(["branch", "base-review"]);
    await fixture.write("source.txt", "changed\n");
    const headOid = await fixture.commit();
    const service = new GitServiceImpl({
      isWorkspaceTrusted: () => true,
      runner: new ProcessGitRunner({ env: fixture.env }),
    });
    const repository = value(
      await service.discoverRepositories([fixture.uri]),
    )[0]!;
    if (kind === "untracked") await fixture.write("untracked.txt", "loose");
    const scope: import("../../../src/shared/git").ReviewScope =
      kind === "commit"
        ? { kind, commitOid: rootOid as import("../../../src/shared/git").Oid }
        : kind === "range"
          ? {
              kind,
              startOid: rootOid as import("../../../src/shared/git").Oid,
              endOid: headOid as import("../../../src/shared/git").Oid,
            }
          : kind === "branch"
            ? { kind, baseRef: "base-review", headRef: "main" }
            : { kind: "working" };
    const document = value(
      await service.getDiff(repository.id, scope, { includeUntracked: true }),
    );
    expect(document.files).toHaveLength(1);
    const file = document.files[0]!;
    const model = value(
      parseUnifiedPatch(
        value(await service.getFilePatch(document.snapshotId, file.fileId)),
      ),
    );
    if (kind === "untracked") {
      expect(file.status).toBe("untracked");
      expect(model.hunks[0]!.rows).toMatchObject([
        {
          kind: "add",
          oldLine: null,
          newLine: 1,
          text: "loose",
          noFinalNewline: true,
        },
      ]);
    } else if (kind === "commit")
      expect(model.hunks[0]!.rows).toMatchObject([
        { kind: "add", oldLine: null, newLine: 1, text: "root" },
      ]);
    else
      expect(model.hunks[0]!.rows).toMatchObject([
        { kind: "delete", oldLine: 1, newLine: null, text: "root" },
        { kind: "add", oldLine: null, newLine: 1, text: "changed" },
      ]);
  },
);
