import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "@vitest/browser/context";
import { mount, tick, unmount } from "svelte";
import { fromStore, writable } from "svelte/store";
import DiffView from "../../../src/webview-svelte/diff/DiffView.svelte";
import type {
  DiffViewProps,
  LoadState,
} from "../../../src/webview-svelte/diff/types";
import type { DiffDocument, DiffFileModel } from "../../../src/shared/diff";
import type {
  FileId,
  HunkId,
  RepositoryId,
  SnapshotId,
} from "../../../src/shared/git";
import type { SourceSelection } from "../../../src/diff/viewModel";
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

const selection: SourceSelection = {
  snapshotId: "views-snapshot" as SnapshotId,
  fileId: "views-file" as FileId,
  hunkId: "h0" as HunkId,
  rowId: "h0:r2",
  side: "new",
  line: 2,
};
function render(initialModel = model, initialSelection?: SourceSelection) {
  const state = fromStore(
    writable({
      document: {
        status: "ready",
        value: documentModel,
      } as LoadState<DiffDocument>,
      files: new Map<FileId, LoadState<DiffFileModel>>([
        [fileId, { status: "ready", value: initialModel }],
      ]),
      selection: initialSelection,
    }),
  );
  const props: DiffViewProps = {
    get document() {
      return state.current.document;
    },
    get files() {
      return state.current.files;
    },
    get selection() {
      return state.current.selection;
    },
    mode: "unified",
    onRequestDocument: vi.fn(),
    onRequestFile: vi.fn(),
    onSelect: vi.fn(),
    onModeChange: vi.fn(),
    onToggleFile: vi.fn(),
  };
  target = document.createElement("div");
  document.body.append(target);
  instance = mount(DiffView, { target, props });
  return { state, props };
}
function componentRoot(): HTMLDivElement {
  expect(target).toBeDefined();
  return target!;
}
function element<T extends HTMLElement = HTMLElement>(selector: string): T {
  const result = componentRoot().querySelector<T>(selector);
  expect(result, selector).not.toBeNull();
  return result!;
}
function selectedLines() {
  return componentRoot().querySelectorAll(
    'button[data-row-id][data-side][aria-pressed="true"]',
  );
}
function expectNoSelectionEffects(props: DiffViewProps) {
  expect(props.onSelect).not.toHaveBeenCalled();
  expect(props.onModeChange).not.toHaveBeenCalled();
  expect(props.onToggleFile).not.toHaveBeenCalled();
}

it.each([
  [
    "snapshot",
    {
      ...documentModel,
      snapshotId: "state-next-snapshot" as SnapshotId,
      files: [{ ...model, snapshotId: "state-next-snapshot" as SnapshotId }],
    },
  ],
  [
    "repository",
    { ...documentModel, repositoryId: "state-next-repository" as RepositoryId },
  ],
] as const)(
  "resets card collapse, folder collapse and filter on %s identity change",
  async (_identity, nextDocument) => {
    const { state, props } = render();
    await tick();
    await userEvent.click(
      element<HTMLButtonElement>(
        '[data-file-id="views-file"] button[aria-expanded]',
      ),
    );
    expect(
      element('[data-file-id="views-file"] button[aria-expanded]').getAttribute(
        "aria-expanded",
      ),
    ).toBe("false");
    await userEvent.click(
      element<HTMLButtonElement>(
        'nav[aria-label="Changed files"] button[aria-label$=": src"]',
      ),
    );
    expect(
      element(
        'nav[aria-label="Changed files"] button[aria-label$=": src"]',
      ).getAttribute("aria-expanded"),
    ).toBe("false");
    const filter = element<HTMLInputElement>(
      'nav[aria-label="Changed files"] label input[type="search"]',
    );
    await userEvent.fill(filter, "no-file-can-match-this");
    state.current = {
      ...state.current,
      document: { status: "ready", value: nextDocument },
      files: new Map([
        [
          fileId,
          {
            status: "ready",
            value: { ...model, snapshotId: nextDocument.snapshotId },
          },
        ],
      ]),
    };
    await tick();
    expect(
      element<HTMLInputElement>(
        'nav[aria-label="Changed files"] label input[type="search"]',
      ).value,
    ).toBe("");
    expect(
      element(
        'nav[aria-label="Changed files"] button[aria-label$=": src"]',
      ).getAttribute("aria-expanded"),
    ).toBe("true");
    expect(
      element('[data-file-id="views-file"] button[aria-expanded]').getAttribute(
        "aria-expanded",
      ),
    ).toBe("true");
    expect(componentRoot().querySelector(".line code")?.textContent).toBe(
      "context",
    );
    expect(props.onSelect).not.toHaveBeenCalled();
    expect(props.onModeChange).not.toHaveBeenCalled();
  },
);

it.each([
  ["snapshot", { ...model, snapshotId: "stale-snapshot" as SnapshotId }],
  ["file", { ...model, fileId: "wrong-file" as FileId }],
] as const)(
  "rejects ready model with incompatible %s identity",
  async (_identity, incompatible) => {
    const { props } = render(incompatible);
    await tick();
    expect(componentRoot().querySelector(".line code")).toBeNull();
    expect(componentRoot().textContent).not.toContain(
      '<img src=x onerror="globalThis.compromised=true"> & source',
    );
    expect(selectedLines()).toHaveLength(0);
    expectNoSelectionEffects(props);
  },
);

it.each([
  ["snapshot", { ...selection, snapshotId: "old-snapshot" as SnapshotId }],
  ["file", { ...selection, fileId: "absent-file" as FileId }],
  ["row", { ...selection, rowId: "missing-row" }],
  ["physical line", { ...selection, line: 99 }],
] as const)(
  "suppresses stale selected %s without emitting callbacks",
  async (_identity, incompatible) => {
    const { props } = render(model, incompatible);
    await tick();
    expect(componentRoot().querySelector(".line code")).not.toBeNull();
    expect(selectedLines()).toHaveLength(0);
    expectNoSelectionEffects(props);
  },
);

it("reveals a selected file hidden by collapse and filtering without synthesizing selection", async () => {
  const { state, props } = render();
  await tick();
  await userEvent.click(
    element<HTMLButtonElement>(
      '[data-file-id="views-file"] button[aria-expanded]',
    ),
  );
  await userEvent.fill(
    element<HTMLInputElement>(
      'nav[aria-label="Changed files"] label input[type="search"]',
    ),
    "no-file-can-match-this",
  );
  vi.mocked(props.onToggleFile!).mockClear();
  state.current = { ...state.current, selection };
  await tick();
  const selected = element<HTMLButtonElement>(
    'button[data-row-id="h0:r2"][data-side="new"]',
  );
  expect(selected.getAttribute("aria-pressed")).toBe("true");
  expect(selected.getClientRects().length).toBeGreaterThan(0);
  expect(
    element('[data-file-id="views-file"] button[aria-expanded]').getAttribute(
      "aria-expanded",
    ),
  ).toBe("true");
  expectNoSelectionEffects(props);
});

it("clears previously selected line when the document snapshot changes", async () => {
  const { state, props } = render(model, selection);
  await tick();
  expect(selectedLines()).toHaveLength(1);
  state.current = {
    ...state.current,
    document: {
      status: "ready",
      value: {
        ...documentModel,
        snapshotId: "state-next-snapshot" as SnapshotId,
        files: [{ ...model, snapshotId: "state-next-snapshot" as SnapshotId }],
      },
    },
    files: new Map([
      [
        fileId,
        {
          status: "ready",
          value: { ...model, snapshotId: "state-next-snapshot" as SnapshotId },
        },
      ],
    ]),
  };
  await tick();
  expect(componentRoot().querySelector(".line code")).not.toBeNull();
  expect(selectedLines()).toHaveLength(0);
  expectNoSelectionEffects(props);
});
