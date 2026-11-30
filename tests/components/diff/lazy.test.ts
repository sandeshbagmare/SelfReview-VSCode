import { afterEach, expect, it, vi } from "vitest";
import { page, userEvent } from "@vitest/browser/context";
import { mount, tick, unmount } from "svelte";
import { fromStore, writable } from "svelte/store";
import DiffView from "../../../src/webview-svelte/diff/DiffView.svelte";
import type {
  DiffViewProps,
  FileRequest,
} from "../../../src/webview-svelte/diff/types";
import type { DiffDocument } from "../../../src/shared/diff";
import type { FileId, SnapshotId } from "../../../src/shared/git";
import { documentModel } from "../../fixtures/diff/views/models";

const summaries = Array.from({ length: 300 }, (_, index) => ({
  snapshotId: documentModel.snapshotId,
  fileId: `lazy-${index}` as FileId,
  newPath: `src/lazy-${index}.ts`,
  status: "modified" as const,
  additions: 1,
  deletions: 0,
  isBinary: false,
}));
const pendingDocument: DiffDocument = { ...documentModel, files: summaries };
let instance: ReturnType<typeof mount> | undefined;
afterEach(async () => {
  if (instance) await unmount(instance);
  instance = undefined;
  document.body.replaceChildren();
  await page.viewport(1200, 800);
});

async function render() {
  await page.viewport(1200, 800);
  const state = fromStore(
    writable<DiffViewProps["document"]>({
      status: "ready",
      value: pendingDocument,
    }),
  );
  const files = fromStore(writable<DiffViewProps["files"]>(new Map()));
  const requests: FileRequest[] = [];
  const props: DiffViewProps = {
    get document() {
      return state.current;
    },
    get files() {
      return files.current;
    },
    mode: "split",
    onRequestDocument: vi.fn(),
    onRequestFile: (request) => {
      requests.push(request);
    },
    onSelect: vi.fn(),
    onModeChange: vi.fn(),
  };
  instance = mount(DiffView, { target: document.body, props });
  await expect
    .poll(() => document.querySelectorAll("article[data-file-id]").length)
    .toBe(300);
  return { state, files, requests };
}
function card(index: number): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    `article[data-file-id="lazy-${index}"]`,
  );
  expect(element).not.toBeNull();
  return element!;
}
function button(element: HTMLElement, label: string): HTMLButtonElement {
  const found = Array.from(element.querySelectorAll("button")).find(
    (value) =>
      value.textContent?.trim() === label ||
      value.getAttribute("aria-label")?.startsWith(label),
  );
  expect(found, label).toBeDefined();
  return found!;
}
// A real browser observer delivery and paint boundary, not simulated geometry or a timer.
async function observed(element: HTMLElement) {
  await new Promise<void>((resolve) => {
    const observer = new IntersectionObserver(() => {
      observer.disconnect();
      resolve();
    });
    observer.observe(element);
  });
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await tick();
}

it("requests only viewport-intersecting identities among 300 default-expanded pending cards", async () => {
  const { requests } = await render();
  const visible = new Set(
    Array.from(document.querySelectorAll<HTMLElement>("article[data-file-id]"))
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return (
          rect.bottom > 0 &&
          rect.top < innerHeight &&
          rect.right > 0 &&
          rect.left < innerWidth
        );
      })
      .map((element) => element.dataset.fileId),
  );
  expect(visible.size).toBeGreaterThan(0);
  expect(visible.size).toBeLessThan(300);
  expect(
    Array.from(
      document.querySelectorAll(
        "article[data-file-id] button[aria-expanded='true']",
      ),
    ),
  ).toHaveLength(300);
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  await observed(card(0));
  expect(requests.every((request) => visible.has(request.fileId))).toBe(true);
  expect(
    requests.every((request) => request.snapshotId === "views-snapshot"),
  ).toBe(true);
  expect(new Set(requests.map((request) => request.fileId)).size).toBe(
    requests.length,
  );
  card(299).scrollIntoView({ block: "center" });
  await expect
    .poll(() => requests.some((request) => request.fileId === "lazy-299"))
    .toBe(true);
  expect(requests.length).toBeLessThan(300);
});

it("does not request a collapsed pending card when scrolling it into view", async () => {
  const { requests } = await render();
  // Focusing and keyboard activation avoids click auto-scroll revealing the card first.
  const toggle = button(card(299), "Collapse file");
  toggle.focus({ preventScroll: true });
  await userEvent.keyboard("{Enter}");
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  card(299).scrollIntoView({ block: "center" });
  await observed(card(299));
  expect(requests.filter((request) => request.fileId === "lazy-299")).toEqual(
    [],
  );
  await userEvent.click(toggle);
  await expect
    .poll(
      () => requests.filter((request) => request.fileId === "lazy-299").length,
    )
    .toBe(1);
});

it("deduplicates repeated real observer visibility while a request remains pending", async () => {
  const { requests } = await render();
  await expect
    .poll(() => requests.some((request) => request.fileId === "lazy-0"))
    .toBe(true);
  card(299).scrollIntoView({ block: "center" });
  await observed(card(299));
  card(0).scrollIntoView({ block: "center" });
  await observed(card(0));
  expect(requests.filter((request) => request.fileId === "lazy-0")).toEqual([
    { snapshotId: "views-snapshot", fileId: "lazy-0" },
  ]);
});

it("retries only by explicit action and keeps each pending retry bounded", async () => {
  const { files, requests } = await render();
  await expect
    .poll(() => requests.some((request) => request.fileId === "lazy-0"))
    .toBe(true);
  files.current = new Map([
    [
      summaries[0]!.fileId,
      {
        status: "error",
        error: {
          code: "ioFailure",
          messageKey: "diff.loadError",
          retryable: true,
        },
      },
    ],
  ]);
  await tick();
  await observed(card(0));
  expect(
    requests.filter((request) => request.fileId === "lazy-0"),
  ).toHaveLength(1);
  await userEvent.click(button(card(0), "Retry"));
  expect(
    requests.filter((request) => request.fileId === "lazy-0"),
  ).toHaveLength(2);
  card(299).scrollIntoView({ block: "center" });
  await observed(card(299));
  card(0).scrollIntoView({ block: "center" });
  await observed(card(0));
  expect(
    requests.filter((request) => request.fileId === "lazy-0"),
  ).toHaveLength(2);
});

it("uses only the new document identity after reset with an old offscreen card pending", async () => {
  const { state, requests } = await render();
  await observed(card(0));
  const boundary = requests.length;
  const nextSnapshot = "lazy-next" as SnapshotId;
  state.current = {
    status: "ready",
    value: {
      ...pendingDocument,
      snapshotId: nextSnapshot,
      files: summaries.map((summary) => ({
        ...summary,
        snapshotId: nextSnapshot,
      })),
    },
  };
  await tick();
  card(299).scrollIntoView({ block: "center" });
  await expect
    .poll(() =>
      requests.slice(boundary).some((request) => request.fileId === "lazy-299"),
    )
    .toBe(true);
  await observed(card(299));
  expect(
    requests
      .slice(boundary)
      .every((request) => request.snapshotId === nextSnapshot),
  ).toBe(true);
});

it("shares pending identity across repeated tree reveal and real observer delivery", async () => {
  const { requests } = await render();
  const reveal = document.querySelector<HTMLButtonElement>(
    'nav[aria-label="Changed files"] button[title="src/lazy-299.ts"]',
  );
  expect(reveal).not.toBeNull();
  reveal!.focus({ preventScroll: true });
  await userEvent.keyboard("{Enter}{Enter}");
  await observed(card(299));
  expect(requests.filter((request) => request.fileId === "lazy-299")).toEqual([
    { snapshotId: "views-snapshot", fileId: "lazy-299" },
  ]);
  card(0).scrollIntoView({ block: "center" });
  await observed(card(0));
  reveal!.focus({ preventScroll: true });
  await userEvent.keyboard("{Enter}");
  await observed(card(299));
  expect(
    requests.filter((request) => request.fileId === "lazy-299"),
  ).toHaveLength(1);
});
