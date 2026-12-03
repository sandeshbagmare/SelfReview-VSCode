/**
 * Evidence-only draft for the future components/App integration test.
 * Intended destination after the coordinator applies the reviewed App/client
 * candidates: tests/components/app.integration.test.ts.
 * This file was not copied into the worktree and was not executed.
 */
import { afterEach, expect, it, vi } from "vitest";
import { page, userEvent } from "@vitest/browser/context";
import { mount, unmount } from "svelte";
import type {
  DiffDocument,
  DiffFileSummary,
  NormalizedFilePatch,
} from "../../src/shared/diff";
import type {
  FileId,
  RepositoryId,
  ReviewScope,
  SnapshotId,
} from "../../src/shared/git";
import { strings } from "../../src/shared/i18n";
import type { Result } from "../../src/shared/result";
import type { SliceBootstrap } from "../../src/panel/sliceData";
import type { ReviewSnapshot } from "../../src/store/ReviewStore";

type RequestType = "bootstrap" | "diff.get" | "diff.patch" | "review.apply";
type RequestMessage = {
  readonly protocolVersion: 1;
  readonly requestId: string;
  readonly type: RequestType;
  readonly payload: Record<string, unknown>;
};
type Respond = (
  requestId: string,
  result: Result<unknown>,
  responseRequestId?: string,
) => void;
type RequestHandler = (request: RequestMessage, respond: Respond) => void;

const repositoryId = "app-repository" as RepositoryId;
const sessionId = "app-session";
const snapshotId = "app-snapshot" as SnapshotId;
const fileId = "app-file" as FileId;
const workingScope: ReviewScope = { kind: "working" };
const summary: DiffFileSummary = {
  fileId,
  snapshotId,
  oldPath: "src/before.ts",
  newPath: "src/after.ts",
  status: "modified",
  additions: 1,
  deletions: 1,
  isBinary: false,
};
const patch: NormalizedFilePatch = {
  ...summary,
  patchText: "@@ -1 +1 @@\n-before\n+after\n",
};
const documentModel: DiffDocument = {
  snapshotId,
  repositoryId,
  scope: workingScope,
  files: [summary],
  createdAt: "2026-12-01T00:00:00.000Z",
  freshnessFingerprint: "app-freshness",
};

function snapshot(): ReviewSnapshot {
  return {
    revision: 0,
    session: {
      schemaVersion: 2,
      id: sessionId,
      repositoryId,
      revision: 0,
      title: "App integration fixture",
      scope: workingScope,
      description: {
        repositoryId,
        localMarkdown: "",
        syncState: "unpaired",
      },
      threads: [],
      activity: [],
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    },
  };
}

/** Complete accepted bootstrap envelope; no partial `{ capabilities: [] }`. */
function bootstrap(): SliceBootstrap {
  return {
    protocolVersion: 1,
    capabilities: [],
    locale: "en",
    strings: { ...strings },
    repositories: [{ id: repositoryId, label: "Selected repository" }],
    activeSession: snapshot(),
    diffState: "notLoaded",
  };
}

function applyResult(request: RequestMessage) {
  const { operationId } = request.payload;
  const operation = request.payload.operation as {
    anchor: ReviewSnapshot["session"]["threads"][number]["anchor"];
    body: string;
    severity: "minor";
    tags: [];
  };
  const createdAt = "2026-12-02T00:00:00.000Z";
  const thread = {
    id: "thread-app-1",
    anchor: {
      ...operation.anchor,
      contextHash: "a".repeat(64),
      mapping: "current" as const,
    },
    severity: operation.severity,
    tags: operation.tags,
    status: "open" as const,
    comments: [
      {
        id: "comment-app-1",
        author: {
          id: "selfreview:local",
          displayName: "You",
          kind: "user" as const,
        },
        body: operation.body,
        createdAt,
      },
    ],
    createdAt,
    updatedAt: createdAt,
  };
  const session = {
    ...snapshot().session,
    revision: 1,
    threads: [thread],
    updatedAt: createdAt,
  };
  return {
    session,
    revision: 1,
    receipts: [
      {
        operationId,
        operationHash: "b".repeat(64),
        appliedAtRevision: 1,
        entityIds: [thread.id, "comment-app-1"],
      },
    ],
    replayed: false,
  };
}

function failure(retryable = true): Result<never> {
  return {
    ok: false,
    error: {
      code: "ioFailure",
      messageKey: "app.connectionFailed",
      retryable,
    },
  };
}

function isRequest(value: unknown): value is RequestMessage {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.protocolVersion === 1 &&
    typeof candidate.requestId === "string" &&
    (candidate.type === "bootstrap" ||
      candidate.type === "diff.get" ||
      candidate.type === "diff.patch" ||
      candidate.type === "review.apply") &&
    !!candidate.payload &&
    typeof candidate.payload === "object"
  );
}

function createHost(handler: RequestHandler) {
  const requests: RequestMessage[] = [];
  const postMessage = vi.fn((value: unknown) => {
    if (!isRequest(value)) throw new Error("Unexpected App transport message");
    requests.push(value);
    handler(value, (requestId, result, responseRequestId = requestId) => {
      queueMicrotask(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              protocolVersion: 1,
              type: "response",
              requestId: responseRequestId,
              result,
            },
          }),
        );
      });
    });
  });
  return { requests, postMessage };
}

let activeHost: ReturnType<typeof createHost> | undefined;
let instance: ReturnType<typeof mount> | undefined;

async function render(host: ReturnType<typeof createHost>) {
  activeHost = host;
  // App constructs the real default transport. The indirection replaces only
  // the existing host boundary without mocking transport or App.
  vi.stubGlobal("acquireVsCodeApi", () => ({
    postMessage: (value: unknown) => activeHost?.postMessage(value),
  }));
  await vi.dynamicImportSettled();
  vi.resetModules();
  await page.viewport(1024, 768);
  const { default: App } = await import("../../src/webview-svelte/App.svelte");
  const target = document.createElement("div");
  document.body.append(target);
  instance = mount(App, { target });
  return target;
}

function button(root: ParentNode, label: string): HTMLButtonElement {
  const value = Array.from(
    root.querySelectorAll<HTMLButtonElement>("button"),
  ).find(
    (candidate) =>
      candidate.textContent?.trim() === label ||
      candidate.getAttribute("aria-label") === label,
  );
  expect(value, label).not.toBeUndefined();
  return value!;
}

async function waitForReview(root: ParentNode): Promise<void> {
  await expect
    .poll(() =>
      root.querySelector('[role="group"][aria-label="Files changed"]'),
    )
    .not.toBeNull();
}

async function waitForLoadedDocument(root: ParentNode): Promise<void> {
  await waitForReview(root);
  await expect.poll(() => root.querySelector('[role="alert"]')).toBeNull();
  await expect
    .poll(() =>
      Array.from(root.querySelectorAll(".line code")).map((line) =>
        line.textContent?.trim(),
      ),
    )
    .toContain("after");
}

afterEach(async () => {
  if (instance) await unmount(instance);
  instance = undefined;
  activeHost = undefined;
  document.body.replaceChildren();
  await page.viewport(414, 896);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("correlates bootstrap, diff and patch responses and renders the real App diff", async () => {
  const host = createHost((request, respond) => {
    if (request.type === "bootstrap") {
      respond(request.requestId, { ok: true, value: bootstrap() }, "wrong-id");
      respond(request.requestId, { ok: true, value: bootstrap() });
    } else if (request.type === "diff.get") {
      respond(
        request.requestId,
        { ok: true, value: documentModel },
        "wrong-id",
      );
      respond(request.requestId, { ok: true, value: documentModel });
    } else {
      respond(request.requestId, { ok: true, value: patch }, "wrong-id");
      respond(request.requestId, { ok: true, value: patch });
    }
  });
  const root = await render(host);
  await waitForReview(root);
  const load = root.querySelector<HTMLButtonElement>(
    '[data-file-id="app-file"] button',
  );
  if (load?.textContent?.trim() === "Load file diff")
    await userEvent.click(load);
  await expect
    .poll(() =>
      Array.from(root.querySelectorAll(".line code")).map((line) =>
        line.textContent?.trim(),
      ),
    )
    .toContain("after");

  expect(host.requests.map(({ type }) => type)).toEqual([
    "bootstrap",
    "diff.get",
    "diff.patch",
  ]);
  expect(host.requests.map(({ requestId }) => requestId)).toEqual([
    expect.stringMatching(/^review-\d+$/),
    expect.stringMatching(/^review-\d+$/),
    expect.stringMatching(/^review-\d+$/),
  ]);
  expect(new Set(host.requests.map(({ requestId }) => requestId)).size).toBe(3);
  expect(host.requests[1]?.payload).toEqual({
    repositoryId,
    scope: workingScope,
  });
  expect(host.requests[2]?.payload).toEqual({ snapshotId, fileId });
});

it("authors a comment on the selected changed line and renders the saved thread", async () => {
  const host = createHost((request, respond) => {
    if (request.type === "bootstrap") {
      respond(request.requestId, { ok: true, value: bootstrap() });
    } else if (request.type === "diff.get") {
      respond(request.requestId, { ok: true, value: documentModel });
    } else if (request.type === "diff.patch") {
      respond(request.requestId, { ok: true, value: patch });
    } else {
      respond(request.requestId, { ok: true, value: applyResult(request) });
    }
  });
  const root = await render(host);
  await waitForReview(root);
  const load = root.querySelector<HTMLButtonElement>(
    '[data-file-id="app-file"] button',
  );
  if (load?.textContent?.trim() === "Load file diff")
    await userEvent.click(load);
  await waitForLoadedDocument(root);

  await userEvent.click(button(root, "Select new line 1"));
  await userEvent.click(button(root, "Add comment to selected line"));
  const composer = root.querySelector<HTMLTextAreaElement>(
    'textarea[aria-label="New comment"]',
  );
  expect(composer).not.toBeNull();
  await userEvent.fill(composer!, "Please keep this validation.");
  await userEvent.click(button(root, "Post comment"));

  await expect
    .poll(() => root.textContent)
    .toContain("Please keep this validation.");
  const inlineComment = root.querySelector<HTMLElement>(
    "[data-inline-comment]",
  );
  expect(inlineComment).not.toBeNull();
  expect(
    inlineComment
      ?.closest<HTMLElement>("[data-diff-row]")
      ?.querySelector("code")?.textContent,
  ).toBe("after");
  const apply = host.requests.find(({ type }) => type === "review.apply");
  expect(apply?.payload).toMatchObject({
    sessionId,
    expectedRevision: 0,
    operation: {
      type: "thread.add",
      body: "Please keep this validation.",
      anchor: {
        kind: "range",
        path: "src/after.ts",
        side: "new",
        startLine: 1,
        endLine: 1,
      },
    },
  });
  expect(apply?.payload).not.toHaveProperty("author");
  expect(root.textContent).toContain("src/after.ts · New · 1");
});

it("restores refresh focus after a successful refresh", async () => {
  const host = createHost((request, respond) => {
    if (request.type === "bootstrap")
      respond(request.requestId, { ok: true, value: bootstrap() });
    else if (request.type === "diff.get")
      respond(request.requestId, { ok: true, value: documentModel });
    else respond(request.requestId, { ok: true, value: patch });
  });
  const root = await render(host);
  await waitForReview(root);
  const refresh = button(root, "Refresh review");
  refresh.focus();
  await userEvent.click(refresh);
  await expect
    .poll(() => host.requests.filter(({ type }) => type === "bootstrap").length)
    .toBe(2);
  await expect
    .poll(() => document.activeElement)
    .toBe(button(root, "Refresh review"));
});

it("restores retry focus after a retryable refresh failure and after recovery", async () => {
  let attempts = 0;
  const host = createHost((request, respond) => {
    if (request.type === "bootstrap") {
      attempts++;
      respond(
        request.requestId,
        attempts === 2 ? failure() : { ok: true, value: bootstrap() },
      );
    } else if (request.type === "diff.get") {
      respond(request.requestId, { ok: true, value: documentModel });
    } else respond(request.requestId, { ok: true, value: patch });
  });
  const root = await render(host);
  await waitForReview(root);
  const refresh = button(root, "Refresh review");
  refresh.focus();
  await userEvent.click(refresh);
  await expect.poll(() => root.querySelector('[role="alert"]')).not.toBeNull();
  const retry = button(root, "Retry connection");
  await expect.poll(() => document.activeElement).toBe(retry);
  await userEvent.click(retry);
  await waitForReview(root);
  await expect
    .poll(() => document.activeElement)
    .toBe(button(root, "Refresh review"));
});

it("restores DiffView focus from a retryable document failure after recovery", async () => {
  let diffAttempts = 0;
  const host = createHost((request, respond) => {
    if (request.type === "bootstrap")
      respond(request.requestId, { ok: true, value: bootstrap() });
    else if (request.type === "diff.get") {
      diffAttempts++;
      respond(
        request.requestId,
        diffAttempts === 1 ? failure() : { ok: true, value: documentModel },
      );
    } else respond(request.requestId, { ok: true, value: patch });
  });
  const root = await render(host);
  await expect.poll(() => root.querySelector('[role="alert"]')).not.toBeNull();
  const retry = root.querySelector<HTMLButtonElement>('[role="alert"] button');
  expect(retry).not.toBeNull();
  retry!.focus();
  await userEvent.click(retry!);
  await waitForLoadedDocument(root);
  expect(document.activeElement).toBe(
    root.querySelector('[role="group"][aria-label="Files changed"]'),
  );
});

it("disposes the real transport listener and ignores a late bootstrap after unmount", async () => {
  let pendingRespond: Respond | undefined;
  const host = createHost((request, respond) => {
    if (request.type === "bootstrap") pendingRespond = respond;
  });
  const add = vi.spyOn(window, "addEventListener");
  const remove = vi.spyOn(window, "removeEventListener");
  const root = await render(host);
  await expect.poll(() => host.requests).toHaveLength(1);
  const messageAdds = add.mock.calls.filter(
    ([type]) => type === "message",
  ).length;
  expect(messageAdds).toBeGreaterThan(0);
  await unmount(instance!);
  instance = undefined;
  pendingRespond?.(host.requests[0]!.requestId, {
    ok: true,
    value: bootstrap(),
  });
  await Promise.resolve();
  const messageRemoves = remove.mock.calls.filter(
    ([type]) => type === "message",
  ).length;
  expect(messageRemoves).toBeGreaterThanOrEqual(messageAdds);
  expect(root.textContent).not.toContain("Files changed");
  expect(host.requests.filter(({ type }) => type === "diff.get")).toHaveLength(
    0,
  );
});
