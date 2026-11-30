import { afterEach, expect, it } from "vitest";
import { readFile, rm, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner } from "../../../src/git/runner";
import { createScopeFixture, value } from "../../fixtures/git-scopes";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});

it("preserves native Git racy-clean detection when copying an index", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.git(["config", "core.trustctime", "false"]);
  await fixture.git(["config", "core.checkStat", "minimal"]);
  const path = join(fixture.repo, "same.txt");
  const timestamp = new Date("2024-01-01T00:00:00.000Z");
  await fixture.write("same.txt", "base\n");
  await utimes(path, timestamp, timestamp);
  await fixture.commit();
  await fixture.write("same.txt", "edit\n");
  await utimes(path, timestamp, timestamp);
  const index = join(fixture.repo, ".git", "index");
  await utimes(index, timestamp, timestamp);
  expect(await fixture.git(["diff", "--name-status"])).toBe("M\tsame.txt");
  await utimes(index, timestamp, timestamp);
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
    oldPath: "same.txt",
    newPath: "same.txt",
    additions: 1,
    deletions: 1,
  });
  expect(
    value(
      await service.getFileContent(
        document.snapshotId,
        document.files[0]!.fileId,
        "new",
      ),
    ).content,
  ).toBe("edit\n");
  expect(await fixture.git(["diff", "--name-status"])).toBe("M\tsame.txt");
}, 15_000);

it("uses native Git EOL conversion for content, patch and context while leaving raw bytes intact", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write(".gitattributes", "converted.txt text eol=lf\n");
  await fixture.write("converted.txt", "before\r\n");
  await fixture.commit();
  await fixture.write("converted.txt", "after\r\n\u96ea\r\n");
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const indexBefore = await readFile(join(fixture.repo, ".git", "index"));
  const document = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  const file = document.files.find(
    (entry) => entry.newPath === "converted.txt",
  )!;
  expect(
    value(await service.getFileContent(document.snapshotId, file.fileId, "new"))
      .content,
  ).toBe("after\n\u96ea\n");
  expect(
    value(
      await service.getContext(document.snapshotId, file.fileId, "new", {
        startLine: 1,
        endLine: 2,
      }),
    ),
  ).toEqual([
    { lineNumber: 1, text: "after", noFinalNewline: false },
    { lineNumber: 2, text: "\u96ea", noFinalNewline: false },
  ]);
  expect(
    value(await service.getFilePatch(document.snapshotId, file.fileId))
      .patchText,
  ).toContain("+after\n+\u96ea");
  expect(await readFile(join(fixture.repo, "converted.txt"), "utf8")).toBe(
    "after\r\n\u96ea\r\n",
  );
  expect(await readFile(join(fixture.repo, ".git", "index"))).toEqual(
    indexBefore,
  );
});

it("retains one accepted nondeterministic native filter result for every snapshot consumer", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const helper = join(fixture.root, "clean.cjs");
  const counter = join(fixture.root, "counter.txt");
  await writeFile(counter, "0");
  await writeFile(
    helper,
    `const fs = require('node:fs');\nconst counter = process.argv[2];\nlet input = '';\nprocess.stdin.setEncoding('utf8');\nprocess.stdin.on('data', chunk => input += chunk);\nprocess.stdin.on('end', () => {\n const n = Number(fs.readFileSync(counter, 'utf8')) + 1;\n fs.writeFileSync(counter, String(n));\n process.stdout.write('canonical ' + n + ': ' + input.trimEnd() + '\\n');\n});\n`,
  );
  const quote = (path: string) => JSON.stringify(path.replaceAll("\\", "/"));
  await fixture.git([
    "config",
    "filter.review.clean",
    `${quote(process.execPath)} ${quote(helper)} ${quote(counter)}`,
  ]);
  await fixture.git(["config", "filter.review.required", "true"]);
  await fixture.write(".gitattributes", "filtered.txt filter=review\n");
  await fixture.write("filtered.txt", "before\n");
  await fixture.commit();
  await fixture.write("filtered.txt", "after\n");
  const indexBefore = await readFile(join(fixture.repo, ".git", "index"));
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const document = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  const file = document.files.find(
    (entry) => entry.newPath === "filtered.txt",
  )!;
  expect(file).toBeDefined();
  const countAfterCapture = await readFile(counter, "utf8");
  const captured = value(
    await service.getFileContent(document.snapshotId, file.fileId, "new"),
  ).content;
  expect(captured).toMatch(/^canonical \d+: after\n$/);
  expect(
    value(await service.getFilePatch(document.snapshotId, file.fileId))
      .patchText,
  ).toContain(`+${captured.trimEnd()}`);
  expect(
    value(
      await service.getContext(document.snapshotId, file.fileId, "new", {
        startLine: 1,
        endLine: 9,
      }),
    ),
  ).toEqual([
    { lineNumber: 1, text: captured.trimEnd(), noFinalNewline: false },
  ]);
  expect(await readFile(counter, "utf8")).toBe(countAfterCapture);
  expect(await readFile(join(fixture.repo, ".git", "index"))).toEqual(
    indexBefore,
  );
  expect(await readFile(join(fixture.repo, "filtered.txt"), "utf8")).toBe(
    "after\n",
  );
});

it("honors native working-tree-encoding when capturing UTF-16LE worktree bytes", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write(
    ".gitattributes",
    "encoded.txt text working-tree-encoding=UTF-16LE\n",
  );
  await fixture.write("encoded.txt", Buffer.from("before \u96ea\n", "utf16le"));
  await fixture.commit();
  const raw = Buffer.from("after \u96ea\n", "utf16le");
  await fixture.write("encoded.txt", raw);
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const document = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  const file = document.files.find((entry) => entry.newPath === "encoded.txt")!;
  expect(file.isBinary).toBe(false);
  expect(
    value(await service.getFileContent(document.snapshotId, file.fileId, "old"))
      .content,
  ).toBe("before \u96ea\n");
  expect(
    value(await service.getFileContent(document.snapshotId, file.fileId, "new"))
      .content,
  ).toBe("after \u96ea\n");
  expect(await readFile(join(fixture.repo, "encoded.txt"))).toEqual(raw);
});

it("returns an actionable Git failure when a required native clean filter fails", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  await fixture.write("required.txt", "baseline\n");
  await fixture.commit();
  const helper = join(fixture.root, "failure.cjs");
  await writeFile(helper, "process.exitCode = 17; process.stdin.resume();\n");
  const quote = (path: string) => JSON.stringify(path.replaceAll("\\", "/"));
  await fixture.git([
    "config",
    "filter.required.clean",
    `${quote(process.execPath)} ${quote(helper)}`,
  ]);
  await fixture.git(["config", "filter.required.required", "true"]);
  await fixture.write(".gitattributes", "required.txt filter=required\n");
  await fixture.write("required.txt", "changed\n");
  const indexBefore = await readFile(join(fixture.repo, ".git", "index"));
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const result = await service.getDiff(repository!.id, { kind: "working" });
  expect(result).toMatchObject({ ok: false, error: { code: "gitFailure" } });
  if (!result.ok)
    expect(JSON.stringify(result.error)).not.toContain(fixture.root);
  expect(await readFile(join(fixture.repo, ".git", "index"))).toEqual(
    indexBefore,
  );
  expect(await readFile(join(fixture.repo, "required.txt"), "utf8")).toBe(
    "changed\n",
  );
});

it("honors the native long-running process-filter protocol and reuses its captured output", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const helper = join(fixture.root, "process-filter.cjs");
  const marker = join(fixture.root, "process-calls.txt");
  await writeFile(marker, "");
  await writeFile(
    helper,
    String.raw`const fs = require('node:fs');
let input = Buffer.alloc(0), group = [], phase = 0;
const flush = () => process.stdout.write('0000');
function packet(bytes) {
  bytes = Buffer.from(bytes);
  process.stdout.write((bytes.length + 4).toString(16).padStart(4, '0'));
  process.stdout.write(bytes);
}
function complete(parts) {
  if (phase === 0) {
    packet('git-filter-server\n'); packet('version=2\n'); flush(); phase = 1;
  } else if (phase === 1) {
    packet('capability=clean\n'); flush(); phase = 2;
  } else if (phase === 2) {
    phase = 3;
  } else {
    fs.appendFileSync(process.argv[2], 'clean\n');
    packet('status=success\n'); flush();
    packet(Buffer.concat([Buffer.from('process: '), ...parts])); flush(); flush();
    phase = 2;
  }
}
process.stdin.on('data', chunk => {
  input = Buffer.concat([input, chunk]);
  while (input.length >= 4) {
    const length = Number.parseInt(input.subarray(0, 4).toString('ascii'), 16);
    if (length !== 0 && input.length < length) return;
    if (length === 0) { input = input.subarray(4); complete(group); group = []; }
    else { group.push(input.subarray(4, length)); input = input.subarray(length); }
  }
});
`,
  );
  const quote = (path: string) => JSON.stringify(path.replaceAll("\\", "/"));
  await fixture.git([
    "config",
    "filter.process.process",
    `${quote(process.execPath)} ${quote(helper)} ${quote(marker)}`,
  ]);
  await fixture.git(["config", "filter.process.required", "true"]);
  await fixture.write(".gitattributes", "processed.txt filter=process\n");
  await fixture.write("processed.txt", "before\n");
  await fixture.commit();
  expect(await fixture.git(["show", "HEAD:processed.txt"])).toBe(
    "process: before",
  );
  await fixture.write("processed.txt", "after\n");
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const document = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  const file = document.files.find(
    (entry) => entry.newPath === "processed.txt",
  )!;
  const afterCapture = await readFile(marker, "utf8");
  expect(
    value(await service.getFileContent(document.snapshotId, file.fileId, "new"))
      .content,
  ).toBe("process: after\n");
  expect(
    value(await service.getFilePatch(document.snapshotId, file.fileId))
      .patchText,
  ).toContain("+process: after");
  await service.getContext(document.snapshotId, file.fileId, "new", {
    startLine: 1,
    endLine: 10,
  });
  expect(await readFile(marker, "utf8")).toBe(afterCapture);
});

it("suppresses external diff, textconv and fsmonitor helpers without altering canonical content", async () => {
  const fixture = await createScopeFixture();
  roots.push(fixture.root);
  const helper = join(fixture.root, "unexpected-helper.cjs");
  const marker = join(fixture.root, "unexpected.txt");
  await writeFile(marker, "");
  await writeFile(
    helper,
    "require('node:fs').appendFileSync(process.argv[2], process.argv[3] + '\\n'); process.stdin.resume();\n",
  );
  const quote = (path: string) => JSON.stringify(path.replaceAll("\\", "/"));
  const command = `${quote(process.execPath)} ${quote(helper)} ${quote(marker)}`;
  await fixture.write(".gitattributes", "guarded.txt diff=review\n");
  await fixture.write("guarded.txt", "before\n");
  await fixture.commit();
  await fixture.git(["config", "diff.external", `${command} external`]);
  await fixture.git(["config", "diff.review.textconv", `${command} textconv`]);
  await fixture.git(["config", "core.fsmonitor", `${command} fsmonitor`]);
  await fixture.write("guarded.txt", "after\n");
  const service = new GitServiceImpl({
    isWorkspaceTrusted: () => true,
    runner: new ProcessGitRunner({ env: fixture.env }),
  });
  const [repository] = value(await service.discoverRepositories([fixture.uri]));
  const document = value(
    await service.getDiff(repository!.id, { kind: "working" }),
  );
  const file = document.files.find((entry) => entry.newPath === "guarded.txt")!;
  expect(
    value(await service.getFileContent(document.snapshotId, file.fileId, "new"))
      .content,
  ).toBe("after\n");
  expect(await readFile(marker, "utf8")).toBe("");
});
