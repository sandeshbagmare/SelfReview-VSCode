import { afterEach, expect, it, vi } from "vitest";
import { page, userEvent } from "@vitest/browser/context";
import { mount, unmount } from "svelte";
import DiffView from "../../../src/webview-svelte/diff/DiffView.svelte";
import type { DiffViewProps } from "../../../src/webview-svelte/diff/types";
import type { DiffFileModel } from "../../../src/shared/diff";
import { documentModel, model, fileId } from "../../fixtures/diff/views/models";

const longLine = "0123456789".repeat(160);
const geometryModel: DiffFileModel = {
  ...model,
  additions: 2,
  deletions: 1,
  patchText:
    "@@ -1,3 +1,4 @@\n context\n after\n-" +
    longLine +
    "\n+" +
    longLine +
    "\n+tail\n\\ No newline at end of file\n",
  hunks: [
    {
      ...model.hunks[0]!,
      oldCount: 3,
      newCount: 4,
      rows: [
        {
          id: "geometry:0",
          kind: "context",
          oldLine: 1,
          newLine: 1,
          text: "context",
          noFinalNewline: false,
        },
        {
          id: "geometry:4",
          kind: "context",
          oldLine: 2,
          newLine: 2,
          text: "after",
          noFinalNewline: false,
        },
        {
          id: "geometry:1",
          kind: "delete",
          oldLine: 3,
          newLine: null,
          text: longLine,
          noFinalNewline: false,
        },
        {
          id: "geometry:2",
          kind: "add",
          oldLine: null,
          newLine: 3,
          text: longLine,
          noFinalNewline: false,
        },
        {
          id: "geometry:3",
          kind: "add",
          oldLine: null,
          newLine: 4,
          text: "tail",
          noFinalNewline: true,
        },
      ],
    },
  ],
};
let instance: ReturnType<typeof mount> | undefined;
afterEach(async () => {
  if (instance) await unmount(instance);
  instance = undefined;
  document.body.replaceChildren();
  await page.viewport(1200, 800);
});
async function render(mode: "split" | "unified" = "split") {
  await page.viewport(1200, 800);
  const props: DiffViewProps = {
    document: {
      status: "ready",
      value: { ...documentModel, files: [geometryModel] },
    },
    files: new Map([[fileId, { status: "ready", value: geometryModel }]]),
    mode,
    onRequestDocument: vi.fn(),
    onRequestFile: vi.fn(),
    onSelect: vi.fn(),
    onModeChange: vi.fn(),
  };
  instance = mount(DiffView, { target: document.body, props });
  await expect
    .poll(() =>
      document.querySelector('[data-row-id="geometry:4"][data-side="new"]'),
    )
    .not.toBeNull();
  await layout();
  return props;
}
async function layout() {
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}
function element(selector: string): HTMLElement {
  const value = document.querySelector<HTMLElement>(selector);
  expect(value, selector).not.toBeNull();
  return value!;
}
function line(id: string, side: "old" | "new") {
  return element(`div[data-row-id="${id}"][data-side="${side}"]`);
}
function close(a: number, b: number) {
  expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
}

it("keeps paired rows aligned through an unmatched addition and EOF annotation", async () => {
  await render();
  for (const [oldId, newId] of [
    ["geometry:0", "geometry:0"],
    ["geometry:1", "geometry:2"],
    ["geometry:4", "geometry:4"],
  ]) {
    const oldRect = line(oldId!, "old").getBoundingClientRect();
    const newRect = line(newId!, "new").getBoundingClientRect();
    expect(oldRect.height).toBeGreaterThan(0);
    close(oldRect.top, newRect.top);
    close(oldRect.height, newRect.height);
  }
  const oldPane = element('[data-diff-scroll="old"]');
  const newPane = element('[data-diff-scroll="new"]');
  close(oldPane.scrollHeight, newPane.scrollHeight);
  expect(newPane.getBoundingClientRect().bottom).toBeGreaterThan(
    line("geometry:3", "new").getBoundingClientRect().bottom,
  );
});

it("preserves long source lines and sticky line-number gutters during horizontal scrolling", async () => {
  await render();
  const pane = element('[data-diff-scroll="new"]');
  const source = line("geometry:2", "new");
  expect(source.querySelector("code")?.textContent).toBe(longLine);
  expect(pane.scrollWidth).toBeGreaterThan(pane.clientWidth + 200);
  const gutter = element(
    'button[data-row-id="geometry:2"][data-side="new"][data-line]',
  );
  const before = gutter.getBoundingClientRect().left;
  const height = source.getBoundingClientRect().height;
  pane.scrollLeft = 180;
  pane.dispatchEvent(new Event("scroll"));
  await layout();
  expect(pane.scrollLeft).toBe(180);
  close(gutter.getBoundingClientRect().left, before);
  close(source.getBoundingClientRect().height, height);
  expect(source.querySelector("code")?.textContent).toBe(longLine);
});

it("synchronizes horizontal scrolling in both directions without recursive event storms", async () => {
  await render();
  const oldPane = element('[data-diff-scroll="old"]');
  const newPane = element('[data-diff-scroll="new"]');
  let events = 0;
  const count = () => {
    events++;
  };
  oldPane.addEventListener("scroll", count);
  newPane.addEventListener("scroll", count);
  try {
    oldPane.scrollLeft = 140;
    oldPane.dispatchEvent(new Event("scroll"));
    await expect.poll(() => newPane.scrollLeft).toBe(140);
    await layout();
    newPane.scrollLeft = 70;
    newPane.dispatchEvent(new Event("scroll"));
    await expect.poll(() => oldPane.scrollLeft).toBe(70);
    await layout();
    expect(events).toBeLessThanOrEqual(12);
  } finally {
    oldPane.removeEventListener("scroll", count);
    newPane.removeEventListener("scroll", count);
  }
});

it("keeps a unified source anchor visible and keyboard reachable below 900px", async () => {
  await render("unified");
  await page.viewport(899, 700);
  await layout();
  const gutter = element(
    'button[data-row-id="geometry:4"][data-side="new"][data-line]',
  );
  gutter.focus();
  await userEvent.keyboard("{Enter}");
  expect(document.activeElement).toBe(gutter);
  const rect = gutter.getBoundingClientRect();
  expect(rect.width).toBeGreaterThan(0);
  expect(rect.height).toBeGreaterThan(0);
  expect(rect.left).toBeGreaterThanOrEqual(0);
  expect(rect.right).toBeLessThanOrEqual(899);
  expect(rect.top).toBeGreaterThanOrEqual(0);
  expect(rect.bottom).toBeLessThanOrEqual(700);
});

it("opens the narrow file drawer by keyboard and returns focus after Escape", async () => {
  await render("unified");
  await page.viewport(899, 700);
  await layout();
  const toggle = element(
    "button[data-diff-drawer-toggle]",
  ) as HTMLButtonElement;
  expect(toggle.getAttribute("aria-label")).toBe("Show files");
  const drawer = element("aside");
  expect(
    drawer.querySelector('nav[aria-label="Changed files"]'),
  ).not.toBeNull();
  expect(toggle!.getAttribute("aria-expanded")).toBe("false");
  toggle!.focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => toggle!.getAttribute("aria-expanded")).toBe("true");
  await layout();
  const rect = drawer!.getBoundingClientRect();
  expect(rect.width).toBeGreaterThan(0);
  expect(rect.left).toBeGreaterThanOrEqual(0);
  expect(rect.right).toBeLessThanOrEqual(899);
  const firstAction = drawer!.querySelector<HTMLElement>(
    'button, input, [tabindex="0"]',
  );
  expect(firstAction).not.toBeNull();
  firstAction!.focus();
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => toggle!.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(toggle);
  const closedRect = drawer!.getBoundingClientRect();
  const style = getComputedStyle(drawer!);
  expect(
    style.display === "none" ||
      style.visibility === "hidden" ||
      closedRect.width === 0 ||
      closedRect.right <= 0 ||
      closedRect.left >= 899,
  ).toBe(true);
});

it("keeps the longer pane at its own offset when the other source has no overflow", async () => {
  await page.viewport(1200, 800);
  const uneven: DiffFileModel = {
    ...geometryModel,
    hunks: geometryModel.hunks.map((h) => ({
      ...h,
      rows: h.rows.map((row) =>
        row.kind === "add" ? { ...row, text: "short" } : row,
      ),
    })),
  };
  instance = mount(DiffView, {
    target: document.body,
    props: {
      document: {
        status: "ready",
        value: { ...documentModel, files: [uneven] },
      },
      files: new Map([[fileId, { status: "ready", value: uneven }]]),
      mode: "split",
      onRequestDocument: vi.fn(),
      onRequestFile: vi.fn(),
      onSelect: vi.fn(),
      onModeChange: vi.fn(),
    },
  });
  await layout();
  const oldPane = element('[data-diff-scroll="old"]');
  const newPane = element('[data-diff-scroll="new"]');
  expect(oldPane.scrollWidth - oldPane.clientWidth).toBeGreaterThan(500);
  expect(newPane.scrollWidth - newPane.clientWidth).toBeLessThan(100);
  oldPane.scrollLeft = 500;
  oldPane.dispatchEvent(new Event("scroll"));
  await layout();
  expect(oldPane.scrollLeft).toBe(500);
  expect(newPane.scrollLeft).toBeLessThanOrEqual(
    newPane.scrollWidth - newPane.clientWidth,
  );
  await layout();
  expect(oldPane.scrollLeft).toBe(500);
});

it("preserves the exact second-file gutter across narrow and wide resize with repeated row IDs", async () => {
  await page.viewport(1200, 800);
  const second = {
    ...geometryModel,
    fileId: "geometry-second" as typeof fileId,
    oldPath: "other/old.ts",
    newPath: "other/new.ts",
  };
  const onSelect = vi.fn();
  instance = mount(DiffView, {
    target: document.body,
    props: {
      document: {
        status: "ready",
        value: { ...documentModel, files: [geometryModel, second] },
      },
      files: new Map([
        [fileId, { status: "ready", value: geometryModel }],
        [second.fileId, { status: "ready", value: second }],
      ]),
      mode: "split",
      onRequestDocument: vi.fn(),
      onRequestFile: vi.fn(),
      onSelect,
      onModeChange: vi.fn(),
    },
  });
  await layout();
  const selector =
    'article[data-file-id="geometry-second"] button[data-row-id="geometry:4"][data-side="old"][data-line="2"]';
  const gutter = element(selector);
  gutter.focus();
  expect(document.activeElement).toBe(gutter);
  await page.viewport(899, 700);
  await layout();
  await expect
    .poll(() => document.activeElement === document.querySelector(selector))
    .toBe(true);
  await page.viewport(1200, 800);
  await layout();
  await expect
    .poll(() => document.activeElement === document.querySelector(selector))
    .toBe(true);
  await userEvent.keyboard("{Enter}");
  expect(onSelect).toHaveBeenLastCalledWith({
    snapshotId: "views-snapshot",
    fileId: "geometry-second",
    hunkId: "h0",
    rowId: "geometry:4",
    side: "old",
    line: 2,
  });
});
