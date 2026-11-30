<script lang="ts">
  import { untrack } from "svelte";
  import { buildFileTree } from "../../diff/fileTree";
  import type { FileTreeNode } from "../../diff/viewModel";
  import type { DiffFileSummary } from "../../shared/diff";
  import type { FileId, SnapshotId } from "../../shared/git";
  import { strings } from "../../shared/i18n";
  import type { FileRequest } from "./types";

  let {
    files,
    snapshotId,
    selectedFileId,
    onReveal,
  }: {
    files: readonly DiffFileSummary[];
    snapshotId: SnapshotId;
    selectedFileId?: FileId;
    onReveal: (request: FileRequest) => void;
  } = $props();

  let local = $state<{
    snapshotId: SnapshotId;
    query: string;
    collapsed: Set<string>;
  }>({
    snapshotId: untrack(() => snapshotId),
    query: "",
    collapsed: new Set(),
  });
  $effect(() => {
    if (local.snapshotId !== snapshotId) {
      local = { snapshotId, query: "", collapsed: new Set() };
    }
  });
  const query = $derived(local.snapshotId === snapshotId ? local.query : "");
  const currentFiles = $derived(
    files.filter((file) => file.snapshotId === snapshotId),
  );
  const filteredFiles = $derived(
    currentFiles.filter((file) =>
      [file.oldPath, file.newPath].some((path) =>
        path?.toLowerCase().includes(query.toLowerCase()),
      ),
    ),
  );
  const nodes = $derived(buildFileTree(filteredFiles));

  function setQuery(value: string) {
    local = {
      snapshotId,
      query: value,
      collapsed: local.snapshotId === snapshotId ? local.collapsed : new Set(),
    };
  }
  function isExpanded(id: string) {
    return local.snapshotId !== snapshotId || !local.collapsed.has(id);
  }
  function toggle(id: string) {
    const collapsed = new Set(
      local.snapshotId === snapshotId ? local.collapsed : [],
    );
    if (collapsed.has(id)) collapsed.delete(id);
    else collapsed.add(id);
    local = { snapshotId, query, collapsed };
  }
</script>

<nav aria-label={strings["diff.files"]}>
  <label>
    <span>{strings["diff.filterFiles"]}</span>
    <input
      type="search"
      value={query}
      oninput={(event) => setQuery(event.currentTarget.value)}
    />
  </label>
  {#if currentFiles.length === 0}
    <p>{strings["diff.empty"]}</p>
  {:else if nodes.length === 0}
    <p role="status">{strings["diff.noMatches"]}</p>
  {:else}
    {@render entries(nodes)}
  {/if}
</nav>

{#snippet counts(node: FileTreeNode)}
  <span class="counts">
    <span
      class="additions"
      aria-label={`${strings["diff.additions"]}: ${node.additions}`}
    >
      +{node.additions}
    </span>
    <span
      class="deletions"
      aria-label={`${strings["diff.deletions"]}: ${node.deletions}`}
    >
      -{node.deletions}
    </span>
  </span>
{/snippet}

{#snippet entries(children: readonly FileTreeNode[])}
  <ul>
    {#each children as node (node.id)}
      <li>
        {#if node.kind === "folder"}
          <button
            type="button"
            class="folder"
            aria-expanded={isExpanded(node.id)}
            aria-label={`${strings[isExpanded(node.id) ? "diff.collapseFolder" : "diff.expandFolder"]}: ${node.path}`}
            onclick={() => toggle(node.id)}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              class:expanded={isExpanded(node.id)}
            >
              <path d="m6 3 5 5-5 5" />
            </svg>
            <span class="path">{node.name}</span>
            {@render counts(node)}
          </button>
          {#if isExpanded(node.id)}{@render entries(node.children)}{/if}
        {:else}
          <button
            type="button"
            class="file"
            aria-current={selectedFileId === node.file.fileId
              ? "true"
              : undefined}
            title={node.path}
            onclick={() => onReveal({ snapshotId, fileId: node.file.fileId })}
          >
            <span class="path">
              {#if node.file.oldPath !== undefined && node.file.newPath !== undefined && node.file.oldPath !== node.file.newPath}<span>
                  {node.file.oldPath}
                </span><span aria-hidden="true"> ? </span><span>
                  {node.file.newPath}
                </span>{:else}{node.name}{/if}
            </span>
            <span class="status">
              {strings[`diff.status.${node.file.status}`]}
            </span>
            {@render counts(node)}
          </button>
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<style>
  nav {
    min-width: 0;
    color: var(--vscode-foreground);
    font-family: var(--vscode-font-family);
    font-size: var(--vscode-font-size);
  }
  label {
    display: grid;
    gap: 6px;
    padding: 12px;
  }
  input {
    min-width: 0;
    padding: 6px 8px;
    font: inherit;
    color: var(--vscode-input-foreground);
    background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, transparent);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  ul ul {
    padding-left: 14px;
  }
  button {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 6px 10px;
    border: 0;
    background: transparent;
    color: inherit;
    text-align: left;
    font: inherit;
    cursor: pointer;
  }
  button:hover {
    background: var(--vscode-list-hoverBackground);
    color: var(--vscode-list-hoverForeground);
  }
  button[aria-current="true"] {
    background: var(--vscode-list-activeSelectionBackground);
    color: var(--vscode-list-activeSelectionForeground);
  }
  button:focus-visible,
  input:focus-visible {
    outline: 1px solid var(--vscode-focusBorder);
    outline-offset: -1px;
  }
  svg {
    width: 12px;
    height: 12px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
  }
  svg.expanded {
    transform: rotate(90deg);
  }
  .path {
    min-width: 0;
    flex: 1;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .status {
    font-size: 0.9em;
  }
  .counts {
    display: inline-flex;
    gap: 6px;
    flex: none;
    font-variant-numeric: tabular-nums;
  }
  .additions {
    color: var(--vscode-gitDecoration-addedResourceForeground);
  }
  .deletions {
    color: var(--vscode-gitDecoration-deletedResourceForeground);
  }
  p {
    padding: 0 12px;
  }
</style>
