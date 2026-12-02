import { afterEach, expect, it } from "vitest";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner } from "../../../src/git/runner";
import type { Oid, RepositoryId, ReviewScope } from "../../../src/shared/git";
import type { DiffDocument } from "../../../src/shared/diff";
import {
  createScopeFixture,
  value,
  type ScopeFixture,
} from "../../fixtures/git-scopes";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});

async function setup() {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  expect(repository).toBeDefined();
  return { fixture, service, repositoryId: repository!.id };
}

function paths(document: DiffDocument) {
  return document.files.map((file) => file.newPath ?? file.oldPath).sort();
}

async function content(
  service: GitServiceImpl,
  document: DiffDocument,
  path: string,
  side: "old" | "new",
) {
  const file = document.files.find(
    (entry) => (entry.newPath ?? entry.oldPath) === path,
  );
  expect(file, path).toBeDefined();
  return value(
    await service.getFileContent(document.snapshotId, file!.fileId, side),
  ).content;
}

async function diff(
  service: GitServiceImpl,
  repositoryId: RepositoryId,
  scope: ReviewScope,
) {
  return value(await service.getDiff(repositoryId, scope));
}

async function commitFile(fixture: ScopeFixture, text: string) {
  await fixture.write("tracked.txt", text);
  return (await fixture.commit()) as Oid;
}

it("keeps index-only, worktree-only and mixed changes on their exact scope sides", async () => {
  const { fixture, service, repositoryId } = await setup();
  await commitFile(fixture, "base\n");
  await fixture.write("tracked.txt", "index\n");
  await fixture.write("staged-only.txt", "staged only\n");
  await fixture.git(["add", "--", "tracked.txt", "staged-only.txt"]);
  await fixture.write("tracked.txt", "worktree\n");
  await fixture.write("untracked.txt", "untracked only\n");
  await fixture.write(".gitignore", "ignored.txt\n");
  await fixture.write("ignored.txt", "must not appear\n");
  await fixture.write(".selfreview/review.json", '{"threads":[]}\n');
  await fixture.write(
    ".selfreview/review.json.00000000-0000-4000-8000-000000000001.tmp",
    "pending write\n",
  );
  await fixture.write(
    ".selfreview/review.json.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.tmp",
    "User file, not a UUID temp\n",
  );
  await fixture.write(".selfreview/comments.json", '{"threads":[]}\n');
  await fixture.write(".selfreview/review.lock", "lock\n");
  await fixture.write(
    ".selfreview/sessions/00000000-0000-4000-8000-000000000001.json",
    '{"threads":[]}\n',
  );
  await fixture.write(".selfreview/recovery/session.json", '{"threads":[]}\n');
  await fixture.write(".selfreview/recovery/session.previous", "old review\n");
  await fixture.write(".selfreview/review-rules.md", "Review rules\n");
  await fixture.write("elsewhere/review.json", "User data\n");
  const indexBefore = await readFile(join(fixture.repo, ".git", "index"));
  const staged = await diff(service, repositoryId, { kind: "staged" });
  const working = await diff(service, repositoryId, { kind: "working" });
  expect(paths(staged)).toEqual(["staged-only.txt", "tracked.txt"]);
  expect(paths(working)).toEqual([
    ".gitignore",
    ".selfreview/review-rules.md",
    ".selfreview/review.json.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.tmp",
    "elsewhere/review.json",
    "tracked.txt",
    "untracked.txt",
  ]);
  expect(await content(service, staged, "tracked.txt", "old")).toBe("base\n");
  expect(await content(service, staged, "tracked.txt", "new")).toBe("index\n");
  expect(await content(service, working, "tracked.txt", "old")).toBe("index\n");
  expect(await content(service, working, "tracked.txt", "new")).toBe(
    "worktree\n",
  );
  expect(
    working.files.find((file) => file.newPath === "untracked.txt")?.status,
  ).toBe("untracked");
  expect(
    value(
      await service.getDiff(
        repositoryId,
        { kind: "working" },
        { includeUntracked: false },
      ),
    ).files.map((file) => file.newPath),
  ).toEqual(["tracked.txt"]);
  expect(await readFile(join(fixture.repo, ".git", "index"))).toEqual(
    indexBefore,
  );
  expect(await fixture.git(["show", ":tracked.txt"])).toBe("index");
  expect(await readFile(join(fixture.repo, "tracked.txt"), "utf8")).toBe(
    "worktree\n",
  );
}, 15_000);

it("reports a tracked file replaced by a directory when untracked files are excluded", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("replaced", "tracked bytes\n");
  await fixture.commit();
  await rm(join(fixture.repo, "replaced"));
  await fixture.write("replaced/untracked.txt", "directory child\n");
  expect(await fixture.git(["diff", "--name-status"])).toBe("D\treplaced");
  const document = value(
    await service.getDiff(
      repositoryId,
      { kind: "working" },
      { includeUntracked: false },
    ),
  );
  expect(document.files).toHaveLength(1);
  expect(document.files[0]).toMatchObject({
    oldPath: "replaced",
    status: "deleted",
    additions: 0,
    deletions: 1,
  });
  expect(document.files[0]!.newPath).toBeUndefined();
  expect(await content(service, document, "replaced", "old")).toBe(
    "tracked bytes\n",
  );
});

it("uses an empty-tree comparison for staged additions on an unborn branch", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("new.txt", "first\n");
  await fixture.git(["add", "--", "new.txt"]);
  const resolved = value(
    await service.resolveScope(repositoryId, { kind: "staged" }),
  );
  expect(resolved).toMatchObject({ baseOid: null, headOid: null });
  const staged = await diff(service, repositoryId, { kind: "staged" });
  expect(staged.headOid).toBeUndefined();
  expect(staged.files).toHaveLength(1);
  expect(staged.files[0]).toMatchObject({
    status: "added",
    newPath: "new.txt",
    additions: 1,
    deletions: 0,
  });
  expect(await content(service, staged, "new.txt", "new")).toBe("first\n");
  expect(
    await service.getFileContent(
      staged.snapshotId,
      staged.files[0]!.fileId,
      "old",
    ),
  ).toMatchObject({
    ok: false,
    error: { code: "notFound", messageKey: "git.sideMissing" },
  });
});

it("resolves a root commit without inventing a parent commit OID", async () => {
  const { fixture, service, repositoryId } = await setup();
  const root = await commitFile(fixture, "root\n");
  expect(
    value(
      await service.resolveScope(repositoryId, {
        kind: "commit",
        commitOid: root,
      }),
    ),
  ).toMatchObject({ baseOid: null, headOid: root });
  const document = await diff(service, repositoryId, {
    kind: "commit",
    commitOid: root,
  });
  expect(paths(document)).toEqual(["tracked.txt"]);
  expect(document.files[0]).toMatchObject({
    status: "added",
    additions: 1,
    deletions: 0,
  });
  expect(await content(service, document, "tracked.txt", "new")).toBe("root\n");
});

it("compares a selected commit to its first parent independently of current HEAD", async () => {
  const { fixture, service, repositoryId } = await setup();
  const root = await commitFile(fixture, "root\n");
  const selected = await commitFile(fixture, "selected\n");
  await commitFile(fixture, "later\n");
  const scope = { kind: "commit", commitOid: selected } as const;
  expect(value(await service.resolveScope(repositoryId, scope))).toMatchObject({
    baseOid: root,
    headOid: selected,
  });
  const document = await diff(service, repositoryId, scope);
  expect(await content(service, document, "tracked.txt", "old")).toBe("root\n");
  expect(await content(service, document, "tracked.txt", "new")).toBe(
    "selected\n",
  );
});

it("compares explicit range endpoints and preserves reversed-range direction", async () => {
  const { fixture, service, repositoryId } = await setup();
  const start = await commitFile(fixture, "before\n");
  const end = await commitFile(fixture, "after\n");
  const forward = await diff(service, repositoryId, {
    kind: "range",
    startOid: start,
    endOid: end,
  });
  const reverse = await diff(service, repositoryId, {
    kind: "range",
    startOid: end,
    endOid: start,
  });
  expect(await content(service, forward, "tracked.txt", "old")).toBe(
    "before\n",
  );
  expect(await content(service, forward, "tracked.txt", "new")).toBe("after\n");
  expect(await content(service, reverse, "tracked.txt", "old")).toBe("after\n");
  expect(await content(service, reverse, "tracked.txt", "new")).toBe(
    "before\n",
  );
}, 15_000);

it("produces an empty successful diff for an empty commit rather than a Git error", async () => {
  const { fixture, service, repositoryId } = await setup();
  await commitFile(fixture, "unchanged\n");
  await fixture.git(["commit", "--allow-empty", "-m", "test: empty"]);
  const oid = (await fixture.git(["rev-parse", "HEAD"])) as Oid;
  expect(
    paths(
      await diff(service, repositoryId, { kind: "commit", commitOid: oid }),
    ),
  ).toEqual([]);
});

it("uses merge-base to head for branch scope rather than base tip to head", async () => {
  const { fixture, service, repositoryId } = await setup();
  const root = await commitFile(fixture, "root\n");
  await fixture.git(["checkout", "-b", "topic/review"]);
  await fixture.write("topic.txt", "topic\n");
  const topic = await fixture.commit();
  await fixture.git(["checkout", "main"]);
  await fixture.write("main-only.txt", "base branch changed\n");
  await fixture.commit();
  const scope = {
    kind: "branch",
    baseRef: "main",
    headRef: "topic/review",
  } as const;
  expect(value(await service.resolveScope(repositoryId, scope))).toMatchObject({
    baseOid: root,
    headOid: topic,
    mergeBaseOid: root,
  });
  expect(paths(await diff(service, repositoryId, scope))).toEqual([
    "topic.txt",
  ]);
}, 15_000);

it("returns a typed failure for disconnected branch histories", async () => {
  const { fixture, service, repositoryId } = await setup();
  await commitFile(fixture, "first history\n");
  await fixture.git(["checkout", "--orphan", "disconnected"]);
  await fixture.git(["rm", "-rf", "--", "."]);
  await fixture.write("other.txt", "other history\n");
  await fixture.commit();
  const result = await service.getDiff(repositoryId, {
    kind: "branch",
    baseRef: "main",
    headRef: "disconnected",
  });
  expect(result).toMatchObject({ ok: false });
  if (!result.ok)
    expect(["gitFailure", "notFound", "invalidInput"]).toContain(
      result.error.code,
    );
});

it("retains literal Unicode, spaces and leading-dash names in rename and untracked records", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("old name \u96ea.txt", "one\ntwo\nthree\nfour\nfive\n");
  await fixture.commit();
  await fixture.git(["mv", "--", "old name \u96ea.txt", "-renamed \u96ea.txt"]);
  await fixture.write(
    "-renamed \u96ea.txt",
    "one\ntwo\nthree\nfour\nfive\nsix\n",
  );
  await fixture.git(["add", "--", "-renamed \u96ea.txt"]);
  const document = await diff(service, repositoryId, { kind: "staged" });
  expect(document.files).toHaveLength(1);
  expect(document.files[0]).toMatchObject({
    status: "renamed",
    oldPath: "old name \u96ea.txt",
    newPath: "-renamed \u96ea.txt",
    additions: 1,
    deletions: 0,
  });
  expect(await content(service, document, "-renamed \u96ea.txt", "old")).toBe(
    "one\ntwo\nthree\nfour\nfive\n",
  );
  expect(await content(service, document, "-renamed \u96ea.txt", "new")).toBe(
    "one\ntwo\nthree\nfour\nfive\nsix\n",
  );
  const patch = value(
    await service.getFilePatch(document.snapshotId, document.files[0]!.fileId),
  );
  expect(patch.oldPath).toBe("old name \u96ea.txt");
  expect(patch.newPath).toBe("-renamed \u96ea.txt");
  expect(patch.patchText).toContain("+six");
  expect(patch.oldBlobOid).toBe(
    await fixture.git(["rev-parse", "HEAD:old name \u96ea.txt"]),
  );
  await fixture.write("-untracked space \u96ea.txt", "literal\n");
  const working = await diff(service, repositoryId, { kind: "working" });
  expect(paths(working)).toEqual(["-untracked space \u96ea.txt"]);
  expect(
    await content(service, working, "-untracked space \u96ea.txt", "new"),
  ).toBe("literal\n");
}, 15_000);

it("does not silently convert unresolved or option-looking refs into an empty success", async () => {
  const { fixture, service, repositoryId } = await setup();
  await commitFile(fixture, "base\n");
  for (const baseRef of [
    "missing-ref",
    "--help",
    "main\u0000injected",
    "main\nother",
  ]) {
    const result = await service.resolveScope(repositoryId, {
      kind: "branch",
      baseRef,
      headRef: "main",
    });
    expect(result, JSON.stringify(baseRef)).toMatchObject({ ok: false });
    if (!result.ok)
      expect(["invalidInput", "notFound"]).toContain(result.error.code);
  }
});

it("uses the first parent of a real merge rather than its second parent or combined diff", async () => {
  const { fixture, service, repositoryId } = await setup();
  await commitFile(fixture, "base\n");
  await fixture.git(["checkout", "-b", "topic"]);
  await fixture.write("topic.txt", "topic\n");
  await fixture.commit();
  await fixture.git(["checkout", "main"]);
  await fixture.write("main-only.txt", "main\n");
  const firstParent = await fixture.commit();
  await fixture.git(["merge", "--no-ff", "--no-edit", "topic"]);
  const merge = (await fixture.git(["rev-parse", "HEAD"])) as Oid;
  const scope = { kind: "commit", commitOid: merge } as const;
  expect(value(await service.resolveScope(repositoryId, scope))).toMatchObject({
    baseOid: firstParent,
    headOid: merge,
  });
  expect(paths(await diff(service, repositoryId, scope))).toEqual([
    "topic.txt",
  ]);
}, 15_000);

it("requires actual full commit OIDs for commit and range endpoints", async () => {
  const { fixture, service, repositoryId } = await setup();
  const head = await commitFile(fixture, "base\n");
  const blob = await fixture.git(["rev-parse", "HEAD:tracked.txt"]);
  const tree = await fixture.git(["rev-parse", "HEAD^{tree}"]);
  for (const invalid of [
    "HEAD",
    head.slice(0, 10),
    "f".repeat(39),
    "g".repeat(40),
    blob,
    tree,
  ]) {
    for (const scope of [
      { kind: "commit", commitOid: invalid as Oid },
      { kind: "range", startOid: head, endOid: invalid as Oid },
      { kind: "range", startOid: invalid as Oid, endOid: head },
    ] satisfies ReviewScope[]) {
      const result = await service.resolveScope(repositoryId, scope);
      expect(result, JSON.stringify(scope)).toMatchObject({ ok: false });
      if (!result.ok)
        expect(["invalidInput", "notFound"]).toContain(result.error.code);
    }
  }
});

it("keeps canonical captured bytes and underlying fingerprint stable when ignoring whitespace", async () => {
  const { fixture, service, repositoryId } = await setup();
  await commitFile(fixture, "const value = 1;\n");
  await fixture.write("tracked.txt", "const value  =  1;\n");
  const normal = await diff(service, repositoryId, { kind: "working" });
  const presentation = value(
    await service.getDiff(
      repositoryId,
      { kind: "working" },
      { ignoreWhitespace: true },
    ),
  );
  expect(normal.files[0]).toMatchObject({ additions: 1, deletions: 1 });
  expect(presentation.files).toHaveLength(1);
  expect(presentation.files[0]).toMatchObject({ additions: 0, deletions: 0 });
  expect(presentation.freshnessFingerprint).toBe(normal.freshnessFingerprint);
  expect(await content(service, presentation, "tracked.txt", "new")).toBe(
    "const value  =  1;\n",
  );
  expect(
    value(
      await service.getFilePatch(
        presentation.snapshotId,
        presentation.files[0]!.fileId,
      ),
    ).patchText,
  ).toBe("");
}, 15_000);
