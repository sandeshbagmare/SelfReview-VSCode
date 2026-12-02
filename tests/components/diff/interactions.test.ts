import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "@vitest/browser/context";
import { mount, tick, unmount } from "svelte";
import { fromStore, writable } from "svelte/store";
import DiffView from "../../../src/webview-svelte/diff/DiffView.svelte";
import type {
  DiffMode,
  DiffViewProps,
} from "../../../src/webview-svelte/diff/types";
import { documentModel, fileId, model } from "../../fixtures/diff/views/models";

let instance: ReturnType<typeof mount> | undefined;
let target: HTMLDivElement | undefined;
beforeEach(async () => {
  await page.viewport(1200, 800);
});
afterEach(async () => {
  if (instance) await unmount(instance);
  instance = undefined;
  document.body.replaceChildren();
  target = undefined;
  await page.viewport(1200, 800);
});

function render(initialMode: DiffMode) {
  const mode = fromStore(writable<DiffMode>(initialMode));
  const selection = fromStore(writable<DiffViewProps["selection"]>(undefined));
  const onSelect = vi.fn((value: NonNullable<DiffViewProps["selection"]>) => {
    selection.current = value;
  });
  const onModeChange = vi.fn((value: DiffMode) => {
    mode.current = value;
  });
  const props: DiffViewProps = {
    document: { status: "ready", value: documentModel },
    files: new Map([[fileId, { status: "ready", value: model }]]),
    get mode() {
      return mode.current;
    },
    get selection() {
      return selection.current;
    },
    onRequestDocument: vi.fn(),
    onRequestFile: vi.fn(),
    onSelect,
    onModeChange,
  };
  target = document.createElement("div");
  document.body.append(target);
  instance = mount(DiffView, { target, props });
  return { onSelect, onModeChange };
}

function componentRoot(): HTMLDivElement {
  expect(target).toBeDefined();
  return target!;
}

function cell(row: string, side: "old" | "new") {
  const element = componentRoot().querySelector<HTMLButtonElement>(
    `button[data-row-id="${row}"][data-side="${side}"]`,
  );
  expect(element).not.toBeNull();
  return element!;
}

it.each(["split", "unified"] as const)(
  "selects literal old/new context coordinates by click in %s",
  async (mode) => {
    const { onSelect } = render(mode);
    await tick();
    await userEvent.click(cell("h0:r0", "old"));
    expect(onSelect.mock.calls).toEqual([
      [
        {
          snapshotId: "views-snapshot",
          fileId: "views-file",
          hunkId: "h0",
          rowId: "h0:r0",
          side: "old",
          line: 1,
        },
      ],
    ]);
    await userEvent.click(cell("h0:r0", "new"));
    expect(onSelect.mock.calls[1]).toEqual([
      {
        snapshotId: "views-snapshot",
        fileId: "views-file",
        hunkId: "h0",
        rowId: "h0:r0",
        side: "new",
        line: 1,
      },
    ]);
    expect(onSelect).toHaveBeenCalledTimes(2);
  },
);

it.each(["split", "unified"] as const)(
  "activates deletion with Enter and addition with Space exactly once in %s",
  async (mode) => {
    const { onSelect } = render(mode);
    await tick();
    cell("h0:r1", "old").focus();
    await userEvent.keyboard("{Enter}");
    expect(onSelect.mock.calls).toEqual([
      [
        {
          snapshotId: "views-snapshot",
          fileId: "views-file",
          hunkId: "h0",
          rowId: "h0:r1",
          side: "old",
          line: 2,
        },
      ],
    ]);
    cell("h0:r2", "new").focus();
    await userEvent.keyboard(" ");
    expect(onSelect.mock.calls[1]).toEqual([
      {
        snapshotId: "views-snapshot",
        fileId: "views-file",
        hunkId: "h0",
        rowId: "h0:r2",
        side: "new",
        line: 2,
      },
    ]);
    expect(onSelect).toHaveBeenCalledTimes(2);
  },
);

it("keeps split gaps and EOF annotations outside source selection", async () => {
  const { onSelect } = render("split");
  await tick();
  const gaps = Array.from(
    componentRoot().querySelectorAll<HTMLElement>("[data-gap]"),
  );
  expect(gaps.length).toBeGreaterThan(0);
  for (const gap of gaps) {
    expect(gap.matches("button, [role=button], [tabindex='0']")).toBe(false);
    expect(
      gap.querySelector("button, [role=button], [tabindex='0']"),
    ).toBeNull();
    await userEvent.click(gap);
  }
  const annotation = Array.from(
    componentRoot().querySelectorAll<HTMLElement>("[data-eof]"),
  ).find((element) => element.textContent?.includes("newline"));
  expect(annotation).toBeDefined();
  expect(
    annotation!.querySelector("button, [role=button], [tabindex='0']"),
  ).toBeNull();
  await userEvent.click(annotation!);
  expect(onSelect).not.toHaveBeenCalled();
  await userEvent.click(cell("h0:r3", "new"));
  expect(onSelect.mock.calls).toEqual([
    [
      {
        snapshotId: "views-snapshot",
        fileId: "views-file",
        hunkId: "h0",
        rowId: "h0:r3",
        side: "new",
        line: 3,
      },
    ],
  ]);
});

it("preserves physical selection and toggle focus across controlled mode changes", async () => {
  const { onSelect, onModeChange } = render("split");
  await tick();
  await userEvent.click(cell("h0:r1", "old"));
  for (const [label, mode] of [
    ["Unified", "unified"],
    ["Split", "split"],
  ] as const) {
    const toggle = Array.from(
      componentRoot().querySelectorAll<HTMLButtonElement>("button"),
    ).find((element) => element.textContent?.trim() === label);
    expect(toggle).toBeDefined();
    await userEvent.click(toggle!);
    await tick();
    expect(onModeChange).toHaveBeenLastCalledWith(mode);
    expect(document.activeElement).toBe(toggle);
    expect(toggle!.getAttribute("aria-pressed")).toBe("true");
    expect(cell("h0:r1", "old").getAttribute("aria-pressed")).toBe("true");
  }
  expect(onSelect.mock.calls).toEqual([
    [
      {
        snapshotId: "views-snapshot",
        fileId: "views-file",
        hunkId: "h0",
        rowId: "h0:r1",
        side: "old",
        line: 2,
      },
    ],
  ]);
});
