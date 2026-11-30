import { expect, it, vi } from "vitest";
import { render } from "svelte/server";
import DiffView from "../../../../src/webview-svelte/diff/DiffView.svelte";
import type { DiffViewProps } from "../../../../src/webview-svelte/diff/types";
import {
  documentModel,
  fileId,
  model,
} from "../../../fixtures/diff/views/models";
import type { SnapshotId } from "../../../../src/shared/git";

function props(overrides: Partial<DiffViewProps> = {}): DiffViewProps {
  return {
    document: { status: "ready", value: documentModel },
    files: new Map([[fileId, { status: "ready", value: model }]]),
    mode: "split",
    onRequestDocument: vi.fn(),
    onRequestFile: vi.fn(),
    onSelect: vi.fn(),
    onModeChange: vi.fn(),
    ...overrides,
  };
}
function html(overrides: Partial<DiffViewProps> = {}) {
  return render(DiffView, { props: props(overrides) }).body;
}
it("renders the changed files region for an accepted empty document", () => {
  const output = html({
    document: { status: "ready", value: { ...documentModel, files: [] } },
  });
  expect(output).toContain('aria-label="Files changed"');
  expect(output).toContain("No changed files.");
});
it.each(["split", "unified"] as const)(
  "escapes hostile source and both rename paths in %s",
  (mode) => {
    const output = html({ mode });
    expect(output).toContain(
      '&lt;img src=x onerror="globalThis.compromised=true"> &amp; source',
    );
    expect(output).toContain("src/&lt;svg onload=alert(1)>.ts");
    expect(output).toContain("src/before.ts");
    expect(output).not.toContain("<img");
    expect(output).not.toContain("<svg onload=alert(1)>");
    expect(output).toContain("Renamed");
  },
);
it.each(["split", "unified"] as const)(
  "retains both context gutters and real source coordinates in %s",
  (mode) => {
    const output = html({ mode });
    expect(output).toContain('aria-label="Select old line 1"');
    expect(output).toContain('aria-label="Select new line 1"');
    expect(output).toContain('aria-label="Select old line 2"');
    expect(output).toContain('aria-label="Select new line 2"');
    expect(output).toContain('aria-label="Select new line 3"');
    expect(output).not.toContain('aria-label="Select old line 3"');
    expect(output).not.toContain('data-source-line="0"');
    expect(output).toContain("No newline at end of file");
    expect(output).toContain("Syntax highlighting is unavailable.");
  },
);
it.each([
  [{ status: "notLoaded" }, "Diff has not been loaded."],
  [{ status: "loading" }, "Loading diff…"],
  [
    {
      status: "error",
      error: {
        code: "ioFailure",
        messageKey: "unknown.hostile",
        retryable: true,
      },
    },
    "Could not load the diff.",
  ],
] as const)("renders explicit document load state %j", (document, text) => {
  const output = html({ document });
  expect(output).toContain(text);
  expect(output).not.toContain("unknown.hostile");
  expect(output).not.toContain("data-source-line=");
});
it.each([
  [{ status: "notLoaded" }, "File diff has not been loaded."],
  [{ status: "loading" }, "Loading file diff…"],
  [
    {
      status: "error",
      error: {
        code: "ioFailure",
        messageKey: "unknown.hostile",
        retryable: false,
      },
    },
    "Could not load the diff.",
  ],
] as const)("renders explicit file load state %j", (state, text) => {
  const output = html({ files: new Map([[fileId, state]]) });
  expect(output).toContain(text);
  expect(output).not.toContain("unknown.hostile");
  expect(output).not.toContain("data-source-line=");
});
it("rejects a ready patch from an earlier snapshot rather than exposing its source", () => {
  const output = html({
    files: new Map([
      [
        fileId,
        {
          status: "ready",
          value: { ...model, snapshotId: "older" as SnapshotId },
        },
      ],
    ]),
  });
  expect(output).not.toContain("globalThis.compromised");
  expect(output).not.toContain("data-source-line=");
});
it("does not emit host or source callbacks during static render", () => {
  const input = props();
  render(DiffView, { props: input });
  expect(input.onRequestFile).not.toHaveBeenCalled();
  expect(input.onRequestDocument).not.toHaveBeenCalled();
  expect(input.onSelect).not.toHaveBeenCalled();
  expect(input.onModeChange).not.toHaveBeenCalled();
});
