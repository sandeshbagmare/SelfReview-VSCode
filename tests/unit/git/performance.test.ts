import { afterAll, beforeAll, expect, it } from "vitest";
import { rm } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner } from "../../../src/git/runner";
import type { RepositoryId } from "../../../src/shared/git";
import {
  createScopeFixture,
  value,
  type ScopeFixture,
} from "../../fixtures/git-scopes";

let fixture: ScopeFixture;
let service: GitServiceImpl;
let repositoryId: RepositoryId;
beforeAll(async () => {
  fixture = await createScopeFixture();
  await Promise.all(
    Array.from({ length: 300 }, (_, index) =>
      fixture.write(`file-${index}.txt`, "before\n"),
    ),
  );
  await fixture.write("large.txt", "before\n".repeat(5000));
  await fixture.commit();
  await Promise.all(
    Array.from({ length: 300 }, (_, index) =>
      fixture.write(`file-${index}.txt`, "after\n"),
    ),
  );
  await fixture.write("large.txt", "after\n".repeat(5000));
  service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  repositoryId = repository!.id;
});
afterAll(async () => {
  if (fixture) await rm(fixture.root, { recursive: true, force: true });
});

it("captures 300 changed files plus a 5000-line file within the two-second review budget", async () => {
  const start = performance.now();
  const document = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  const elapsedMs = performance.now() - start;
  expect(document.files).toHaveLength(301);
  const large = document.files.find((file) => file.newPath === "large.txt")!;
  expect(large).toMatchObject({ additions: 5000, deletions: 5000 });
  expect(elapsedMs).toBeLessThan(2000);
});
