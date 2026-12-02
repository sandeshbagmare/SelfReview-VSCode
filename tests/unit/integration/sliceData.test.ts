import { expect, it } from "vitest";
import {
  parseBootstrap,
  parseDocument,
  parseFailure,
  parsePatch,
  parseSnapshot,
  projectSnapshot,
} from "../../../src/panel/sliceData";
import {
  bootstrap,
  document,
  patch,
  repositoryId,
  scopes,
  snapshot,
  summary,
} from "../../fixtures/integration/bootstrap";

it.each(scopes)(
  "accepts literal saved scope $kind and empty title without rewriting",
  (scope) => {
    const value = snapshot(scope);
    expect(parseSnapshot(value, repositoryId)).toEqual({ ok: true, value });
    expect(projectSnapshot(value, repositoryId)).toEqual({ ok: true, value });
    expect(parseDocument(document(scope), repositoryId, scope)).toEqual({
      ok: true,
      value: document(scope),
    });
  },
);
it("accepts selected bootstrap and exact no-repository state", () => {
  const value = bootstrap();
  expect(parseBootstrap(value)).toEqual({ ok: true, value });
  const empty = {
    ...value,
    repositories: [],
    activeSession: null,
    diffState: "noRepository",
  };
  expect(parseBootstrap(empty)).toEqual({ ok: true, value: empty });
});
it("projects host-private submissions and inverses away but rejects them on wire", () => {
  const clean = snapshot();
  const host = {
    ...clean,
    inverses: [{ secret: "PRIVATE_INVERSE" }],
    session: {
      ...clean.session,
      submissions: [{ secret: "PRIVATE_SUBMISSION" }],
    },
  };
  expect(projectSnapshot(host, repositoryId)).toEqual({
    ok: true,
    value: clean,
  });
  expect(parseSnapshot(host, repositoryId).ok).toBe(false);
});
it.each([
  { revision: 1 },
  { revision: -1 },
  { revision: 0.5 },
  { revision: Number.MAX_SAFE_INTEGER + 1 },
])("rejects unequal or invalid snapshot revision %j", (change) => {
  expect(parseSnapshot({ ...snapshot(), ...change }, repositoryId).ok).toBe(
    false,
  );
});
it.each([
  { repositoryId: "another" },
  { id: "" },
  { id: "bad\nidentity" },
  { id: "x".repeat(257) },
  { createdAt: "2026-12-01T00:00:00+01:00" },
  { updatedAt: "2026-02-30T00:00:00.000Z" },
  { schemaVersion: 3 },
  { title: "x".repeat(257) },
  { scope: { kind: "working", cwd: "/private" } },
  { scope: { kind: "all" } },
  {
    description: {
      repositoryId: "another",
      localMarkdown: "",
      syncState: "unpaired",
    },
  },
])("rejects invalid saved session fields %j", (change) => {
  const value = snapshot();
  expect(
    parseSnapshot(
      { ...value, session: { ...value.session, ...change } },
      repositoryId,
    ).ok,
  ).toBe(false);
});
it("rejects non-JSON, inherited fields, cycles and accessors without invoking getters", () => {
  let reads = 0;
  const accessor = Object.defineProperty(snapshot(), "revision", {
    enumerable: true,
    get() {
      reads++;
      throw new Error("must not read");
    },
  });
  const cyclic: Record<string, unknown> = { ...snapshot() };
  cyclic.self = cyclic;
  for (const value of [
    undefined,
    new Date(),
    Object.create(snapshot()),
    accessor,
    cyclic,
    { ...snapshot(), extra: undefined },
    { ...snapshot(), extra: BigInt(1) },
  ]) {
    expect(() => parseSnapshot(value, repositoryId)).not.toThrow();
    expect(parseSnapshot(value, repositoryId).ok).toBe(false);
  }
  expect(reads).toBe(0);
});
it.each([
  { protocolVersion: 2 },
  { capabilities: ["write"] },
  { locale: "x".repeat(129) },
  { repositories: [{ id: repositoryId, label: "" }] },
  { repositories: [{ id: repositoryId, label: "é".repeat(2049) }] },
  {
    repositories: [
      { id: repositoryId, label: "a", rootUri: "file:///private" },
    ],
  },
  { repositories: [{ id: "other", label: "a" }] },
  { diffState: "noRepository" },
  { activeSession: null },
])("rejects inconsistent bootstrap framing %j", (change) => {
  expect(parseBootstrap({ ...bootstrap(), ...change }).ok).toBe(false);
});
it("requires exact catalogue own keys and bounded UTF-8 strings", () => {
  const value = bootstrap();
  const missing = { ...value.strings };
  delete (missing as Partial<typeof missing>)["app.title"];
  for (const strings of [
    missing,
    { ...value.strings, unknown: "extra" },
    { ...value.strings, "app.title": "é".repeat(2049) },
  ]) {
    expect(parseBootstrap({ ...value, strings }).ok).toBe(false);
  }
});
it("binds document repository, captured scope, snapshot and unique file IDs", () => {
  const value = document();
  for (const change of [
    { repositoryId: "other" },
    { scope: { kind: "staged" } },
    { files: [summary(), summary()] },
    { files: [{ ...summary(), snapshotId: "other" }] },
    { files: [{ ...summary(), additions: -1 }] },
    { files: [{ ...summary(), deletions: 0.1 }] },
    { files: [{ ...summary(), status: "unknown" }] },
    { files: [{ ...summary(), isBinary: "false" }] },
    { rootUri: "file:///private" },
    { createdAt: "yesterday" },
  ]) {
    expect(
      parseDocument({ ...value, ...change }, repositoryId, { kind: "working" })
        .ok,
    ).toBe(false);
  }
});
it("preserves CR, BOM, header-looking source and nonportable literal display paths", () => {
  const value = patch();
  expect(parsePatch(value, summary())).toEqual({ ok: true, value });
  expect(value.patchText).toBe(
    "@@ -1 +1,3 @@\n-before\n+\uFEFFafter\r\n+--- not a header\n+@@ literal source\n\\ No newline at end of file\n",
  );
});
it.each([
  { snapshotId: "other" },
  { fileId: "other" },
  { oldPath: "other" },
  { newPath: "other" },
  { status: "modified" },
  { additions: 2 },
  { deletions: 2 },
  { isBinary: true },
  { private: "secret" },
])("rejects patch identity or summary drift %j", (change) => {
  expect(parsePatch({ ...patch(), ...change }, summary()).ok).toBe(false);
});
it("rejects decoded patch overflow without truncation", () => {
  expect(
    parsePatch(
      { ...patch(), patchText: "x".repeat(16 * 1024 * 1024 + 1) },
      summary(),
    ).ok,
  ).toBe(false);
});
it("retains typed uncertainty and safe recovery details while dropping raw host internals", () => {
  expect(
    parseFailure({
      code: "ioFailure",
      messageKey: "store.commitUncertain",
      retryable: true,
      details: {
        sessionId: "session-saved",
        currentRevision: 1,
        lastAcceptedRevision: 0,
        candidateRevision: 1,
        outcome: "uncertain",
        stack: "PRIVATE_STACK",
        stderr: "PRIVATE_STDERR",
        rootUri: "file:///private",
      },
    }),
  ).toEqual({
    ok: false,
    error: {
      code: "ioFailure",
      messageKey: "store.commitUncertain",
      retryable: true,
      details: {
        sessionId: "session-saved",
        currentRevision: 1,
        lastAcceptedRevision: 0,
        candidateRevision: 1,
        outcome: "uncertain",
      },
    },
  });
});
it.each([
  { code: "unknown" },
  { retryable: "true" },
  { messageKey: "x".repeat(4097) },
  { stack: "PRIVATE" },
])(
  "rejects malformed failure %j with controlled non-echoed diagnostics",
  (change) => {
    const result = parseFailure({
      code: "ioFailure",
      messageKey: "store.failed",
      retryable: false,
      ...change,
    });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("PRIVATE");
    expect(JSON.stringify(result)).not.toContain('"retryable":"true"');
  },
);
it("does not mutate accepted caller-owned values", () => {
  const value = bootstrap();
  const before = JSON.stringify(value);
  parseBootstrap(value);
  projectSnapshot(value.activeSession!, repositoryId);
  expect(JSON.stringify(value)).toBe(before);
});
