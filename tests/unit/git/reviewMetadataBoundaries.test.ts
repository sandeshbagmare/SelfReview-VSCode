import { execFile } from "node:child_process";
import { copyFile, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner, type GitRunner } from "../../../src/git/runner";
import {
  createScopeFixture,
  value,
  type ScopeFixture,
} from "../../fixtures/git-scopes";

const execute = promisify(execFile);
const anchor = ".selfreview-safe-write-v1.anchor";

async function inRepository(
  signal: AbortSignal,
  check: (fixture: ScopeFixture) => Promise<void>,
): Promise<void> {
  const fixture = await createScopeFixture();
  try {
    signal.throwIfAborted();
    await check(fixture);
    signal.throwIfAborted();
  } catch (error) {
    console.error(`Metadata boundary fixture retained: ${fixture.root}`);
    throw error;
  }
  await rm(fixture.root, { recursive: true, force: true });
}

it("keeps an unstaged private-to-ordinary R100 move out of captured content and selection", async ({
  signal,
}) => {
  await inRepository(signal, async (fixture) => {
    const destination = "renamed-metadata.txt";
    const marker = "Unique private journal boundary marker\n";
    await fixture.write(anchor, marker);
    await fixture.write("visible.txt", "base\n");
    await fixture.write(".gitignore", "ignored.log\n");
    await fixture.commit();
    const index = join(fixture.repo, ".git", "index");
    const indexBefore = await readFile(index);
    await rename(join(fixture.repo, anchor), join(fixture.repo, destination));
    await fixture.write("visible.txt", "working code\n");

    // Independent Git comparison; never stage either half in the real index.
    const alternateIndex = join(fixture.root, "comparison.index");
    await copyFile(index, alternateIndex);
    const alternateGit = async (args: readonly string[]) =>
      (
        await execute("git", [...args], {
          cwd: fixture.repo,
          env: { ...fixture.env, GIT_INDEX_FILE: alternateIndex },
          encoding: "utf8",
          windowsHide: true,
          timeout: 20_000,
          maxBuffer: 4 * 1024 * 1024,
        })
      ).stdout.trimEnd();
    await alternateGit([
      "add",
      "--all",
      "--",
      anchor,
      destination,
      "visible.txt",
    ]);
    expect(
      await alternateGit([
        "diff",
        "--cached",
        "--name-status",
        "--find-renames=50%",
        "--",
        anchor,
        destination,
      ]),
    ).toBe(`R100\t${anchor}\t${destination}`);
    expect(await fixture.git(["diff", "--cached", "--name-status"])).toBe("");
    expect(await readFile(index)).toEqual(indexBefore);

    const service = new GitServiceImpl({
      isWorkspaceTrusted: () => true,
      runner: new ProcessGitRunner({ env: fixture.env }),
    });
    const [repository] = value(
      await service.discoverRepositories([fixture.uri]),
    );
    const document = value(
      await service.getDiff(repository!.id, { kind: "working" }, { signal }),
    );
    const moved = document.files.find((file) => file.newPath === destination);
    if (moved) {
      expect(
        value(
          await service.getFileContent(
            document.snapshotId,
            moved.fileId,
            "new",
          ),
        ).content,
      ).toBe(marker);
      expect(
        value(await service.getFilePatch(document.snapshotId, moved.fileId)),
      ).toMatchObject({ newPath: destination });
      console.info(
        "Actual working capture admitted the moved private body and file ID",
      );
    }
    const visible = document.files.find(
      (file) => file.newPath === "visible.txt",
    );
    expect(visible).toBeDefined();
    expect(
      value(
        await service.getFileContent(
          document.snapshotId,
          visible!.fileId,
          "new",
        ),
      ).content,
    ).toBe("working code\n");
    expect(await readFile(index)).toEqual(indexBefore);
    expect(await readFile(join(fixture.repo, destination), "utf8")).toBe(
      marker,
    );
    await expect(readFile(join(fixture.repo, anchor))).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect(await readFile(join(fixture.repo, ".gitignore"), "utf8")).toBe(
      "ignored.log\n",
    );
    expect(
      document.files.map((file) => file.newPath ?? file.oldPath).sort(),
    ).toEqual(["visible.txt"]);
  });
});

it("captures 300 long ordinary paths alongside indexed private metadata without command-line overflow", async ({
  signal,
}) => {
  await inRepository(signal, async (fixture) => {
    const names = Array.from(
      { length: 300 },
      (_, index) =>
        `f-${String(index).padStart(3, "0")}-${"x".repeat(110)}.txt`,
    );
    expect(names.every((name) => name.length === 120)).toBe(true);
    await Promise.all(names.map((name) => fixture.write(name, "base\n")));
    await fixture.write(anchor, "Private base\n");
    await fixture.write(".gitignore", "ignored.log\n");
    await fixture.commit();
    await Promise.all(
      names.map((name) => fixture.write(name, "staged code\n")),
    );
    await fixture.write(anchor, "Private staged\n");
    await fixture.git(["add", "--all", "--", "."]);
    expect(
      (await fixture.git(["diff", "--cached", "--name-only"]))
        .split("\n")
        .sort(),
    ).toEqual([anchor, ...names].sort());
    const index = join(fixture.repo, ".git", "index");
    const indexBefore = await readFile(index);
    const real = new ProcessGitRunner({ env: fixture.env });
    const runner: GitRunner = {
      async run(request) {
        const result = await real.run(request);
        if (request.command === "diff" && request.args?.includes("--patch"))
          console.info(
            JSON.stringify({
              kind: "metadataBoundaryDiffRequest",
              platform: process.platform,
              argumentCount: request.args.length,
              argumentCharacters: request.args.join(" ").length,
              ok: result.ok,
              ...(result.ok ? {} : { error: result.error }),
            }),
          );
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
    const result = await service.getDiff(
      repository!.id,
      { kind: "staged" },
      { signal },
    );
    expect(await readFile(index)).toEqual(indexBefore);
    expect(await readFile(join(fixture.repo, anchor), "utf8")).toBe(
      "Private staged\n",
    );
    expect(await readFile(join(fixture.repo, ".gitignore"), "utf8")).toBe(
      "ignored.log\n",
    );
    expect(result).toMatchObject({ ok: true });
    const document = value(result);
    expect(document.files.map((file) => file.newPath).sort()).toEqual(names);
    expect(document.files).toHaveLength(300);
    const first = document.files.find((file) => file.newPath === names[0])!;
    expect(
      value(
        await service.getFileContent(document.snapshotId, first.fileId, "new"),
      ).content,
    ).toBe("staged code\n");
    expect(
      value(await service.getFilePatch(document.snapshotId, first.fileId)),
    ).toMatchObject({ newPath: names[0] });
  });
});
