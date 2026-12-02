import { afterEach, expect, it } from "vitest";
import { mkdir, realpath, rm } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner, type GitRunner } from "../../../src/git/runner";
import { createScopeFixture, value } from "../../fixtures/git-scopes";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});

it("keeps identity stable on rediscovery while refreshing public HEAD metadata", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("tracked.txt", "first\n");
  const firstOid = await fixture.commit();
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [first] = value(await service.discoverRepositories([fixture.uri]));
  expect(first!.headOid).toBe(firstOid);
  await fixture.write("tracked.txt", "second\n");
  const nextOid = await fixture.commit();
  const [next] = value(await service.discoverRepositories([fixture.uri]));
  expect(next!.id).toBe(first!.id);
  expect(next!.headOid).toBe(nextOid);
  expect(value(await service.getRepository(first!.id))).toEqual(next);
}, 15_000);

it("rejects 65 owned workspace folders before launching repository discovery", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const folders = Array.from({ length: 65 }, (_, index) =>
    join(fixture.root, `workspace-${index}`),
  );
  await Promise.all(folders.map((folder) => mkdir(folder)));
  const real = new ProcessGitRunner({ env: fixture.env });
  let calls = 0;
  const runner: GitRunner = {
    run: (request) => {
      calls += 1;
      return real.run(request);
    },
  };
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner,
  });
  expect(
    await service.discoverRepositories(
      folders.map((folder) => pathToFileURL(folder).href),
    ),
  ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
  expect(calls).toBe(0);
});

it("discovers an unborn worktree with repository identity and no invented HEAD", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const result = await service.discoverRepositories([fixture.uri]);
  expect(result.ok).toBe(true);
  const repositories = value(result);
  expect(repositories).toHaveLength(1);
  const repository = repositories[0]!;
  expect(await realpath(fileURLToPath(repository.rootUri))).toBe(
    await realpath(fixture.repo),
  );
  expect(repository.id).not.toBe(fixture.uri);
  expect(repository.headOid).toBeUndefined();
  expect(repository.branchName).toBe("main");
  expect(repository.repositoryState).toBe("normal");
  expect(value(await service.getRepository(repository.id))).toEqual(repository);
});

it("deduplicates nested workspace folders and keeps independent roots selectable", async () => {
  const first = await createScopeFixture();
  roots.push(first.root);
  const second = await createScopeFixture();
  roots.push(second.root);
  const nested = join(first.repo, "nested", "folder");
  const plain = join(first.root, "not-a-repository");
  await mkdir(nested, { recursive: true });
  await mkdir(plain);
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: first.env }),
  });
  const repositories = value(
    await service.discoverRepositories([
      first.uri,
      pathToFileURL(nested).href,
      second.uri,
      pathToFileURL(plain).href,
      first.uri,
    ]),
  );
  expect(repositories).toHaveLength(2);
  expect(new Set(repositories.map((repository) => repository.id)).size).toBe(2);
  expect(
    (
      await Promise.all(
        repositories.map((repository) =>
          realpath(fileURLToPath(repository.rootUri)),
        ),
      )
    ).sort(),
  ).toEqual([await realpath(first.repo), await realpath(second.repo)].sort());
}, 15_000);

it("keeps linked worktrees distinct despite a shared common Git directory", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("tracked.txt", "baseline\n");
  await fixture.commit();
  const linked = join(fixture.root, "linked worktree");
  await fixture.git(["worktree", "add", "-b", "linked-review", linked, "HEAD"]);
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
  expect(repositories).toHaveLength(2);
  const first = repositories.find(
    (repository) => repository.branchName === "main",
  )!;
  const second = repositories.find(
    (repository) => repository.branchName === "linked-review",
  )!;
  expect(first).toBeDefined();
  expect(second).toBeDefined();
  expect(first.id).not.toBe(second.id);
  expect(await realpath(first.commonDir)).toBe(
    await realpath(second.commonDir),
  );
  expect(await realpath(first.gitDir)).not.toBe(await realpath(second.gitDir));
});

it("reports detached HEAD by OID without inventing a branch name", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("tracked.txt", "baseline\n");
  const oid = await fixture.commit();
  await fixture.git(["checkout", "--detach", oid]);
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  expect(repository?.headOid).toBe(oid);
  expect(repository?.branchName).toBeUndefined();
});

it("does not register browser URLs, arbitrary cwd strings or invented repository IDs", async () => {
  const service = new GitServiceImpl({ isWorkspaceTrusted: () => true });
  for (const uri of [
    "https://example.test/repo",
    "C:\\owner\\private",
    "file:///tmp/a%00b",
  ]) {
    expect(await service.discoverRepositories([uri])).toMatchObject({
      ok: false,
      error: { code: "invalidInput" },
    });
  }
  expect(await service.getRepository("../outside" as never)).toMatchObject({
    ok: false,
    error: { code: "notFound" },
  });
  expect(
    await service.getDiff("../outside" as never, { kind: "working" }),
  ).toMatchObject({ ok: false, error: { code: "notFound" } });
});

it("keeps repository identity stable across service restart and root enumeration order", async () => {
  const first = await createScopeFixture();
  roots.push(first.root);
  const second = await createScopeFixture();
  roots.push(second.root);
  const options = {
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: first.env }),
  };
  const a = value(
    await new GitServiceImpl(options).discoverRepositories([
      first.uri,
      second.uri,
    ]),
  );
  const b = value(
    await new GitServiceImpl(options).discoverRepositories([
      second.uri,
      first.uri,
    ]),
  );
  const identities = (repositories: typeof a) =>
    Object.fromEntries(
      repositories.map((repository) => [repository.rootUri, repository.id]),
    );
  expect(identities(a)).toEqual(identities(b));
}, 15_000);
