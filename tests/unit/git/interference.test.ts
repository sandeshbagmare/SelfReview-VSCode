import { afterEach, expect, it } from "vitest";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner, type GitRunner } from "../../../src/git/runner";
import { createScopeFixture, value } from "../../fixtures/git-scopes";
import type { Oid, SnapshotId } from "../../../src/shared/git";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});

it.each(["worktree", "index", "config", "attributes"] as const)(
  "rejects %s interference during capture and preserves the previous snapshot",
  async (kind) => {
    const fixture = await createScopeFixture();
    roots.push(fixture.root);
    await fixture.write("tracked.txt", "base\n");
    await fixture.commit();
    await fixture.write("tracked.txt", "captured\n");
    const real = new ProcessGitRunner({ env: fixture.env });
    let armed = false;
    const runner: GitRunner = {
      run: async (request) => {
        const result = await real.run(request);
        if (armed && request.capture && request.command === "write-tree") {
          armed = false;
          if (kind === "worktree")
            await fixture.write("tracked.txt", "external edit\n");
          if (kind === "index") {
            await fixture.write("concurrent.txt", "external staged\n");
            await fixture.git(["add", "--", "concurrent.txt"]);
          }
          if (kind === "config")
            await fixture.git(["config", "review.interference", "changed"]);
          if (kind === "attributes")
            await writeFile(
              join(fixture.repo, ".git", "info", "attributes"),
              "tracked.txt -text\n",
            );
        }
        return result;
      },
    };
    const service = new GitServiceImpl({
      isWorkspaceTrusted: () => true,
      runner,
    });
    const [repository] = value(
      await service.discoverRepositories([fixture.uri]),
    );
    const retained = value(
      await service.getDiff(repository!.id, { kind: "working" }),
    );
    armed = true;
    const result = await service.getDiff(repository!.id, { kind: "working" });
    expect(armed).toBe(false);
    expect(result).toMatchObject({
      ok: false,
      error: { code: "staleSnapshot" },
    });
    expect(
      value(
        await service.getFileContent(
          retained.snapshotId,
          retained.files[0]!.fileId,
          "new",
        ),
      ).content,
    ).toBe("captured\n");
    if (kind === "index")
      expect(await fixture.git(["show", ":concurrent.txt"])).toBe(
        "external staged",
      );
  },
  15_000,
);

it("detects a selected branch ref moving while resolving its merge base", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("tracked.txt", "base\n");
  const root = await fixture.commit();
  await fixture.git(["branch", "topic", root]);
  await fixture.write("tracked.txt", "new main\n");
  const main = await fixture.commit();
  const real = new ProcessGitRunner({ env: fixture.env });
  let moved = false;
  const runner: GitRunner = {
    run: async (request) => {
      const result = await real.run(request);
      if (request.command === "merge-base") {
        await fixture.git(["update-ref", "refs/heads/topic", main]);
        moved = true;
      }
      return result;
    },
  };
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner,
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  expect(
    await service.getDiff(repository!.id, {
      kind: "branch",
      baseRef: "main",
      headRef: "topic",
    }),
  ).toMatchObject({ ok: false, error: { code: "staleSnapshot" } });
  expect(moved).toBe(true);
});

it("rejects HEAD moving between staged endpoint resolution and capture", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("file.txt", "old\n");
  const before = await fixture.commit();
  await fixture.write("file.txt", "new\n");
  const after = await fixture.commit();
  await fixture.git(["update-ref", "refs/heads/main", before]);
  const real = new ProcessGitRunner({ env: fixture.env });
  let armed = false;
  let moved = false;
  const runner: GitRunner = {
    run: async (request) => {
      const result = await real.run(request);
      if (
        armed &&
        !moved &&
        request.command === "rev-parse" &&
        request.args?.includes("HEAD^{commit}")
      ) {
        moved = true;
        await fixture.git(["update-ref", "refs/heads/main", after]);
      }
      return result;
    },
  };
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner,
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  armed = true;
  const result = await service.getDiff(repository!.id, { kind: "staged" });
  expect(moved).toBe(true);
  expect(await fixture.git(["diff", "--cached", "--name-only"])).toBe("");
  expect(result).toMatchObject({ ok: false });
  if (!result.ok)
    expect(["staleSnapshot", "conflict"]).toContain(result.error.code);
});

it("rejects effective global attributes changing during native capture", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const attributes = join(fixture.root, "global-attributes");
  await writeFile(attributes, "file.txt text eol=lf\n");
  await fixture.git(["config", "core.attributesFile", attributes]);
  await fixture.write("file.txt", "old\n");
  await fixture.commit();
  await fixture.write("file.txt", "new\r\n");
  const real = new ProcessGitRunner({ env: fixture.env });
  let armed = false;
  let moved = false;
  const runner: GitRunner = {
    run: async (request) => {
      const result = await real.run(request);
      if (armed && !moved && request.command === "write-tree") {
        moved = true;
        await writeFile(attributes, "file.txt -text\n");
      }
      return result;
    },
  };
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner,
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const retained = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  expect(
    value(
      await service.getFileContent(
        retained.snapshotId,
        retained.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("new\n");
  armed = true;
  const result = await service.getDiff(repository!.id, { kind: "working" });
  expect(moved).toBe(true);
  expect(result).toMatchObject({ ok: false });
  if (!result.ok)
    expect(["staleSnapshot", "conflict"]).toContain(result.error.code);
  expect(
    value(
      await service.getFileContent(
        retained.snapshotId,
        retained.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("new\n");
}, 15_000);

it("rejects host trust revoked during capture without publishing a new snapshot", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("file.txt", "base\n");
  await fixture.commit();
  await fixture.write("file.txt", "before revoke\n");
  const real = new ProcessGitRunner({ env: fixture.env });
  let trusted = true;
  let armed = false;
  let revoked = false;
  const identifiers: string[] = [];
  const runner: GitRunner = {
    run: async (request) => {
      const result = await real.run(request);
      if (armed && !revoked && request.command === "write-tree") {
        revoked = true;
        trusted = false;
      }
      return result;
    },
  };
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => trusted,
    runner,
    createId: () => {
      const id = `trust-snapshot-${identifiers.length + 1}`;
      identifiers.push(id);
      return id;
    },
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const retained = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  const previousIds = identifiers.length;
  await fixture.write("file.txt", "after revoke\n");
  armed = true;
  const result = await service.getDiff(repository!.id, { kind: "working" });
  trusted = true;
  expect(revoked).toBe(true);
  expect(result).toMatchObject({ ok: false, error: { code: "notAllowed" } });
  expect(
    value(
      await service.getFileContent(
        retained.snapshotId,
        retained.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("before revoke\n");
  for (const id of identifiers.slice(previousIds)) {
    expect(
      await service.getFilePatch(id as SnapshotId, retained.files[0]!.fileId),
    ).toMatchObject({ ok: false, error: { code: "staleSnapshot" } });
  }
}, 15_000);

it("changes freshness when stable effective attributes change presentation without changing canonical bytes", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const attributes = join(fixture.root, "global-attributes");
  await writeFile(attributes, "file.txt text eol=lf\n");
  await fixture.git(["config", "core.attributesFile", attributes]);
  await fixture.write("file.txt", "base\n");
  await fixture.commit();
  await fixture.write("file.txt", "changed\n");
  const index = await readFile(join(fixture.repo, ".git", "index"));
  const config = await readFile(join(fixture.repo, ".git", "config"));
  const raw = await readFile(join(fixture.repo, "file.txt"));
  const canonicalOid = await fixture.git([
    "hash-object",
    "--path=file.txt",
    "--",
    "file.txt",
  ]);
  expect(await fixture.git(["diff", "--numstat", "--", "file.txt"])).toBe(
    "1\t1\tfile.txt",
  );
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const before = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  expect(before.files[0]).toMatchObject({ isBinary: false });
  await writeFile(attributes, "file.txt text eol=lf -diff\n");
  expect(await fixture.git(["diff", "--numstat", "--", "file.txt"])).toBe(
    "-\t-\tfile.txt",
  );
  expect(
    await fixture.git(["hash-object", "--path=file.txt", "--", "file.txt"]),
  ).toBe(canonicalOid);
  const after = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  expect(after.files[0]).toMatchObject({ isBinary: true });
  expect(await readFile(join(fixture.repo, ".git", "index"))).toEqual(index);
  expect(await readFile(join(fixture.repo, ".git", "config"))).toEqual(config);
  expect(await readFile(join(fixture.repo, "file.txt"))).toEqual(raw);
  expect(after.freshnessFingerprint).not.toBe(before.freshnessFingerprint);
  expect(
    value(
      await service.getFileContent(
        before.snapshotId,
        before.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("changed\n");
}, 15_000);

it("rejects unmerged working and staged captures while allowing immutable committed reads", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("conflict.txt", "base\n");
  const base = (await fixture.commit()) as Oid;
  await fixture.git(["checkout", "-b", "topic"]);
  await fixture.write("conflict.txt", "topic\n");
  await fixture.commit();
  await fixture.git(["checkout", "main"]);
  await fixture.write("conflict.txt", "main\n");
  await fixture.commit();
  await expect(fixture.git(["merge", "topic"])).rejects.toThrow();
  expect(await fixture.git(["ls-files", "--unmerged"])).toContain(
    "conflict.txt",
  );
  const indexBefore = await readFile(join(fixture.repo, ".git", "index"));
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  expect(repository!.repositoryState).toBe("merging");
  for (const kind of ["working", "staged"] as const)
    expect(await service.getDiff(repository!.id, { kind })).toMatchObject({
      ok: false,
      error: { code: "gitFailure" },
    });
  const committed = value(
    await service.getDiff(repository!.id, { kind: "commit", commitOid: base }),
  );
  expect(committed.files[0]).toMatchObject({
    newPath: "conflict.txt",
    status: "added",
  });
  expect(await readFile(join(fixture.repo, ".git", "index"))).toEqual(
    indexBefore,
  );
}, 15_000);
