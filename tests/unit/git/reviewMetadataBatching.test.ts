import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner, type GitRunner } from "../../../src/git/runner";
import {
  createScopeFixture,
  value,
  type ScopeFixture,
} from "../../fixtures/git-scopes";

const anchor = ".selfreview-safe-write-v1.anchor";
const ignore = "ignored.log\n";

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
    console.error(`Filtered metadata fixture retained: ${fixture.root}`);
    throw error;
  }
  await rm(fixture.root, { recursive: true, force: true });
}

it("keeps native global order and whole rename/directory pairs across filtered batches", async ({
  signal,
}) => {
  await inRepository(signal, async (fixture) => {
    const names = Array.from(
      { length: 80 },
      (_, index) =>
        `f-${String(index).padStart(3, "0")}-${"x".repeat(110)}.txt`,
    );
    const from = "a-rename.txt";
    const to = "z-renamed.txt";
    const moved = "Unique ordinary rename body\n";
    const child = "a-rename.txt/child.txt";
    expect(names.every((name) => name.length === 120)).toBe(true);
    await Promise.all(
      names.map((name, index) => fixture.write(name, `before ${index}\n`)),
    );
    await fixture.write(from, moved);
    await fixture.write(anchor, "Private base\n");
    await fixture.write(".gitignore", ignore);
    await fixture.commit();
    await rename(join(fixture.repo, from), join(fixture.repo, to));
    await fixture.write(child, "New nested-only marker\n");
    await Promise.all(
      names.map((name, index) =>
        fixture.write(
          name,
          index === 79 ? "after 79\nLast extra line\n" : `after ${index}\n`,
        ),
      ),
    );
    await fixture.write(anchor, "Private staged\n");
    await fixture.git(["add", "--all", "--", "."]);

    // Controlled ASCII names make this independent name-status oracle literal.
    const native = (
      await fixture.git([
        "diff",
        "--cached",
        "--name-status",
        "--find-renames=50%",
      ])
    )
      .split("\n")
      .map((line) => line.split("\t"));
    expect(native).toContainEqual(["M", anchor]);
    const ordinary = native.filter((record) => record[1] !== anchor);
    expect(ordinary).toHaveLength(82);
    expect(ordinary).toEqual(
      expect.arrayContaining([
        ...names.map((name) => ["M", name]),
        ["R100", from, to],
        ["A", child],
      ]),
    );
    expect(ordinary[0]).toEqual(["A", child]);
    expect(ordinary[ordinary.length - 1]).toEqual(["R100", from, to]);
    const index = join(fixture.repo, ".git", "index");
    const indexBefore = await readFile(index);
    const requests: {
      paths: readonly string[];
      characters: number;
      succeeded: boolean;
    }[] = [];
    const real = new ProcessGitRunner({ env: fixture.env });
    const runner: GitRunner = {
      async run(request) {
        const result = await real.run(request);
        if (request.command === "diff" && request.args?.includes("--patch"))
          requests.push({
            paths: request.args.slice(request.args.indexOf("--") + 1),
            characters: request.args.join(" ").length,
            succeeded: result.ok && result.value.exitCode === 0,
          });
        return result;
      },
    };
    const service = new GitServiceImpl({
      isWorkspaceTrusted: () => true,
      runner,
    });
    const [repository] = value(
      await service.discoverRepositories([fixture.uri], { signal }),
    );
    const document = value(
      await service.getDiff(repository!.id, { kind: "staged" }, { signal }),
    );
    expect(document.files).toHaveLength(82);
    expect(document.files.map((file) => file.newPath ?? file.oldPath)).toEqual(
      ordinary.map((record) => record[record.length - 1]),
    );
    expect(requests.length).toBeGreaterThanOrEqual(2);
    for (const request of requests) {
      expect(request.succeeded).toBe(true);
      expect(request.characters).toBeLessThan(16 * 1024);
      expect(request.paths.length).toBeGreaterThan(0);
      expect(request.paths).not.toContain(anchor);
    }
    const renameRequests = requests.filter(
      ({ paths }) => paths.includes(from) || paths.includes(to),
    );
    expect(renameRequests).toHaveLength(1);
    expect(renameRequests[0]!.paths).toEqual(
      expect.arrayContaining([from, to]),
    );
    expect(
      requests.filter(
        ({ paths }) => paths.includes(from) || paths.includes(child),
      ),
    ).toHaveLength(1);

    for (const [position, name] of names.entries())
      expect(
        document.files.find((file) => file.newPath === name),
      ).toMatchObject({
        oldPath: name,
        status: "modified",
        additions: position === 79 ? 2 : 1,
        deletions: 1,
        isBinary: false,
      });
    for (const [position, expected, expectedPatch] of [
      [0, "after 0\n", "@@ -1 +1 @@\n-before 0\n+after 0\n"],
      [66, "after 66\n", "@@ -1 +1 @@\n-before 66\n+after 66\n"],
      [
        79,
        "after 79\nLast extra line\n",
        "@@ -1 +1,2 @@\n-before 79\n+after 79\n+Last extra line\n",
      ],
    ] as const) {
      const file = document.files.find(
        (entry) => entry.newPath === names[position],
      )!;
      expect(
        value(
          await service.getFileContent(
            document.snapshotId,
            file.fileId,
            "new",
            {
              signal,
            },
          ),
        ).content,
      ).toBe(expected);
      const patch = value(
        await service.getFilePatch(document.snapshotId, file.fileId, {
          signal,
        }),
      );
      expect(patch).toMatchObject({
        oldPath: names[position],
        newPath: names[position],
      });
      expect(patch.patchText).toBe(expectedPatch);
      expect(await readFile(join(fixture.repo, names[position]!), "utf8")).toBe(
        expected,
      );
    }
    const renamed = document.files.find((file) => file.newPath === to)!;
    expect(
      value(
        await service.getFilePatch(document.snapshotId, renamed.fileId, {
          signal,
        }),
      ),
    ).toMatchObject({
      oldPath: from,
      newPath: to,
      status: "renamed",
      additions: 0,
      deletions: 0,
      patchText: "",
    });
    for (const side of ["old", "new"] as const)
      expect(
        value(
          await service.getFileContent(
            document.snapshotId,
            renamed.fileId,
            side,
            { signal },
          ),
        ).content,
      ).toBe(moved);
    const added = document.files.find((file) => file.newPath === child)!;
    expect(added).toMatchObject({
      status: "added",
      additions: 1,
      deletions: 0,
      isBinary: false,
    });
    expect(
      value(
        await service.getFilePatch(document.snapshotId, added.fileId, {
          signal,
        }),
      ).patchText,
    ).toBe("@@ -0,0 +1 @@\n+New nested-only marker\n");
    expect(await readFile(index)).toEqual(indexBefore);
    expect(await readFile(join(fixture.repo, ".gitignore"), "utf8")).toBe(
      ignore,
    );
    expect(await readFile(join(fixture.repo, anchor), "utf8")).toBe(
      "Private staged\n",
    );
    expect(await readFile(join(fixture.repo, to), "utf8")).toBe(moved);
    expect(await readFile(join(fixture.repo, child), "utf8")).toBe(
      "New nested-only marker\n",
    );
  });
});

it("suppresses only whitespace presentation while retaining filtered canonical files and aligned hunks", async ({
  signal,
}) => {
  await inRepository(signal, async (fixture) => {
    const from = "a-rename.txt";
    const to = "z-renamed.txt";
    const oldRename =
      "rename one\nrename two\nrename three\nrename four\nrename five\nrename six\n";
    const newRename = `${oldRename}Rename semantic addition\n`;
    const binary = new Uint8Array([0, 4, 5]);
    await fixture.write(from, oldRename);
    await fixture.write("space.txt", "const value = 1;\n");
    await fixture.write("semantic.txt", "before semantic\n");
    await fixture.write("binary.dat", new Uint8Array([0, 1, 2]));
    await fixture.write(anchor, "Private base\n");
    await fixture.write(".gitignore", ignore);
    await fixture.commit();
    await rename(join(fixture.repo, from), join(fixture.repo, to));
    await fixture.write(to, newRename);
    await fixture.write("space.txt", "const value  =  1;\n");
    await fixture.write("semantic.txt", "after semantic\n");
    await fixture.write("binary.dat", binary);
    await fixture.write(anchor, "Private staged\n");
    await fixture.git(["add", "--all", "--", "."]);
    const native = (
      await fixture.git([
        "diff",
        "--cached",
        "--name-status",
        "--find-renames=50%",
      ])
    ).split("\n");
    expect(native).toHaveLength(5);
    expect(native).toEqual(
      expect.arrayContaining([
        `M\t${anchor}`,
        "M\tbinary.dat",
        "M\tsemantic.txt",
        "M\tspace.txt",
      ]),
    );
    expect(native.find((line) => line.endsWith(`\t${from}\t${to}`))).toMatch(
      /^R\d+\t/,
    );
    const index = join(fixture.repo, ".git", "index");
    const indexBefore = await readFile(index);
    const service = new GitServiceImpl({
      isWorkspaceTrusted: () => true,
      runner: new ProcessGitRunner({ env: fixture.env }),
    });
    const [repository] = value(
      await service.discoverRepositories([fixture.uri], { signal }),
    );
    const document = value(
      await service.getDiff(
        repository!.id,
        { kind: "staged" },
        { signal, ignoreWhitespace: true },
      ),
    );
    expect(document.files.map((file) => file.newPath).sort()).toEqual([
      "binary.dat",
      "semantic.txt",
      "space.txt",
      to,
    ]);
    for (const [path, expectedOld, expectedNew, additions, deletions] of [
      ["space.txt", "const value = 1;\n", "const value  =  1;\n", 0, 0],
      ["semantic.txt", "before semantic\n", "after semantic\n", 1, 1],
      [to, oldRename, newRename, 1, 0],
    ] as const) {
      const file = document.files.find((entry) => entry.newPath === path)!;
      expect(file).toMatchObject({ additions, deletions, isBinary: false });
      for (const [side, text] of [
        ["old", expectedOld],
        ["new", expectedNew],
      ] as const)
        expect(
          value(
            await service.getFileContent(
              document.snapshotId,
              file.fileId,
              side,
              { signal },
            ),
          ).content,
        ).toBe(text);
      const patch = value(
        await service.getFilePatch(document.snapshotId, file.fileId, {
          signal,
        }),
      );
      expect(patch.newPath).toBe(path);
      if (path === "space.txt") expect(patch.patchText).toBe("");
      else if (path === "semantic.txt")
        expect(patch.patchText).toBe(
          "@@ -1 +1 @@\n-before semantic\n+after semantic\n",
        );
      else {
        expect(patch).toMatchObject({ oldPath: from, status: "renamed" });
        expect(patch.patchText).toContain(
          " rename four\n rename five\n rename six\n+Rename semantic addition\n",
        );
      }
    }
    const binaryFile = document.files.find(
      (file) => file.newPath === "binary.dat",
    )!;
    expect(binaryFile).toMatchObject({
      isBinary: true,
      additions: 0,
      deletions: 0,
    });
    expect(
      value(
        await service.getFilePatch(document.snapshotId, binaryFile.fileId, {
          signal,
        }),
      ).patchText,
    ).toBe("");
    expect(
      await service.getFileContent(
        document.snapshotId,
        binaryFile.fileId,
        "new",
        { signal },
      ),
    ).toMatchObject({ ok: false, error: { code: "notAllowed" } });
    expect(await readFile(index)).toEqual(indexBefore);
    expect(await readFile(join(fixture.repo, ".gitignore"), "utf8")).toBe(
      ignore,
    );
    expect(await readFile(join(fixture.repo, anchor), "utf8")).toBe(
      "Private staged\n",
    );
    expect(await readFile(join(fixture.repo, "binary.dat"))).toEqual(
      Buffer.from(binary),
    );
    expect(await readFile(join(fixture.repo, to), "utf8")).toBe(newRename);
    expect(await readFile(join(fixture.repo, "semantic.txt"), "utf8")).toBe(
      "after semantic\n",
    );
    expect(await readFile(join(fixture.repo, "space.txt"), "utf8")).toBe(
      "const value  =  1;\n",
    );
  });
});

it("refuses a private source recreated before the real final deletion query without minting capture IDs", async ({
  signal,
}) => {
  await inRepository(signal, async (fixture) => {
    const seed = "Unique private recapture marker\n";
    const destination = "renamed-metadata.txt";
    await fixture.write(anchor, seed);
    await fixture.write("visible.txt", "base\n");
    await fixture.write(".gitignore", ignore);
    await fixture.commit();
    const index = join(fixture.repo, ".git", "index");
    const indexBefore = await readFile(index);
    await rename(join(fixture.repo, anchor), join(fixture.repo, destination));
    await fixture.write("visible.txt", "working code\n");
    const real = new ProcessGitRunner({ env: fixture.env });
    let queries = 0;
    let faultHit = false;
    let observedMove = false;
    const deleted: string[] = [];
    const identifiers: string[] = [];
    const runner: GitRunner = {
      async run(request) {
        const deletion =
          request.command === "ls-files" && request.args?.includes("--deleted");
        if (deletion && ++queries === 2) {
          signal.throwIfAborted();
          await writeFile(join(fixture.repo, anchor), seed, { flag: "wx" });
          faultHit = true;
        }
        const result = await real.run(request);
        if (result.ok && result.value.exitCode === 0) {
          if (deletion)
            deleted.push(Buffer.from(result.value.stdout).toString("utf8"));
          if (request.command === "diff" && request.args?.includes("--raw"))
            observedMove ||= Buffer.from(result.value.stdout)
              .toString("utf8")
              .includes(` R100\0${anchor}\0${destination}\0`);
        }
        return result;
      },
    };
    const service = new GitServiceImpl({
      isWorkspaceTrusted: () => true,
      runner,
      createId: () => {
        const id = randomUUID();
        identifiers.push(id);
        return id;
      },
    });
    const [repository] = value(
      await service.discoverRepositories([fixture.uri], { signal }),
    );
    const idsBefore = identifiers.length;
    const result = await service.getDiff(
      repository!.id,
      { kind: "working" },
      { signal },
    );
    expect(faultHit).toBe(true);
    expect(queries).toBe(2);
    expect(deleted).toEqual([`${anchor}\0`, ""]);
    expect(observedMove).toBe(true);
    expect(result).toMatchObject({
      ok: false,
      error: { code: "staleSnapshot", messageKey: "git.worktreeChanged" },
    });
    expect("value" in result).toBe(false);
    expect(identifiers.slice(idsBefore)).toEqual([]);
    expect(await readFile(index)).toEqual(indexBefore);
    expect(await readFile(join(fixture.repo, destination), "utf8")).toBe(seed);
    expect(await readFile(join(fixture.repo, anchor), "utf8")).toBe(seed);
    expect(await readFile(join(fixture.repo, "visible.txt"), "utf8")).toBe(
      "working code\n",
    );
    expect(await readFile(join(fixture.repo, ".gitignore"), "utf8")).toBe(
      ignore,
    );
  });
});
