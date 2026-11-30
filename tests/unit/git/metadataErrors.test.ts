import { afterEach, expect, it } from "vitest";
import { rm } from "node:fs/promises";
import { GitServiceImpl } from "../../../src/git/GitServiceImpl";
import { ProcessGitRunner, type GitRunner } from "../../../src/git/runner";
import { ok } from "../../../src/shared/result";
import { createScopeFixture, value } from "../../fixtures/git-scopes";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});

it.each(["unterminated", "parent-traversal"] as const)(
  "rejects %s Git index metadata before accessing an untrusted path",
  async (kind) => {
    const fixture = await createScopeFixture();
    roots.push(fixture.root);
    await fixture.write("safe.txt", "baseline\n");
    await fixture.commit();
    await fixture.write("safe.txt", "changed\n");
    const real = new ProcessGitRunner({ env: fixture.env });
    const runner: GitRunner = {
      run: async (request) => {
        const result = await real.run(request);
        if (
          !result.ok ||
          request.command !== "ls-files" ||
          !request.args?.includes("--stage")
        )
          return result;
        const text = Buffer.from(result.value.stdout).toString("utf8");
        return ok({
          ...result.value,
          stdout: Buffer.from(
            kind === "unterminated"
              ? text.slice(0, -1)
              : text.replace("\tsafe.txt\0", "\t../outside.txt\0"),
          ),
        });
      },
    };
    const service = new GitServiceImpl({
      isWorkspaceTrusted: () => true,
      runner,
    });
    const [repository] = value(
      await service.discoverRepositories([fixture.uri]),
    );
    const result = await service.getDiff(repository!.id, { kind: "working" });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok)
      expect(
        kind === "unterminated"
          ? ["gitFailure"]
          : ["notAllowed", "invalidInput"],
      ).toContain(result.error.code);
  },
);
