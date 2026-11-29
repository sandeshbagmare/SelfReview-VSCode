import { describe, expect, it } from "vitest";
import { readFile, access } from "node:fs/promises";
import { join } from "node:path";
import packageJson from "../../package.json";
import { err, ok, type Result } from "../../src/shared/result";
import { parseReviewSession, type ReviewSession } from "../../src/store/schema";
import {
  parseRequestEnvelope,
  type RequestEnvelope,
} from "../../src/shared/protocol";

const validSession: ReviewSession = {
  schemaVersion: 2,
  id: "session-1",
  revision: 0,
  repositoryId: "repo-1",
  title: "Review",
  scope: { kind: "working" },
  description: {
    repositoryId: "repo-1" as ReviewSession["description"]["repositoryId"],
    localMarkdown: "",
    syncState: "unpaired",
  },
  threads: [],
  activity: [],
  createdAt: "2026-11-29T00:00:00.000Z",
  updatedAt: "2026-11-29T00:00:00.000Z",
};

describe("foundation result helpers", () => {
  it("creates discriminated success and failure results", () => {
    const success: Result<number> = ok(3);
    const failure: Result<number> = err({
      code: "invalidInput",
      messageKey: "invalid",
      retryable: false,
    });
    expect(success).toEqual({ ok: true, value: 3 });
    expect(failure).toEqual({
      ok: false,
      error: { code: "invalidInput", messageKey: "invalid", retryable: false },
    });
  });
});

describe("review schema validation", () => {
  it("accepts a valid schema version 2 session", () => {
    expect(parseReviewSession(validSession)).toEqual({
      ok: true,
      value: validSession,
    });
  });

  it("rejects unknown fields instead of trusting TypeScript casts", () => {
    expect(
      parseReviewSession({ ...validSession, unexpected: true }),
    ).toMatchObject({ ok: false, error: { code: "invalidInput" } });
  });

  it("rejects absolute and parent-traversal paths", () => {
    const invalid = {
      ...validSession,
      threads: [
        {
          id: "thread-1",
          anchor: { kind: "file", path: "../secrets.txt" },
          severity: "minor",
          tags: [],
          status: "open",
          comments: [
            {
              id: "comment-1",
              author: { id: "user-1", displayName: "User", kind: "user" },
              body: "Body",
              createdAt: "2026-11-29T00:00:00.000Z",
            },
          ],
          createdAt: "2026-11-29T00:00:00.000Z",
          updatedAt: "2026-11-29T00:00:00.000Z",
        },
      ],
    };
    expect(parseReviewSession(invalid)).toMatchObject({
      ok: false,
      error: { code: "invalidInput" },
    });
  });

  it("rejects future schema versions as unsupported", () => {
    expect(
      parseReviewSession({ ...validSession, schemaVersion: 3 }),
    ).toMatchObject({ ok: false, error: { code: "unsupportedSchema" } });
  });
});

describe("protocol validation", () => {
  it("accepts a typed bootstrap request envelope", () => {
    const request: RequestEnvelope<"bootstrap", Record<string, never>> = {
      protocolVersion: 1,
      requestId: "request-1",
      type: "bootstrap",
      payload: {},
    };
    expect(parseRequestEnvelope(request)).toEqual({ ok: true, value: request });
  });

  it("rejects unknown request fields and unsupported protocol versions", () => {
    expect(
      parseRequestEnvelope({
        protocolVersion: 1,
        requestId: "r",
        type: "bootstrap",
        payload: {},
        extra: true,
      }),
    ).toMatchObject({ ok: false, error: { code: "invalidInput" } });
    expect(
      parseRequestEnvelope({
        protocolVersion: 2,
        requestId: "r",
        type: "bootstrap",
        payload: {},
      }),
    ).toMatchObject({ ok: false, error: { code: "unsupportedSchema" } });
  });

  it("rejects payloads that do not match the selected request type", () => {
    expect(
      parseRequestEnvelope({
        protocolVersion: 1,
        requestId: "r",
        type: "diff.content",
        payload: { snapshotId: "s" },
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "invalidInput", messageKey: "protocol.invalidPayload" },
    });
    expect(
      parseRequestEnvelope({
        protocolVersion: 1,
        requestId: "r",
        type: "git.stageFiles",
        payload: { snapshotId: "s", fileIds: ["f"], path: "../x" },
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "invalidInput", messageKey: "protocol.invalidPayload" },
    });
  });
});

describe("provider-free extension surface", () => {
  it("does not expose bundled provider packages, API key commands, or model settings", () => {
    expect(packageJson.dependencies).not.toHaveProperty("openai");
    expect(packageJson.dependencies).not.toHaveProperty("@anthropic-ai/sdk");
    const commands = packageJson.contributes?.commands ?? [];
    expect(commands.map((command) => command.command)).not.toContain(
      "selfreview.setOpenAIKey",
    );
    expect(commands.map((command) => command.command)).not.toContain(
      "selfreview.setAnthropicKey",
    );
    expect(
      packageJson.contributes?.configuration?.properties,
    ).not.toHaveProperty("selfreview.defaultModels");
  });

  it("removes provider execution routes from extension and UI source", async () => {
    const sources = [
      "src/panel/ReviewPanel.ts",
      "src/webview/App.tsx",
      "src/shared/types.ts",
    ];
    const content = (
      await Promise.all(
        sources.map((file) => readFile(join(process.cwd(), file), "utf8")),
      )
    ).join("\n");
    expect(content).not.toMatch(
      /runAiReview|AiReviewService|setOpenAIKey|setAnthropicKey|selfreview\.(openai|anthropic)/,
    );
    await expect(
      access(join(process.cwd(), "src/services/AiReviewService.ts")),
    ).rejects.toThrow();
  });
});

describe("manifest and Svelte migration scaffold", () => {
  it("points at the canonical repository and keeps the existing release version", () => {
    expect(packageJson.version).toBe("0.1.3");
    expect(packageJson.repository.url).toBe(
      "https://github.com/sandeshbagmare/SelfReview-VSCode.git",
    );
  });

  it("builds and loads the Svelte shell as the active webview entry", async () => {
    expect(packageJson.devDependencies).toHaveProperty("svelte");
    expect(packageJson.devDependencies).toHaveProperty("esbuild-svelte");
    expect(packageJson.scripts.build).toBe("npm run compile");
    await expect(
      access(join(process.cwd(), "src/webview-svelte/App.svelte")),
    ).resolves.toBeUndefined();
    const [build, panel] = await Promise.all([
      readFile(join(process.cwd(), "esbuild.js"), "utf8"),
      readFile(join(process.cwd(), "src/panel/ReviewPanel.ts"), "utf8"),
    ]);
    expect(build).toMatch(/outfile:\s*["']media\/webview\.js["']/);
    expect(build).toMatch(
      /entryPoints:\s*\[["']src\/webview-svelte\/main\.ts["']\]/,
    );
    expect(build).not.toContain("src/webview/index.tsx");
    expect(panel).toContain("webview.js");
  });
});
