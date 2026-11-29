import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const { createGitFixture } = createRequire(import.meta.url)(
  "../fixtures/git.js",
) as {
  createGitFixture(root: string): Promise<{
    fixture: string;
    git(args: string[]): string;
    env: NodeJS.ProcessEnv;
  }>;
};
// Six real Git subprocesses measured 3.05-5.105s; retain a bounded external-I/O
// lifecycle deadline independently of pure-unit and product/UI latency budgets.
const GIT_FIXTURE_IO_DEADLINE_MS = 15_000;
const roots: string[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});
it(
  "creates an independent committed baseline and an unstaged review change",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "selfreview-fixture-test-"));
    roots.push(root);
    const { fixture, git } = await createGitFixture(root);
    expect(fixture).toBe(join(root, "fixture"));
    expect(git(["show", "HEAD:sample.ts"])).toBe(
      'export const greeting = "Hello";',
    );
    expect(await readFile(join(fixture, "sample.ts"), "utf8")).toBe(
      'export const greeting = "Hello, reviewer";\n',
    );
    expect(git(["diff", "--cached"])).toBe("");
    expect(git(["log", "-1", "--format=%an <%ae> %at"])).toBe(
      "Review Fixture <review@example.test> 1767225600",
    );
  },
  GIT_FIXTURE_IO_DEADLINE_MS,
);
it(
  "does not inherit malformed process Git configuration into fixtures",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "selfreview-fixture-test-"));
    roots.push(root);
    vi.stubEnv("GIT_CONFIG_COUNT", "not-a-number");
    const { git } = await createGitFixture(root);
    expect(git(["rev-parse", "--abbrev-ref", "HEAD"])).toBe("main");
  },
  GIT_FIXTURE_IO_DEADLINE_MS,
);

it(
  "exposes a case-insensitively scrubbed child environment",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "selfreview-fixture-test-"));
    roots.push(root);
    vi.stubEnv("Git_UNTRUSTED_CONFIG", "owner-config");
    const result = await createGitFixture(root);
    expect(result.env).toBeDefined();
    expect(
      Object.keys(result.env).some(
        (key) => key.toUpperCase() === "GIT_UNTRUSTED_CONFIG",
      ),
    ).toBe(false);
  },
  GIT_FIXTURE_IO_DEADLINE_MS,
);
