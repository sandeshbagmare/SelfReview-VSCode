import { expect, it } from "vitest";
import { render } from "svelte/server";
import DiffView from "../../../../src/webview-svelte/diff/DiffView.svelte";
import type { DiffViewProps } from "../../../../src/webview-svelte/diff/types";
import type { DiffFileModel } from "../../../../src/shared/diff";
import type { ReviewError } from "../../../../src/shared/result";
import {
  documentModel,
  fileId,
  hostile,
  model,
} from "../../../fixtures/diff/views/models";

const noop = () => {};
function input(value: DiffFileModel): DiffViewProps {
  return {
    document: { status: "ready", value: { ...documentModel, files: [value] } },
    files: new Map([[fileId, { status: "ready", value }]]),
    mode: "split",
    onRequestDocument: noop,
    onRequestFile: noop,
    onSelect: noop,
    onModeChange: noop,
  };
}

// Catches raw HTML rendering and path-to-link promotion at the view boundary.
it.each(["split", "unified"] as const)(
  "keeps quoted rename paths and URL-shaped source literal in %s",
  (mode) => {
    const source = '<a href="javascript:alert(9)">"quoted" & \\ slash</a>';
    const value: DiffFileModel = {
      ...model,
      oldPath: 'old/"quote"\\name\n<img src=x onerror=alert(8)>.ts',
      newPath: "javascript:alert(7)/<script>alert(6)</script>.ts",
      patchText: model.patchText.replace(hostile, source),
      hunks: model.hunks.map((hunk) => ({
        ...hunk,
        rows: hunk.rows.map((row) =>
          row.text === hostile ? { ...row, text: source } : { ...row },
        ),
      })),
    };
    const output = render(DiffView, { props: { ...input(value), mode } }).body;
    expect(output).toContain(
      '&lt;a href="javascript:alert(9)">"quoted" &amp; \\ slash&lt;/a>',
    );
    expect(output).toContain(
      'old/"quote"\\name\n&lt;img src=x onerror=alert(8)>.ts',
    );
    expect(output).toContain(
      "javascript:alert(7)/&lt;script>alert(6)&lt;/script>.ts",
    );
    expect(output).not.toMatch(/<(?:script|img|a)\b/i);
    expect(output).not.toMatch(
      /<[a-z][^>]*\s(?:href|src)\s*=\s*["']?javascript:/i,
    );
  },
);

// Catches treating literal filenames as inherited object properties or dropping them.
it.each(["__proto__", "constructor"])(
  "renders %s as a literal rename label",
  (label) => {
    const value = { ...model, oldPath: label, newPath: `${label}/renamed.ts` };
    const output = render(DiffView, { props: input(value) }).body;
    expect(output).toContain(label);
    expect(output).toContain(`${label}/renamed.ts`);
    expect(output).toContain("Renamed");
    expect(output).not.toContain("[object Object]");
    expect(output).not.toContain("function Object");
  },
);

// Catches unknown-key passthrough, prototype lookup, and accidental details rendering.
it.each([
  "__proto__",
  "constructor",
  '<script>private-error</script>\\trace\n"secret"',
])("uses a safe localized fallback for unknown error key %s", (messageKey) => {
  const error: ReviewError = {
    code: "ioFailure",
    messageKey,
    retryable: false,
    details: {
      stack: "PRIVATE_STACK at /private/repository.ts:42",
      command: "PRIVATE_GIT_COMMAND",
      url: "javascript:PRIVATE_URL",
    },
  };
  for (const scope of ["document", "file"] as const) {
    const props = input(model);
    const output = render(DiffView, {
      props:
        scope === "document"
          ? { ...props, document: { status: "error", error } }
          : {
              ...props,
              files: new Map([[fileId, { status: "error", error }]]),
            },
    }).body;
    expect(output).toContain("Could not load the diff.");
    expect(output).not.toContain(messageKey);
    expect(output).not.toContain("PRIVATE_");
    expect(output).not.toContain("ioFailure");
    expect(output).not.toContain("[object Object]");
    expect(output).not.toMatch(/<script\b/i);
  }
});

// Catches in-place sorting, source normalization, or mutation of caller-owned data.
it("preserves frozen source models and caller map entries across both render modes", () => {
  const value = structuredClone(model);
  for (const hunk of value.hunks) {
    for (const row of hunk.rows) Object.freeze(row);
    Object.freeze(hunk.rows);
    Object.freeze(hunk);
  }
  Object.freeze(value.hunks);
  Object.freeze(value);
  const props = input(value);
  if (props.document.status !== "ready")
    throw new Error("Expected ready fixture");
  Object.freeze(props.document.value.files);
  Object.freeze(props.document.value);
  const before = JSON.stringify({
    document: props.document,
    files: [...props.files],
  });
  const entry = props.files.get(fileId);
  for (const mode of ["split", "unified"] as const) {
    const output = render(DiffView, { props: { ...props, mode } }).body;
    expect(output).toContain(
      '&lt;img src=x onerror="globalThis.compromised=true"> &amp; source',
    );
    expect(
      JSON.stringify({ document: props.document, files: [...props.files] }),
    ).toBe(before);
    expect(props.files.get(fileId)).toBe(entry);
  }
});
