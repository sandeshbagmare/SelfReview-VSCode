<script lang="ts">
  import type { DiffFileModel, DiffRow, DiffSide } from "../../shared/diff";
  import type { ReviewThread } from "../../shared/review";
  import type { HunkId } from "../../shared/git";
  import { alignSplitRows } from "../../diff/splitRows";
  import {
    createSourceSelection,
    type SourceSelection,
  } from "../../diff/viewModel";
  import { strings } from "../../shared/i18n";
  import type { DiffMode } from "./types";
  import DiffLine from "./DiffLine.svelte";
  import { createScrollSync } from "./scrollSync";
  let {
    model,
    mode,
    threads = [],
    selection,
    onSelect,
  }: {
    model: DiffFileModel;
    mode: DiffMode;
    threads?: readonly ReviewThread[];
    selection?: SourceSelection;
    onSelect: (selection: SourceSelection) => void;
  } = $props();
  // Only display headers from the already validated patch; semantic rows remain canonical.
  const headers = $derived(
    model.patchText.split("\n").filter((line) => line.startsWith("@@")),
  );
  const hunks = $derived(
    model.hunks.map((hunk, index) => ({
      hunk,
      header: headers[index],
      pairs: alignSplitRows(hunk),
    })),
  );
  function select(hunkId: HunkId, rowId: string, side: DiffSide) {
    const result = createSourceSelection(model, hunkId, rowId, side);
    if (result.ok) onSelect(result.value);
  }
  function active(hunkId: HunkId, rowId: string, side: DiffSide): boolean {
    return (
      selection?.snapshotId === model.snapshotId &&
      selection.fileId === model.fileId &&
      selection.hunkId === hunkId &&
      selection.rowId === rowId &&
      selection.side === side
    );
  }
  function anchoredThreads(row: DiffRow | null, side: DiffSide) {
    const line = side === "old" ? row?.oldLine : row?.newLine;
    const path = side === "old" ? model.oldPath : model.newPath;
    if (!row || line == null || !path) return [];
    const blobOid = side === "old" ? model.oldBlobOid : model.newBlobOid;
    return threads.filter((thread) => {
      const anchor = thread.anchor;
      return (
        anchor.kind === "range" &&
        anchor.mapping === "current" &&
        (anchor.snapshotId === model.snapshotId ||
          (anchor.snapshotId !== undefined &&
            anchor.blobOid !== undefined &&
            anchor.blobOid === blobOid)) &&
        anchor.path === path &&
        anchor.side === side &&
        line >= anchor.startLine &&
        line <= anchor.endLine
      );
    });
  }
  function unifiedThreads(row: DiffRow) {
    if (row.kind !== "context")
      return anchoredThreads(row, row.kind === "delete" ? "old" : "new");
    return [...anchoredThreads(row, "old"), ...anchoredThreads(row, "new")];
  }
  const syncScroll = createScrollSync();
  let panes: Partial<Record<DiffSide, HTMLElement>> = {};
  function pane(node: HTMLElement, side: DiffSide) {
    panes[side] = node;
    const sync = () => {
      const other = panes[side === "old" ? "new" : "old"];
      if (other) syncScroll(node, other);
    };
    node.addEventListener("scroll", sync);
    return {
      destroy() {
        node.removeEventListener("scroll", sync);
        delete panes[side];
      },
    };
  }
</script>

<div class="diff-body" class:split={mode === "split"}>
  {#if mode === "split"}
    {#each ["old", "new"] as const as side}
      <div class="diff-pane" data-diff-scroll={side} use:pane={side}>
        {#each hunks as { hunk, header, pairs } (hunk.id)}
          <div class="hunk" aria-label={strings["diff.hunk"]}>{header}</div>
          {#each pairs as pair}
            {@const row = pair[side]}
            <DiffLine
              {row}
              {side}
              threads={anchoredThreads(row, side)}
              selected={row !== null && active(hunk.id, row.id, side)}
              onSelect={(chosen) => {
                if (row) select(hunk.id, row.id, chosen);
              }}
            />
            {#if pair.old?.noFinalNewline || pair.new?.noFinalNewline}
              <div
                class="annotation"
                data-eof={row?.noFinalNewline ? true : undefined}
                data-annotation-gap={!row?.noFinalNewline ? true : undefined}
              >
                {row?.noFinalNewline ? strings["diff.noFinalNewline"] : ""}
              </div>
            {/if}
          {/each}
        {/each}
      </div>
    {/each}
  {:else}
    <div class="diff-pane" data-diff-scroll="unified">
      {#each hunks as { hunk, header } (hunk.id)}
        <div class="hunk" aria-label={strings["diff.hunk"]}>{header}</div>
        {#each hunk.rows as row (row.id)}
          <DiffLine
            {row}
            side={row.kind === "delete" ? "old" : "new"}
            threads={unifiedThreads(row)}
            unified
            selectedOld={active(hunk.id, row.id, "old")}
            selectedNew={active(hunk.id, row.id, "new")}
            onSelect={(side) => select(hunk.id, row.id, side)}
          />
          {#if row.noFinalNewline}<div class="annotation" data-eof>
              {strings["diff.noFinalNewline"]}
            </div>{/if}
        {/each}
      {/each}
    </div>
  {/if}
</div>

<style>
  .diff-body {
    min-width: 0;
  }
  .split {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  .diff-pane {
    min-width: 0;
    overflow-x: auto;
    scrollbar-color: var(--vscode-scrollbarSlider-background)
      var(--vscode-editor-background);
  }
  .split .diff-pane + .diff-pane {
    border-left: 1px solid var(--vscode-panel-border);
  }
  .hunk,
  .annotation {
    box-sizing: border-box;
    height: 20px;
    line-height: 20px;
    white-space: pre;
    min-width: max-content;
    padding: 0 12px;
    font-family: var(--vscode-editor-font-family);
    font-size: var(--vscode-editor-font-size);
  }
  .hunk {
    background: var(
      --vscode-diffEditor-unchangedRegionBackground,
      var(--vscode-editor-background)
    );
    color: var(--vscode-descriptionForeground);
  }
  .annotation {
    color: var(--vscode-descriptionForeground);
    background: var(--vscode-editor-background);
  }
</style>
