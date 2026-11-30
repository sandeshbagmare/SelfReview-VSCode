import { afterEach, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner } from "../../../src/git/runner";
import { createScopeFixture, value } from "../../fixtures/git-scopes";
import type { Oid } from "../../../src/shared/git";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});

async function trackedGitlink() {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const child = await createScopeFixture();
  roots.push(child.root);
  await child.write("child.txt", "child baseline\n");
  const oid = await child.commit();
  const submodule = join(fixture.repo, "submodule");
  await child.git(["worktree", "add", "--detach", submodule, oid]);
  await fixture.git([
    "update-index",
    "--add",
    "--cacheinfo",
    `160000,${oid},submodule`,
  ]);
  await fixture.git(["commit", "-m", "test: gitlink fixture"]);
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  return {
    fixture,
    child,
    oid,
    submodule,
    service,
    repositoryId: repository!.id,
  };
}

it("never reports a dirty tracked gitlink at the same nested HEAD as clean", async () => {
  const { fixture, child, oid, submodule, service, repositoryId } =
    await trackedGitlink();
  await writeFile(join(submodule, "child.txt"), "private dirty child bytes\n");
  expect(await child.git(["rev-parse", "HEAD"], submodule)).toBe(oid);
  expect(await fixture.git(["diff", "--name-status", "--", "submodule"])).toBe(
    "M\tsubmodule",
  );
  expect(await fixture.git(["diff", "--", "submodule"])).toContain(
    `${oid}-dirty`,
  );
  const result = await service.getDiff(
    repositoryId,
    { kind: "working" },
    { includeUntracked: false },
  );
  if (!result.ok) {
    expect(result.error.code).toBe("notAllowed");
    return;
  }
  expect(result.value.files).toHaveLength(1);
  expect(result.value.files[0]).toMatchObject({
    oldPath: "submodule",
    newPath: "submodule",
    status: "modified",
  });
  expect(
    await service.getFileContent(
      result.value.snapshotId,
      result.value.files[0]!.fileId,
      "new",
    ),
  ).toMatchObject({ ok: false, error: { code: "notAllowed" } });
}, 15_000);

it("reports a missing initialized tracked gitlink as a deletion", async () => {
  const { fixture, submodule, service, repositoryId } = await trackedGitlink();
  await rename(submodule, join(fixture.root, "moved-submodule"));
  expect(await fixture.git(["diff", "--name-status", "--", "submodule"])).toBe(
    "D\tsubmodule",
  );
  const document = value(
    await service.getDiff(
      repositoryId,
      { kind: "working" },
      { includeUntracked: false },
    ),
  );
  expect(document.files).toHaveLength(1);
  expect(document.files[0]).toMatchObject({
    oldPath: "submodule",
    status: "deleted",
  });
  expect(
    await service.getFileContent(
      document.snapshotId,
      document.files[0]!.fileId,
      "old",
    ),
  ).toMatchObject({ ok: false, error: { code: "notAllowed" } });
}, 15_000);

it("supports repository roots containing the platform's Git alternate-list delimiter", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("tracked.txt", "base\n");
  await fixture.commit();
  const repo = join(
    fixture.root,
    process.platform === "win32" ? "repo;semicolon" : "repo:colon",
  );
  await rename(fixture.repo, repo);
  await writeFile(join(repo, "tracked.txt"), "changed\n");
  expect(
    await fixture.git(["diff", "--name-status", "--", "tracked.txt"], repo),
  ).toBe("M\ttracked.txt");
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(
    await service.discoverRepositories([pathToFileURL(repo).href]),
  );
  const document = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  expect(document.files).toHaveLength(1);
  expect(
    value(
      await service.getFileContent(
        document.snapshotId,
        document.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("changed\n");
}, 15_000);

async function directoryContents(
  root: string,
  prefix = "",
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const entry of await readdir(join(root, prefix), {
    withFileTypes: true,
  })) {
    const path = join(prefix, entry.name);
    if (entry.isDirectory())
      Object.assign(result, await directoryContents(root, path));
    else if (entry.isFile())
      result[path] = createHash("sha256")
        .update(await readFile(join(root, path)))
        .digest("hex");
  }
  return result;
}

it("captures split-index working changes without changing source index or object contents", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("tracked.txt", "committed\n");
  await fixture.commit();
  await fixture.write("tracked.txt", "index\n");
  await fixture.git(["add", "--", "tracked.txt"]);
  await fixture.git(["update-index", "--split-index"]);
  await fixture.write("tracked.txt", "worktree\n");
  const before = await directoryContents(join(fixture.repo, ".git"));
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const document = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  const file = document.files[0]!;
  expect(
    value(await service.getFileContent(document.snapshotId, file.fileId, "old"))
      .content,
  ).toBe("index\n");
  expect(
    value(await service.getFileContent(document.snapshotId, file.fileId, "new"))
      .content,
  ).toBe("worktree\n");
  expect(await directoryContents(join(fixture.repo, ".git"))).toEqual(before);
});

it("uses each linked worktree's own index and captured file identity", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("tracked.txt", "base\n");
  await fixture.commit();
  const linked = join(fixture.root, "linked");
  await fixture.git(["worktree", "add", "-b", "linked-review", linked, "HEAD"]);
  await fixture.write("tracked.txt", "main index\n");
  await fixture.git(["add", "--", "tracked.txt"]);
  await fixture.write("tracked.txt", "main worktree\n");
  await writeFile(join(linked, "tracked.txt"), "linked index\n");
  await fixture.git(["add", "--", "tracked.txt"], linked);
  await writeFile(join(linked, "tracked.txt"), "linked worktree\n");
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const repositories = value(
    await service.discoverRepositories([
      fixture.uri,
      pathToFileURL(linked).href,
    ]),
  );
  for (const [branch, oldContent, newContent] of [
    ["main", "main index\n", "main worktree\n"],
    ["linked-review", "linked index\n", "linked worktree\n"],
  ]) {
    const repository = repositories.find(
      (entry) => entry.branchName === branch,
    )!;
    const document = value(
      await service.getDiff(repository.id, { kind: "working" }),
    );
    expect(document.repositoryId).toBe(repository.id);
    expect(
      value(
        await service.getFileContent(
          document.snapshotId,
          document.files[0]!.fileId,
          "old",
        ),
      ).content,
    ).toBe(oldContent);
    expect(
      value(
        await service.getFileContent(
          document.snapshotId,
          document.files[0]!.fileId,
          "new",
        ),
      ).content,
    ).toBe(newContent);
  }
}, 15_000);

it("reports a tracked gitlink's changed checked-out commit without recursing into its files", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const child = await createScopeFixture();
  roots.push(child.root);
  await child.write("child.txt", "child before\n");
  const oldOid = await child.commit();
  await child.write("child.txt", "child after\n");
  const newOid = await child.commit();
  const submodule = join(fixture.repo, "submodule");
  await child.git(["worktree", "add", "--detach", submodule, oldOid]);
  await fixture.git([
    "update-index",
    "--add",
    "--cacheinfo",
    `160000,${oldOid},submodule`,
  ]);
  await fixture.git(["commit", "-m", "test: gitlink base"]);
  await child.git(["checkout", "--detach", newOid], submodule);
  expect(await fixture.git(["diff", "--name-only"])).toBe("submodule");
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const document = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  expect(document.files).toHaveLength(1);
  expect(document.files[0]).toMatchObject({
    oldPath: "submodule",
    newPath: "submodule",
    status: "modified",
  });
  expect(
    document.files.some((file) => file.newPath?.includes("child.txt")),
  ).toBe(false);
  expect(
    await service.getFileContent(
      document.snapshotId,
      document.files[0]!.fileId,
      "new",
    ),
  ).toMatchObject({ ok: false, error: { code: "notAllowed" } });
}, 15_000);

it("handles root and unborn staged scopes with SHA-256 object-format empty trees", async () => {
  const fixture = await createScopeFixture("sha256");
  roots.push(fixture.root);
  await fixture.write("first.txt", "first\n");
  await fixture.git(["add", "--", "first.txt"]);
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const unborn = value(
    await service.getDiff(repository!.id, { kind: "staged" }),
  );
  expect(unborn.files[0]).toMatchObject({
    newPath: "first.txt",
    status: "added",
    additions: 1,
  });
  const oid = (await fixture.commit()) as Oid;
  expect(oid).toMatch(/^[0-9a-f]{64}$/);
  const root = value(
    await service.getDiff(repository!.id, { kind: "commit", commitOid: oid }),
  );
  expect(root.files[0]).toMatchObject({
    newPath: "first.txt",
    status: "added",
    additions: 1,
  });
});

it("isolates equal file paths across two independent selected repositories", async () => {
  const first = await createScopeFixture();
  roots.push(first.root);
  const second = await createScopeFixture();
  roots.push(second.root);
  await first.write("same.txt", "first base\n");
  await first.commit();
  await second.write("same.txt", "second base\n");
  await second.commit();
  await first.write("same.txt", "first changed\n");
  await second.write("same.txt", "second changed\n");
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: first.env }),
  });
  const repositories = value(
    await service.discoverRepositories([first.uri, second.uri]),
  );
  const firstUri = pathToFileURL(await realpath(first.repo)).href;
  const secondUri = pathToFileURL(await realpath(second.repo)).href;
  const firstId = repositories.find(
    (repository) => repository.rootUri === firstUri,
  )!.id;
  const secondId = repositories.find(
    (repository) => repository.rootUri === secondUri,
  )!.id;
  const firstDiff = value(await service.getDiff(firstId, { kind: "working" }));
  const secondDiff = value(
    await service.getDiff(secondId, { kind: "working" }),
  );
  expect(firstDiff.repositoryId).toBe(firstId);
  expect(secondDiff.repositoryId).toBe(secondId);
  expect(
    value(
      await service.getFileContent(
        firstDiff.snapshotId,
        firstDiff.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("first changed\n");
  expect(
    value(
      await service.getFileContent(
        secondDiff.snapshotId,
        secondDiff.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("second changed\n");
  expect(
    await service.getFileContent(
      firstDiff.snapshotId,
      secondDiff.files[0]!.fileId,
      "new",
    ),
  ).toMatchObject({ ok: false, error: { code: "notFound" } });
}, 15_000);
