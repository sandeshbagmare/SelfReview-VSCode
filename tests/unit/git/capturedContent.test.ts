import { afterEach, expect, it } from "vitest";
import {
  mkdir,
  readFile,
  rm,
  rmdir,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner } from "../../../src/git/runner";
import type { DiffSide } from "../../../src/shared/diff";
import type { FileId, SnapshotId } from "../../../src/shared/git";
import { createScopeFixture, value } from "../../fixtures/git-scopes";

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
  return { fixture, service, repositoryId: repository!.id };
}

it("honors a post-await content abort while retaining the captured snapshot", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("captured.txt", "captured\n");
  const document = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  const file = document.files[0]!;
  const controller = new AbortController();
  const pending = service.getFileContent(
    document.snapshotId,
    file.fileId,
    "new",
    { signal: controller.signal },
  );
  controller.abort();
  expect(await pending).toMatchObject({
    ok: false,
    error: { code: "cancelled" },
  });
  expect(
    value(await service.getFileContent(document.snapshotId, file.fileId, "new"))
      .content,
  ).toBe("captured\n");
});

it("rejects an invalid side without changing retained file content", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("captured.txt", "captured\n");
  const document = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  const file = document.files[0]!;
  expect(
    await service.getFileContent(
      document.snapshotId,
      file.fileId,
      "invalid" as DiffSide,
    ),
  ).toMatchObject({ ok: false, error: { code: "invalidInput" } });
  expect(
    value(await service.getFileContent(document.snapshotId, file.fileId, "new"))
      .content,
  ).toBe("captured\n");
});

it("never captures outside child bytes when a tracked file becomes a directory junction", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("tracked.txt", "base\n");
  await fixture.commit();
  await fixture.write("tracked.txt", "retained\n");
  const retained = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  const outside = join(fixture.root, "owned-outside");
  await mkdir(outside);
  const marker = "ONLY-OUTSIDE-CHILD-BYTES\n";
  await writeFile(join(outside, "secret.txt"), marker);
  await rm(join(fixture.repo, "tracked.txt"));
  await symlink(
    outside,
    join(fixture.repo, "tracked.txt"),
    process.platform === "win32" ? "junction" : "dir",
  );
  expect(await fixture.git(["diff", "--name-only", "--", "tracked.txt"])).toBe(
    "tracked.txt",
  );
  const result = await service.getDiff(repositoryId, { kind: "working" });
  if (result.ok) {
    for (const file of result.value.files) {
      for (const side of ["old", "new"] as const) {
        const content = await service.getFileContent(
          result.value.snapshotId,
          file.fileId,
          side,
        );
        if (content.ok)
          expect(content.value.content).not.toContain(marker.trimEnd());
      }
      expect(
        value(await service.getFilePatch(result.value.snapshotId, file.fileId))
          .patchText,
      ).not.toContain(marker.trimEnd());
    }
    expect(
      result.value.files.some((file) =>
        (file.newPath ?? file.oldPath)?.startsWith("tracked.txt/"),
      ),
    ).toBe(false);
  } else {
    expect("value" in result).toBe(false);
  }
  expect(
    value(
      await service.getFileContent(
        retained.snapshotId,
        retained.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("retained\n");
  expect(await readFile(join(outside, "secret.txt"), "utf8")).toBe(marker);
}, 15_000);

it("never follows an outside junction replacing a tracked parent directory", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("tracked-dir/child.txt", "base\n");
  await fixture.commit();
  await fixture.write("tracked-dir/child.txt", "retained\n");
  const retained = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  const outside = join(fixture.root, "owned-outside-parent");
  await mkdir(outside);
  const marker = "ONLY-OUTSIDE-PARENT-CHILD-BYTES\n";
  await writeFile(join(outside, "child.txt"), marker);
  await rm(join(fixture.repo, "tracked-dir", "child.txt"));
  await rmdir(join(fixture.repo, "tracked-dir"));
  await symlink(
    outside,
    join(fixture.repo, "tracked-dir"),
    process.platform === "win32" ? "junction" : "dir",
  );
  expect(
    await fixture.git(["diff", "--name-only", "--", "tracked-dir/child.txt"]),
  ).toBe("tracked-dir/child.txt");
  const result = await service.getDiff(repositoryId, { kind: "working" });
  if (result.ok) {
    for (const file of result.value.files) {
      for (const side of ["old", "new"] as const) {
        const content = await service.getFileContent(
          result.value.snapshotId,
          file.fileId,
          side,
        );
        if (content.ok)
          expect(content.value.content).not.toContain(marker.trimEnd());
      }
      expect(
        value(await service.getFilePatch(result.value.snapshotId, file.fileId))
          .patchText,
      ).not.toContain(marker.trimEnd());
    }
    expect(result.value.files).not.toHaveLength(0);
  } else {
    expect("value" in result).toBe(false);
  }
  expect(
    value(
      await service.getFileContent(
        retained.snapshotId,
        retained.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("retained\n");
  expect(await readFile(join(outside, "child.txt"), "utf8")).toBe(marker);
}, 15_000);

it("serves both file sides, patch and context from captured bytes after disk and index move", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("captured.txt", "committed\n");
  await fixture.commit();
  await fixture.write("captured.txt", "captured\nsecond line");
  const captured = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  const file = captured.files[0]!;
  const patchBefore = value(
    await service.getFilePatch(captured.snapshotId, file.fileId),
  );
  await fixture.write("captured.txt", "changed later\n");
  await fixture.git(["add", "--", "captured.txt"]);
  const changed = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  expect(changed.files).toHaveLength(0);
  expect(changed.snapshotId).not.toBe(captured.snapshotId);
  expect(changed.freshnessFingerprint).not.toBe(captured.freshnessFingerprint);
  expect(
    value(
      await service.getFileContent(captured.snapshotId, file.fileId, "old"),
    ),
  ).toMatchObject({
    snapshotId: captured.snapshotId,
    fileId: file.fileId,
    side: "old",
    content: "committed\n",
    truncated: false,
  });
  expect(
    value(
      await service.getFileContent(captured.snapshotId, file.fileId, "new"),
    ),
  ).toMatchObject({
    snapshotId: captured.snapshotId,
    fileId: file.fileId,
    side: "new",
    content: "captured\nsecond line",
    truncated: false,
  });
  expect(
    value(await service.getFilePatch(captured.snapshotId, file.fileId)),
  ).toEqual(patchBefore);
  expect(
    value(
      await service.getContext(captured.snapshotId, file.fileId, "new", {
        startLine: 1,
        endLine: 99,
      }),
    ),
  ).toEqual([
    { lineNumber: 1, text: "captured", noFinalNewline: false },
    { lineNumber: 2, text: "second line", noFinalNewline: true },
  ]);
}, 15_000);

it("preserves BOM, CRLF, bare CR, Unicode and the real final unterminated line", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("lines.txt", "\uFEFFalpha\r\n\u96ea\rbare\nfinal");
  const document = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  const file = document.files[0]!;
  expect(
    value(await service.getFileContent(document.snapshotId, file.fileId, "new"))
      .content,
  ).toBe("\uFEFFalpha\r\n\u96ea\rbare\nfinal");
  expect(
    value(
      await service.getContext(document.snapshotId, file.fileId, "new", {
        startLine: 1,
        endLine: 2,
      }),
    ),
  ).toEqual([
    { lineNumber: 1, text: "\uFEFFalpha\r", noFinalNewline: false },
    { lineNumber: 2, text: "\u96ea\rbare", noFinalNewline: false },
  ]);
  expect(
    value(
      await service.getContext(document.snapshotId, file.fileId, "new", {
        startLine: 3,
        endLine: 100,
      }),
    ),
  ).toEqual([{ lineNumber: 3, text: "final", noFinalNewline: true }]);
  expect(
    value(
      await service.getContext(document.snapshotId, file.fileId, "new", {
        startLine: 4,
        endLine: 5,
      }),
    ),
  ).toEqual([]);
});

it("distinguishes empty content, one empty physical line and an absent side", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("empty.txt", "");
  await fixture.write("newline.txt", "\n");
  const document = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  const empty = document.files.find((file) => file.newPath === "empty.txt")!;
  const newline = document.files.find(
    (file) => file.newPath === "newline.txt",
  )!;
  expect(
    value(
      await service.getContext(document.snapshotId, empty.fileId, "new", {
        startLine: 1,
        endLine: 2,
      }),
    ),
  ).toEqual([]);
  expect(
    value(
      await service.getContext(document.snapshotId, newline.fileId, "new", {
        startLine: 1,
        endLine: 2,
      }),
    ),
  ).toEqual([{ lineNumber: 1, text: "", noFinalNewline: false }]);
  expect(
    await service.getContext(document.snapshotId, empty.fileId, "old", {
      startLine: 1,
      endLine: 2,
    }),
  ).toMatchObject({
    ok: false,
    error: { code: "notFound", messageKey: "git.sideMissing" },
  });
});

it("rejects malformed physical line ranges rather than rounding or swapping them", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("range.txt", "one\ntwo\n");
  const document = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  const file = document.files[0]!;
  for (const range of [
    { startLine: 0, endLine: 1 },
    { startLine: 1.5, endLine: 2 },
    { startLine: 2, endLine: 1 },
    { startLine: 1, endLine: Infinity },
    {
      startLine: Number.MAX_SAFE_INTEGER + 1,
      endLine: Number.MAX_SAFE_INTEGER + 1,
    },
  ])
    expect(
      await service.getContext(document.snapshotId, file.fileId, "new", range),
    ).toMatchObject({ ok: false, error: { code: "invalidInput" } });
});

it("keeps binary metadata but refuses to label binary bytes as text", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("binary.dat", new Uint8Array([0, 255, 1, 10]));
  const document = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  expect(document.files).toHaveLength(1);
  const file = document.files[0]!;
  expect(file).toMatchObject({ newPath: "binary.dat", isBinary: true });
  expect(
    await service.getFileContent(document.snapshotId, file.fileId, "new"),
  ).toMatchObject({ ok: false, error: { code: "notAllowed" } });
  expect(
    await service.getContext(document.snapshotId, file.fileId, "new", {
      startLine: 1,
      endLine: 1,
    }),
  ).toMatchObject({ ok: false, error: { code: "notAllowed" } });
});

it("reports invalid UTF-8 text without lossy replacement characters or false binary metadata", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("invalid.txt", new Uint8Array([0x61, 0xc3, 0x28, 0x0a]));
  const document = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  expect(document.files[0]).toMatchObject({
    isBinary: false,
    newPath: "invalid.txt",
  });
  expect(
    await service.getFileContent(
      document.snapshotId,
      document.files[0]!.fileId,
      "new",
    ),
  ).toMatchObject({ ok: false, error: { code: "notAllowed" } });
});

it("rejects foreign or path-looking file IDs without resolving them on disk", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("safe.txt", "snapshot one\n");
  const first = value(await service.getDiff(repositoryId, { kind: "working" }));
  await fixture.write("safe.txt", "snapshot two\n");
  const second = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  expect(first.files[0]!.fileId).not.toBe(second.files[0]!.fileId);
  for (const fileId of [
    first.files[0]!.fileId,
    "../private.txt" as FileId,
    "/etc/passwd" as FileId,
  ]) {
    const result = await service.getFileContent(
      second.snapshotId,
      fileId,
      "new",
    );
    expect(result).toMatchObject({ ok: false });
    if (!result.ok)
      expect(["notFound", "staleSnapshot"]).toContain(result.error.code);
  }
  expect(
    await service.getFileContent(
      "missing" as SnapshotId,
      first.files[0]!.fileId,
      "new",
    ),
  ).toMatchObject({ ok: false, error: { code: "staleSnapshot" } });
}, 15_000);

it("does not traverse an untracked directory link outside the repository", async () => {
  const { fixture, service, repositoryId } = await setup();
  const outside = join(fixture.root, "outside");
  await mkdir(outside);
  await writeFile(join(outside, "secret.txt"), "outside bytes\n");
  await symlink(
    outside,
    join(fixture.repo, "linked"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await fixture.write("safe.txt", "inside\n");
  const document = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  expect(document.files.map((file) => file.newPath)).not.toContain(
    "linked/secret.txt",
  );
  expect(document.files.map((file) => file.newPath)).toContain("safe.txt");
  expect(await readFile(join(outside, "secret.txt"), "utf8")).toBe(
    "outside bytes\n",
  );
});

it("bounds returned context after EOF clamping and never silently truncates oversized rows", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("many-lines.txt", "line\n".repeat(1001));
  await fixture.write("wide-line.txt", "x".repeat(256 * 1024 + 1));
  const document = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  const many = document.files.find(
    (file) => file.newPath === "many-lines.txt",
  )!;
  const wide = document.files.find((file) => file.newPath === "wide-line.txt")!;
  expect(
    await service.getContext(document.snapshotId, many.fileId, "new", {
      startLine: 1,
      endLine: 1001,
    }),
  ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
  expect(
    value(
      await service.getContext(document.snapshotId, many.fileId, "new", {
        startLine: 1001,
        endLine: 9000,
      }),
    ),
  ).toEqual([{ lineNumber: 1001, text: "line", noFinalNewline: false }]);
  expect(
    await service.getContext(document.snapshotId, wide.fileId, "new", {
      startLine: 1,
      endLine: 1,
    }),
  ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
});

it("evicts the oldest captured snapshot explicitly instead of relabeling current disk bytes", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("bounded.txt", "first\n");
  const first = value(await service.getDiff(repositoryId, { kind: "working" }));
  await fixture.write("bounded.txt", "second\n");
  const second = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  await fixture.write("bounded.txt", "third\n");
  const third = value(await service.getDiff(repositoryId, { kind: "working" }));
  expect(
    await service.getFileContent(
      first.snapshotId,
      first.files[0]!.fileId,
      "new",
    ),
  ).toMatchObject({ ok: false, error: { code: "staleSnapshot" } });
  expect(
    value(
      await service.getFileContent(
        second.snapshotId,
        second.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("second\n");
  expect(
    value(
      await service.getFileContent(
        third.snapshotId,
        third.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("third\n");
}, 15_000);

it("rejects an oversized file capture without evicting previously retained content", async () => {
  const { fixture, service, repositoryId } = await setup();
  await fixture.write("retained.txt", "retained\n");
  const retained = value(
    await service.getDiff(repositoryId, { kind: "working" }),
  );
  await fixture.write("oversized.txt", Buffer.alloc(8 * 1024 * 1024 + 1, 120));
  expect(
    await service.getDiff(repositoryId, { kind: "working" }),
  ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
  expect(
    value(
      await service.getFileContent(
        retained.snapshotId,
        retained.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("retained\n");
}, 15_000);

it("counts aggregate in-flight representations against the payload budget and retains a prior snapshot on failure", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const limit = 1024 * 1024;
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
    maxPayloadBytes: limit,
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  await fixture.write("retained.txt", "retained\n");
  const retained = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  const larger = "x".repeat(768 * 1024);
  expect(Buffer.byteLength(larger)).toBeLessThan(limit);
  await fixture.write("retained.txt", larger);
  expect(
    await service.getDiff(repository!.id, { kind: "working" }),
  ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
  expect(
    value(
      await service.getFileContent(
        retained.snapshotId,
        retained.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("retained\n");
}, 15_000);
