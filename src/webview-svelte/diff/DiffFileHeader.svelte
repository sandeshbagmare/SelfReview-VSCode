<script lang="ts">
  import type { DiffFileSummary } from "../../shared/diff";
  import { strings } from "../../shared/i18n";
  let {
    file,
    expanded,
    onToggle,
  }: {
    file: DiffFileSummary;
    expanded: boolean;
    onToggle: (expanded: boolean) => void;
  } = $props();
</script>

<header class="diff-file-header">
  <button
    type="button"
    aria-expanded={expanded}
    aria-label={strings[expanded ? "diff.collapseFile" : "diff.expandFile"]}
    onclick={() => onToggle(!expanded)}
  >
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      aria-hidden="true"
      class:expanded
    >
      <path
        d="m6 3 5 5-5 5"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
      />
    </svg>
  </button>
  <span class="status">{strings[`diff.status.${file.status}`]}</span>
  <span class="paths">
    {#if file.oldPath && file.oldPath !== file.newPath}<span class="path">
        {file.oldPath}
      </span>{/if}
    {#if file.oldPath && file.newPath && file.oldPath !== file.newPath}<span
        aria-hidden="true"
      >
        ?
      </span>{/if}
    {#if file.newPath}<span class="path">{file.newPath}</span>{/if}
  </span>
  {#if !file.isBinary}
    <span class="counts">
      <span class="additions" aria-label={strings["diff.additions"]}>
        +{file.additions}
      </span><span class="deletions" aria-label={strings["diff.deletions"]}>
        -{file.deletions}
      </span>
    </span>
  {/if}
</header>

<style>
  .diff-file-header {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.5rem 0.75rem;
    background: var(
      --vscode-editorGroupHeader-tabsBackground,
      var(--vscode-editor-background)
    );
    border-bottom: 1px solid var(--vscode-panel-border);
  }
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    flex-shrink: 0;
    color: inherit;
    background: transparent;
    border: 1px solid transparent;
    cursor: pointer;
  }
  button:hover {
    background: var(--vscode-toolbar-hoverBackground);
  }
  button:focus-visible {
    outline: 2px solid var(--vscode-focusBorder);
    outline-offset: 2px;
  }
  svg.expanded {
    transform: rotate(90deg);
  }
  .status {
    color: var(--vscode-descriptionForeground);
  }
  .paths {
    min-width: 0;
    flex: 1;
    overflow-wrap: anywhere;
  }
  .path {
    white-space: pre-wrap;
  }
  .counts {
    display: flex;
    gap: 0.5rem;
    font-variant-numeric: tabular-nums;
  }
  .additions {
    color: var(--vscode-gitDecoration-addedResourceForeground);
  }
  .deletions {
    color: var(--vscode-gitDecoration-deletedResourceForeground);
  }
</style>
