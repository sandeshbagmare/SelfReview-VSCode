import { expect, it } from "vitest";
import { parseUnifiedPatch } from "../../../src/diff/parser";
import { patch, value, rows } from "../../fixtures/diff/models";

it.each([
  ["insertion", "@@ -0,0 +1 @@\n+x\n", 1, 0, [["add", null, 1, "x", false]]],
  ["deletion", "@@ -1 +0,0 @@\n-x\n", 0, 1, [["delete", 1, null, "x", false]]],
  [
    "replacement",
    "@@ -1 +1 @@\n-x\n+y\n",
    1,
    1,
    [
      ["delete", 1, null, "x", false],
      ["add", null, 1, "y", false],
    ],
  ],
  [
    "explicit one",
    "@@ -1,1 +1,1 @@ inert\n-x\n+y\n",
    1,
    1,
    [
      ["delete", 1, null, "x", false],
      ["add", null, 1, "y", false],
    ],
  ],
  [
    "literal source",
    "@@ -1,2 +1,4 @@\n \ufeffa\r\n-\t \r\n++++ literal\n+@@ literal\n+\n",
    3,
    1,
    [
      ["context", 1, 1, "\ufeffa\r", false],
      ["delete", 2, null, "\t \r", false],
      ["add", null, 2, "+++ literal", false],
      ["add", null, 3, "@@ literal", false],
      ["add", null, 4, "", false],
    ],
  ],
  [
    "both EOF markers",
    "@@ -1 +1 @@\n-x\n\\ No newline at end of file\n+y\r\n\\ No newline at end of file\n",
    1,
    1,
    [
      ["delete", 1, null, "x", true],
      ["add", null, 1, "y\r", true],
    ],
  ],
  [
    "context EOF",
    "@@ -1 +1 @@\n x\n\\ No newline at end of file\n",
    0,
    0,
    [["context", 1, 1, "x", true]],
  ],
] as const)(
  "preserves %s coordinates and literal physical lines",
  (_name, text, adds, dels, want) => {
    const input = patch(text, adds, dels);
    const model = value(parseUnifiedPatch(input));
    expect(rows(model)).toEqual(want);
    expect(model).toMatchObject(input);
    expect(value(parseUnifiedPatch(input))).toEqual(model);
  },
);

it.each([
  "@@ -0 +1 @@\n-x\n+y\n",
  "@@ -1 +0 @@\n-x\n+y\n",
  "@@ -9007199254740992 +1 @@\n-x\n+y\n",
  "@@ -9007199254740991,2 +9007199254740991,2 @@\n x\n y\n",
  "@@ -1 +1 @@\n-x\n+y",
  "@@ -1,2 +1 @@\n-x\n+y\n",
  "@@ -1 +1 @@\n-x\n+y\n+z\n",
  "--- a/file\n+++ b/file\n",
  "@@@ -1 +1 @@@\n-x\n+y\n",
  "@@ -1 +1 @@\n\\ No newline at end of file\n-x\n+y\n",
  "@@ -1 +1 @@\n-x\n\\ No newline at end of file\n\\ No newline at end of file\n+y\n",
  "@@ -1,2 +1 @@\n-x\n\\ No newline at end of file\n-z\n+y\n",
  "@@ -1 +1 @@\n-x\n+y\n@@ -1 +1 @@\n-x\n+y\n",
  "@@ -1 +1 @@\n-x\n+y\n@@ -3 +4 @@\n-x\n+y\n",
  "@@ -1 +2 @@\n-x\n+y\n",
  "@@ -1 +1 @@\n-x\n+y\u0000\n",
  "@@ -1,+1 +1 @@\n-x\n+y\n",
  "@@ -1 +1 @@\r\n-x\n+y\n",
  "GIT binary patch\n",
  "Binary files differ\n",
  "\n",
])("rejects malformed complete patches without partial success: %j", (text) => {
  const result = parseUnifiedPatch(patch(text));
  expect(result).toMatchObject({
    ok: false,
    error: { code: "invalidInput", retryable: false },
  });
  expect(result).not.toHaveProperty("value");
});
it("checks summary totals and binary text disagreement", () => {
  expect(parseUnifiedPatch(patch("", 1, 0)).ok).toBe(false);
  expect(
    parseUnifiedPatch({ ...patch("@@ -1 +1 @@\n-x\n+y\n"), isBinary: true }).ok,
  ).toBe(false);
});
it.each([
  "renamed",
  "copied",
  "typeChanged",
  "added",
  "deleted",
  "untracked",
] as const)("retains empty metadata for %s", (status) => {
  const input = { ...patch("", 0, 0), status };
  expect(value(parseUnifiedPatch(input))).toEqual({ ...input, hunks: [] });
});
it("retains binary metadata with no fabricated rows", () => {
  const input = { ...patch("", 0, 0), isBinary: true };
  expect(value(parseUnifiedPatch(input))).toEqual({ ...input, hunks: [] });
});
it("computes included edge context and unequal replacements across equal gaps", () => {
  const model = value(
    parseUnifiedPatch(
      patch(
        "@@ -2,2 +2,3 @@\n-a\n-b\n+A\n+B\n+C\n@@ -6,3 +7,3 @@\n before\n-x\n+y\n after\n",
        4,
        3,
      ),
    ),
  );
  expect(model.hunks.map((h) => [h.beforeContext, h.afterContext])).toEqual([
    [0, 0],
    [1, 1],
  ]);
  expect(model.hunks[1]!.rows.map((r) => [r.oldLine, r.newLine])).toEqual([
    [6, 7],
    [7, null],
    [null, 8],
    [8, 9],
  ]);
});
it("accepts 5000 real source lines without truncation", () => {
  const model = value(
    parseUnifiedPatch(
      patch("@@ -0,0 +1,5000 @@\n" + "+source\n".repeat(5000), 5000, 0),
    ),
  );
  expect(model.hunks[0]!.rows).toHaveLength(5000);
  expect(model.hunks[0]!.rows[4999]!.newLine).toBe(5000);
});
it("returns a typed successful insertion model rather than an unavailable seam", () => {
  expect(() =>
    parseUnifiedPatch(patch("@@ -0,0 +1 @@\n+x\n", 1, 0)),
  ).not.toThrow();
});
it("returns sizeLimit before materializing excessive semantic rows or patch bytes", () => {
  expect(
    parseUnifiedPatch(
      patch("@@ -0,0 +1,100001 @@\n" + "+x\n".repeat(100001), 100001, 0),
    ),
  ).toMatchObject({
    ok: false,
    error: { code: "sizeLimit", messageKey: "diff.patchTooLarge" },
  });
  expect(
    parseUnifiedPatch(
      patch("@@ -0,0 +1 @@\n+" + "x".repeat(16 * 1024 * 1024) + "\n", 1, 0),
    ),
  ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
});
it("preserves a long allowed line and bare CR Unicode code units", () => {
  const text = "x".repeat(65536) + "\rinterior\ud800\u96ea  ";
  const model = value(
    parseUnifiedPatch(patch("@@ -0,0 +1 @@\n+" + text + "\n", 1, 0)),
  );
  expect(model.hunks[0]!.rows[0]!.text).toBe(text);
});
it.each([
  ["@@ -1,0 +2 @@\n+x\n", 1, 0, [["add", null, 2]]],
  ["@@ -2 +1,0 @@\n-x\n", 0, 1, [["delete", 2, null]]],
  [
    "@@ -1,2 +1,2 @@\n a\n b\n",
    0,
    0,
    [
      ["context", 1, 1],
      ["context", 2, 2],
    ],
  ],
  [
    "@@ -1 +1 @@\n-\n+\n",
    1,
    1,
    [
      ["delete", 1, null],
      ["add", null, 1],
    ],
  ],
] as const)(
  "handles valid boundary/context patch %j",
  (text, adds, dels, want) => {
    const model = value(parseUnifiedPatch(patch(text, adds, dels)));
    expect(
      model.hunks
        .flatMap((h) => h.rows)
        .map((r) => [r.kind, r.oldLine, r.newLine]),
    ).toEqual(want);
  },
);
it.each([
  "@@ -1 +1 @@\n x\n\\ No newline at end of file\n@@ -3 +3 @@\n y\n",
  "@@ -1 +1 @@\n-x\n+y\n\\ No newline at end of file\n@@ -3,0 +4 @@\n+z\n",
  "@@ -1 +1 @@\n-x\n+y\n\\ invalid marker\n",
  "@@ -1 +1 @@\n-x\n+y\n@@ -0,0 +0,0 @@\n",
  "@@ -1,1.0 +1 @@\n-x\n+y\n",
])("rejects marker EOF continuation and invalid numeric grammar %j", (text) => {
  expect(parseUnifiedPatch(patch(text))).toMatchObject({
    ok: false,
    error: { code: "invalidInput" },
  });
});
it("checks UTF8 byte budget for multibyte source independently of string length", () => {
  const text = "\u96ea".repeat(6 * 1024 * 1024);
  expect(
    parseUnifiedPatch(patch("@@ -0,0 +1 @@\n+" + text + "\n", 1, 0)),
  ).toMatchObject({ ok: false, error: { code: "sizeLimit" } });
});
it("keeps row IDs unique inside a multi-hunk immutable model", () => {
  const input = patch("@@ -1 +1 @@\n-x\n+y\n@@ -3 +3 @@\n-a\n+b\n", 2, 2);
  const model = value(parseUnifiedPatch(input));
  const ids = model.hunks.flatMap((h) => h.rows.map((r) => r.id));
  expect(new Set(ids).size).toBe(4);
  expect(new Set(model.hunks.map((h) => h.id)).size).toBe(2);
});
it.each([
  [
    "old",
    "@@ -1 +1 @@\n-x\n\\ No newline at end of file\n+y\n@@ -2,0 +3 @@\n+z\n",
    2,
    1,
  ],
  [
    "new",
    "@@ -1 +1 @@\n-x\n+y\n\\ No newline at end of file\n@@ -3 +2,0 @@\n-z\n",
    1,
    2,
  ],
] as const)(
  "rejects implied unchanged gap after %s EOF",
  (_side, text, adds, dels) => {
    expect(
      text
        .split("\n")
        .filter((line) => line.startsWith(String.fromCharCode(92))),
    ).toEqual([String.fromCharCode(92) + " No newline at end of file"]);
    const result = parseUnifiedPatch(patch(text, adds, dels));
    expect(result).toMatchObject({
      ok: false,
      error: { code: "invalidInput", messageKey: "diff.invalidPatch" },
    });
    expect(result).not.toHaveProperty("value");
  },
);
it.each([
  [
    "old",
    "@@ -1 +1 @@\n-x\n\\ No newline at end of file\n+y\n@@ -1,0 +2 @@\n+z\n",
    2,
    1,
    "add",
    null,
    2,
  ],
  [
    "new",
    "@@ -1 +1 @@\n-x\n+y\n\\ No newline at end of file\n@@ -2 +1,0 @@\n-z\n",
    1,
    2,
    "delete",
    2,
    null,
  ],
] as const)(
  "allows zero-gap opposite-side change at %s EOF",
  (_side, text, adds, dels, kind, oldLine, newLine) => {
    const model = value(parseUnifiedPatch(patch(text, adds, dels)));
    expect(model.hunks[1]!.rows).toMatchObject([
      { kind, oldLine, newLine, text: "z" },
    ]);
  },
);
it("accepts exactly 100000 semantic rows without truncation", () => {
  const model = value(
    parseUnifiedPatch(
      patch("@@ -0,0 +1,100000 @@\n" + "+x\n".repeat(100000), 100000, 0),
    ),
  );
  expect(model.hunks[0]!.rows).toHaveLength(100000);
  expect(model.hunks[0]!.rows[99999]).toMatchObject({
    kind: "add",
    oldLine: null,
    newLine: 100000,
    text: "x",
  });
});
it("accepts exactly 16MiB UTF8 patch bytes without truncation", () => {
  const prefix = "@@ -0,0 +1 @@\n+";
  const suffix = "\n";
  const byteBudget = 16 * 1024 * 1024;
  const overhead = Buffer.byteLength(prefix + suffix, "utf8");
  const content =
    "\u96ea".repeat(Math.floor((byteBudget - overhead) / 3)) +
    "x".repeat((byteBudget - overhead) % 3);
  const text = prefix + content + suffix;
  expect(Buffer.byteLength(text, "utf8")).toBe(byteBudget);
  const model = value(parseUnifiedPatch(patch(text, 1, 0)));
  expect(model.patchText).toBe(text);
  expect(model.hunks[0]!.rows).toHaveLength(1);
  expect(model.hunks[0]!.rows[0]!.text).toBe(content);
});
