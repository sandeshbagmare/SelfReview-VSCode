import { expect, it, onTestFailed } from "vitest";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner } from "../../../src/git/runner";
import type { DiffDocument } from "../../../src/shared/diff";
import type { Oid, RepositoryId } from "../../../src/shared/git";
import {
  createScopeFixture,
  value,
  type ScopeFixture,
} from "../../fixtures/git-scopes";

const anchor = ".selfreview-safe-write-v1.anchor";
const binding = ".selfreview/transactions-observed-v1/d-00/e-00";

interface FixtureContext {
  fixture: ScopeFixture;
  service: GitServiceImpl;
  repositoryId: RepositoryId;
}

async function inRepository(
  check: (context: FixtureContext) => Promise<void>,
): Promise<void> {
  let failed = false;
  onTestFailed(() => {
    failed = true;
  });
  const fixture = await createScopeFixture();
  if (failed) {
    console.error(`Metadata regression fixture retained: ${fixture.root}`);
    return;
  }
  try {
    const service = new GitServiceImpl({
      isWorkspaceTrusted: () => true,
      runner: new ProcessGitRunner({ env: fixture.env }),
    });
    const [repository] = value(
      await service.discoverRepositories([fixture.uri]),
    );
    expect(repository).toBeDefined();
    await check({ fixture, service, repositoryId: repository!.id });
  } catch (error) {
    console.error(`Metadata regression fixture retained: ${fixture.root}`);
    throw error;
  }
  if (failed)
    console.error(`Metadata regression fixture retained: ${fixture.root}`);
  else await rm(fixture.root, { recursive: true, force: true });
}

function paths(document: DiffDocument): string[] {
  return document.files.map((file) => file.newPath ?? file.oldPath!).sort();
}

async function visibleContent(
  service: GitServiceImpl,
  document: DiffDocument,
): Promise<string> {
  const file = document.files.find((entry) => entry.newPath === "visible.txt");
  expect(file).toBeDefined();
  expect(
    value(await service.getFilePatch(document.snapshotId, file!.fileId)),
  ).toMatchObject({ newPath: "visible.txt" });
  return value(
    await service.getFileContent(document.snapshotId, file!.fileId, "new"),
  ).content;
}

it.each([
  { spelling: "canonical", privatePaths: [anchor, binding] },
  {
    spelling: "ASCII case-only aliases",
    privatePaths: [
      ".SELFREVIEW-SAFE-WRITE-V1.ANCHOR",
      ".SELFREVIEW/TRANSACTIONS-OBSERVED-V1/D-00/E-00",
    ],
  },
])(
  "keeps untracked $spelling metadata private without hiding lookalikes",
  async ({ privatePaths }) => {
    await inRepository(async ({ fixture, service, repositoryId }) => {
      await fixture.write("visible.txt", "base\n");
      await fixture.write(".gitignore", "ignored.log\n");
      await fixture.commit();
      await fixture.write("visible.txt", "working code\n");
      const ordinary = [
        ".selfreview-safe-write-v1.anchor.notes",
        ".selfreview/review-rules.md",
        ".selfreview/transactions-observed-v10/readme.md",
        "docs/.selfreview-safe-write-v1.anchor",
      ];
      for (const path of ordinary) await fixture.write(path, "Ordinary code\n");
      for (const path of privatePaths)
        await fixture.write(path, "Private journal evidence\n");
      const indexBefore = await readFile(join(fixture.repo, ".git", "index"));
      const document = value(
        await service.getDiff(repositoryId, { kind: "working" }),
      );
      expect(paths(document)).toEqual([...ordinary, "visible.txt"].sort());
      expect(await visibleContent(service, document)).toBe("working code\n");
      expect(await readFile(join(fixture.repo, ".git", "index"))).toEqual(
        indexBefore,
      );
      expect(await readFile(join(fixture.repo, ".gitignore"), "utf8")).toBe(
        "ignored.log\n",
      );
      for (const path of privatePaths)
        expect(await readFile(join(fixture.repo, path), "utf8")).toBe(
          "Private journal evidence\n",
        );
    });
  },
);

it.each([
  { kind: "staged", expectedPaths: ["visible.txt"], content: "index code\n" },
  {
    kind: "working",
    expectedPaths: ["visible.txt"],
    content: "working code\n",
  },
  {
    kind: "commit",
    expectedPaths: [".gitignore", "visible.txt"],
    content: "base\n",
  },
] as const)(
  "excludes already-indexed metadata from a $kind capture",
  async ({ kind, expectedPaths, content }) => {
    await inRepository(async ({ fixture, service, repositoryId }) => {
      await fixture.write("visible.txt", "base\n");
      await fixture.write(".gitignore", "ignored.log\n");
      for (const path of [anchor, binding])
        await fixture.write(path, "Private base\n");
      const base = (await fixture.commit()) as Oid;
      await fixture.write("visible.txt", "index code\n");
      for (const path of [anchor, binding])
        await fixture.write(path, "Private index\n");
      await fixture.git(["add", "--", "visible.txt", anchor, binding]);
      await fixture.write("visible.txt", "working code\n");
      for (const path of [anchor, binding])
        await fixture.write(path, "Private worktree\n");
      const indexBefore = await readFile(join(fixture.repo, ".git", "index"));
      const document = value(
        await service.getDiff(
          repositoryId,
          kind === "commit" ? { kind, commitOid: base } : { kind },
        ),
      );
      expect(paths(document)).toEqual(expectedPaths);
      expect(await visibleContent(service, document)).toBe(content);
      expect(await readFile(join(fixture.repo, ".git", "index"))).toEqual(
        indexBefore,
      );
      expect(await readFile(join(fixture.repo, ".gitignore"), "utf8")).toBe(
        "ignored.log\n",
      );
      for (const path of [anchor, binding])
        expect(await readFile(join(fixture.repo, path), "utf8")).toBe(
          "Private worktree\n",
        );
    });
  },
);

it.each([
  { direction: "out of", from: anchor, to: "renamed-metadata.txt" },
  { direction: "into", from: "source-to-private.txt", to: binding },
])(
  "excludes a real Git rename $direction a private role",
  async ({ from, to }) => {
    await inRepository(async ({ fixture, service, repositoryId }) => {
      await fixture.write("visible.txt", "base\n");
      await fixture.write(".gitignore", "ignored.log\n");
      await fixture.write(from, "Private rename fixture\n");
      await fixture.commit();
      await fixture.write("visible.txt", "index code\n");
      await fixture.git(["add", "--", "visible.txt"]);
      await fixture.write(to, "Private rename fixture\n");
      await fixture.git(["rm", "--", from]);
      await fixture.git(["add", "--", to]);
      expect(
        await fixture.git([
          "diff",
          "--cached",
          "--name-status",
          "--find-renames=50%",
          "--",
          from,
          to,
        ]),
      ).toBe(`R100\t${from}\t${to}`);
      const indexBefore = await readFile(join(fixture.repo, ".git", "index"));
      const document = value(
        await service.getDiff(repositoryId, { kind: "staged" }),
      );
      expect(paths(document)).toEqual(["visible.txt"]);
      expect(await visibleContent(service, document)).toBe("index code\n");
      expect(await readFile(join(fixture.repo, ".git", "index"))).toEqual(
        indexBefore,
      );
      expect(await readFile(join(fixture.repo, to), "utf8")).toBe(
        "Private rename fixture\n",
      );
      expect(await readFile(join(fixture.repo, ".gitignore"), "utf8")).toBe(
        "ignored.log\n",
      );
    });
  },
);
