<script lang="ts">
  import type { DiffRow, DiffSide } from "../../shared/diff";
  import type { ReviewThread } from "../../shared/review";
  import { strings } from "../../shared/i18n";
  let {
    row,
    side,
    threads = [],
    unified = false,
    selected = false,
    selectedOld = false,
    selectedNew = false,
    onSelect,
  }: {
    row: DiffRow | null;
    side: DiffSide;
    threads?: readonly ReviewThread[];
    unified?: boolean;
    selected?: boolean;
    selectedOld?: boolean;
    selectedNew?: boolean;
    onSelect: (side: DiffSide) => void;
  } = $props();
  // CR is displayed visibly so browser whitespace handling cannot lose source units.
  const display = $derived(
    row?.text.replaceAll("\r", "\u240d").replaceAll("\ufeff", "\u2423") ?? "",
  );
</script>

<div class="row-group" data-diff-row={row?.id}>
  <div
    class="line"
    class:add={row?.kind === "add"}
    class:delete={row?.kind === "delete"}
    data-row-id={row?.id}
    data-side={side}
    data-gap={row === null ? true : undefined}
  >
    <span class="gutters">
      {#each unified ? (["old", "new"] as const) : [side] as cellSide}
        {@const number = cellSide === "old" ? row?.oldLine : row?.newLine}
        {#if number != null}
          <button
            type="button"
            data-row-id={row?.id}
            data-side={cellSide}
            data-line={number}
            aria-label={`${strings[cellSide === "old" ? "diff.selectOldLine" : "diff.selectNewLine"]} ${number}`}
            aria-pressed={unified
              ? cellSide === "old"
                ? selectedOld
                : selectedNew
              : selected}
            onclick={() => onSelect(cellSide)}
          >
            {number}
          </button>
        {:else}<span class="empty-gutter"></span>{/if}
      {/each}
    </span>
    <span class="sign" aria-hidden="true">
      {row?.kind === "add" ? "+" : row?.kind === "delete" ? "−" : " "}
    </span><code>{display}</code>
  </div>
  {#each threads as thread (thread.id)}
    {#each thread.comments as comment (comment.id)}
      <article
        class="inline-comment"
        data-inline-comment={comment.id}
        role="note"
      >
        <strong>{comment.author.displayName}</strong>
        <p>{comment.body}</p>
      </article>
    {/each}
  {/each}
</div>

<style>
  .line {
    display: flex;
    height: 20px;
    min-width: max-content;
    font-family: var(--vscode-editor-font-family);
    font-size: var(--vscode-editor-font-size);
    line-height: 20px;
    background: var(--vscode-editor-background);
    color: var(--vscode-editor-foreground);
  }
  .inline-comment {
    min-width: 0;
    padding: 8px 12px 8px 7ch;
    border-top: 1px solid var(--vscode-panel-border);
    border-left: 2px solid var(--vscode-textLink-foreground);
    color: var(--vscode-editor-foreground);
    background: var(--vscode-editor-background);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-family: var(--vscode-font-family, sans-serif);
    line-height: 1.4;
  }
  .inline-comment p {
    margin: 4px 0 0;
  }
  .line.add {
    background: var(
      --vscode-diffEditor-insertedLineBackground,
      var(--vscode-editor-background)
    );
  }
  .line.delete {
    background: var(
      --vscode-diffEditor-removedLineBackground,
      var(--vscode-editor-background)
    );
  }
  .gutters {
    position: sticky;
    left: 0;
    display: flex;
    z-index: 1;
    background: var(--vscode-editor-background);
  }
  button,
  .empty-gutter {
    box-sizing: border-box;
    display: inline-block;
    width: 5ch;
    flex: none;
    height: 20px;
  }
  button {
    font: inherit;
    line-height: 20px;
    padding: 0 6px;
    border: 0;
    text-align: right;
    color: var(--vscode-editorLineNumber-foreground);
    background: var(--vscode-editor-background);
    cursor: pointer;
  }
  button:hover {
    background: var(--vscode-list-hoverBackground);
  }
  button[aria-pressed="true"] {
    background: var(--vscode-editor-selectionBackground);
    color: var(--vscode-editor-foreground);
  }
  button:focus-visible {
    outline: 1px solid var(--vscode-focusBorder);
    outline-offset: -1px;
  }
  .sign {
    width: 2ch;
    flex: none;
    text-align: center;
  }
  code {
    white-space: pre;
    font: inherit;
    padding-right: 16px;
  }
</style>
