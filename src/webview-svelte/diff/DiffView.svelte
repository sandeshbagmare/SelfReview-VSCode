<script lang="ts">
  import { tick } from "svelte";
  import { createFileRequestGate } from "./requestGate";
  import { strings } from "../../shared/i18n";
  import type { FileId } from "../../shared/git";
  import {
    createSourceSelection,
    type SourceSelection,
  } from "../../diff/viewModel";
  import type { DiffViewProps, DiffMode, FileRequest } from "./types";
  import FileTree from "./FileTree.svelte";
  import DiffFileCard from "./DiffFileCard.svelte";

  let {
    document: documentState,
    files,
    mode,
    threads = [],
    selection,
    onRequestDocument,
    onRequestFile,
    onSelect,
    onModeChange,
    onToggleFile,
  }: DiffViewProps = $props();
  const doc = $derived(
    documentState.status === "ready" ? documentState.value : undefined,
  );
  const identity = $derived(
    doc ? JSON.stringify([doc.repositoryId, doc.snapshotId]) : "",
  );
  let local = $state<{
    identity: string;
    collapsed: Set<FileId>;
    selected?: FileId;
    drawer: boolean;
  }>({ identity: "", collapsed: new Set(), drawer: false });
  const requestGate = $derived.by(() => {
    void identity;
    return createFileRequestGate();
  });
  function requestFile(request: FileRequest) {
    if (
      !doc ||
      request.snapshotId !== doc.snapshotId ||
      !doc.files.some(
        (file) =>
          file.snapshotId === request.snapshotId &&
          file.fileId === request.fileId,
      )
    )
      return;
    if (requestGate.claim(identity, request, files.get(request.fileId)))
      onRequestFile(request);
  }
  let narrow = $state(false);
  let root = $state<HTMLElement>();
  let drawerToggle = $state<HTMLButtonElement>();
  const effectiveMode = $derived(narrow ? "unified" : mode);
  const validSelection = $derived.by(() => {
    if (!doc || !selection || selection.snapshotId !== doc.snapshotId)
      return undefined;
    const summary = doc.files.find(
      (file) =>
        file.fileId === selection.fileId && file.snapshotId === doc.snapshotId,
    );
    const state = files.get(selection.fileId);
    if (
      !summary ||
      state?.status !== "ready" ||
      state.value.snapshotId !== doc.snapshotId ||
      state.value.fileId !== selection.fileId
    )
      return undefined;
    const resolved = createSourceSelection(
      state.value,
      selection.hunkId,
      selection.rowId,
      selection.side,
    );
    return resolved.ok && resolved.value.line === selection.line
      ? selection
      : undefined;
  });
  const hasPlainText = $derived(
    doc?.files.some((file) => {
      const state = files.get(file.fileId);
      return (
        file.snapshotId === doc.snapshotId &&
        state?.status === "ready" &&
        state.value.snapshotId === doc.snapshotId &&
        state.value.fileId === file.fileId &&
        !state.value.isBinary &&
        state.value.hunks.length > 0
      );
    }) ?? false,
  );
  const selectedFile = $derived(
    local.identity === identity
      ? (validSelection?.fileId ?? local.selected)
      : validSelection?.fileId,
  );
  function setupViewport(_node: HTMLElement) {
    const query = window.matchMedia("(max-width: 899px)");
    const update = () => {
      const anchor = captureFocus();
      narrow = query.matches;
      void tick().then(() => restoreFocus(anchor));
    };
    update();
    query.addEventListener("change", update);
    return {
      destroy() {
        query.removeEventListener("change", update);
      },
    };
  }
  $effect(() => {
    if (local.identity !== identity)
      local = { identity, collapsed: new Set(), drawer: false };
  });
  $effect(() => {
    if (
      validSelection &&
      local.identity === identity &&
      local.collapsed.has(validSelection.fileId)
    ) {
      const collapsed = new Set(local.collapsed);
      collapsed.delete(validSelection.fileId);
      local = { ...local, collapsed, selected: validSelection.fileId };
    }
  });
  function toggleFile(fileId: FileId, expanded: boolean) {
    if (!doc) return;
    const collapsed = new Set(
      local.identity === identity ? local.collapsed : [],
    );
    if (expanded) collapsed.delete(fileId);
    else collapsed.add(fileId);
    local = { ...local, identity, collapsed };
    onToggleFile?.({ snapshotId: doc.snapshotId, fileId, expanded });
  }
  function toggleAll(expanded: boolean) {
    if (!doc) return;
    for (const file of doc.files)
      if (file.snapshotId === doc.snapshotId) toggleFile(file.fileId, expanded);
  }
  async function reveal(request: FileRequest) {
    if (
      !doc ||
      request.snapshotId !== doc.snapshotId ||
      !doc.files.some(
        (file) =>
          file.fileId === request.fileId &&
          file.snapshotId === request.snapshotId,
      )
    )
      return;
    const collapsed = new Set(local.collapsed);
    collapsed.delete(request.fileId);
    local = {
      ...local,
      identity,
      collapsed,
      selected: request.fileId,
      drawer: false,
    };
    const state = files.get(request.fileId);
    if (!state || state.status === "notLoaded") requestFile(request);
    await tick();
    const card = Array.from(
      root?.querySelectorAll<HTMLElement>("[data-file-id]") ?? [],
    ).find((node) => node.dataset.fileId === request.fileId);
    card?.scrollIntoView({ block: "nearest" });
    card
      ?.querySelector<HTMLButtonElement>("button")
      ?.focus({ preventScroll: true });
  }
  function captureFocus():
    { documentIdentity: string; source: SourceSelection } | undefined {
    const active = globalThis.document.activeElement;
    if (
      !doc ||
      !(active instanceof HTMLElement) ||
      !root?.contains(active) ||
      !active.matches("button[data-row-id][data-side]")
    )
      return;
    const fileId =
      active.closest<HTMLElement>("[data-file-id]")?.dataset.fileId;
    const file = doc.files.find(
      (file) => file.fileId === fileId && file.snapshotId === doc.snapshotId,
    );
    if (!file) return;
    const state = files.get(file.fileId);
    if (
      state?.status !== "ready" ||
      state.value.snapshotId !== doc.snapshotId ||
      state.value.fileId !== file.fileId
    )
      return;
    const side = active.dataset.side;
    if (side !== "old" && side !== "new") return;
    const hunk = state.value.hunks.find((hunk) =>
      hunk.rows.some((row) => row.id === active.dataset.rowId),
    );
    if (!hunk || !active.dataset.rowId) return;
    const resolved = createSourceSelection(
      state.value,
      hunk.id,
      active.dataset.rowId,
      side,
    );
    if (resolved.ok && String(resolved.value.line) === active.dataset.line)
      return { documentIdentity: identity, source: resolved.value };
  }
  function restoreFocus(anchor: ReturnType<typeof captureFocus>) {
    if (
      !anchor ||
      anchor.documentIdentity !== identity ||
      !doc ||
      anchor.source.snapshotId !== doc.snapshotId
    )
      return;
    const { source } = anchor;
    const state = files.get(source.fileId);
    if (
      state?.status !== "ready" ||
      state.value.snapshotId !== source.snapshotId ||
      state.value.fileId !== source.fileId
    )
      return;
    const resolved = createSourceSelection(
      state.value,
      source.hunkId,
      source.rowId,
      source.side,
    );
    if (!resolved.ok || resolved.value.line !== source.line) return;
    const card = Array.from(
      root?.querySelectorAll<HTMLElement>("[data-file-id]") ?? [],
    ).find((node) => node.dataset.fileId === source.fileId);
    Array.from(
      card?.querySelectorAll<HTMLButtonElement>(
        "button[data-row-id][data-side]",
      ) ?? [],
    )
      .find(
        (node) =>
          node.dataset.rowId === source.rowId &&
          node.dataset.side === source.side &&
          node.dataset.line === String(source.line),
      )
      ?.focus({ preventScroll: true });
  }
  async function changeMode(next: DiffMode) {
    const anchor = captureFocus();
    onModeChange(next);
    await tick();
    restoreFocus(anchor);
  }
  function selectLine(value: SourceSelection) {
    onSelect(value);
  }
  function closeDrawer(event: KeyboardEvent) {
    if (event.key === "Escape" && local.drawer) {
      event.preventDefault();
      local = { ...local, drawer: false };
      drawerToggle?.focus();
    }
  }
</script>

<svelte:window onkeydown={closeDrawer} />
<section aria-label={strings["diff.title"]} bind:this={root} use:setupViewport>
  <header class="toolbar">
    <h2>
      {strings["diff.title"]}{#if doc}
        <span class="count">{doc.files.length}</span>{/if}
    </h2>
    {#if doc}
      <button
        class="drawer-toggle"
        data-diff-drawer-toggle
        bind:this={drawerToggle}
        aria-label={strings[local.drawer ? "diff.hideFiles" : "diff.showFiles"]}
        aria-expanded={local.drawer}
        onclick={() => {
          local = { ...local, drawer: !local.drawer };
        }}
      >
        {strings[local.drawer ? "diff.hideFiles" : "diff.showFiles"]}
      </button>
      <div class="modes">
        <button
          aria-label={strings["diff.split"]}
          aria-pressed={effectiveMode === "split"}
          disabled={narrow}
          onclick={() => changeMode("split")}
        >
          {strings["diff.split"]}
        </button>
        <button
          aria-label={strings["diff.unified"]}
          aria-pressed={effectiveMode === "unified"}
          onclick={() => changeMode("unified")}
        >
          {strings["diff.unified"]}
        </button>
      </div>
      <button onclick={() => toggleAll(true)}>
        {strings["diff.expandAll"]}
      </button>
      <button onclick={() => toggleAll(false)}>
        {strings["diff.collapseAll"]}
      </button>
    {/if}
  </header>
  {#if documentState.status === "notLoaded"}
    <div class="notice">
      <p>{strings["diff.notLoaded"]}</p>
      <button onclick={onRequestDocument}>{strings["diff.load"]}</button>
    </div>
  {:else if documentState.status === "loading"}<p class="notice" role="status">
      {strings["diff.loading"]}
    </p>
  {:else if documentState.status === "error"}
    <div class="notice" role="alert">
      <p>{strings["diff.loadError"]}</p>
      {#if documentState.error.retryable}<button onclick={onRequestDocument}>
          {strings["diff.retry"]}
        </button>{/if}
    </div>
  {:else if doc}
    {#if doc.files.length === 0}<p class="notice">{strings["diff.empty"]}</p>
    {:else}
      {#if hasPlainText}<p class="notice" role="status">
          {strings["diff.syntaxUnavailable"]}
        </p>{/if}
      <div class="layout">
        <aside
          data-diff-drawer
          class:open={local.identity === identity && local.drawer}
        >
          {#key identity}<FileTree
              files={doc.files}
              snapshotId={doc.snapshotId}
              selectedFileId={selectedFile}
              onReveal={reveal}
            />{/key}
        </aside>
        <div class="cards">
          {#each doc.files.filter((file) => file.snapshotId === doc.snapshotId) as file (JSON.stringify( [identity, file.fileId] ))}
            <DiffFileCard
              {file}
              state={files.get(file.fileId) ?? { status: "notLoaded" }}
              mode={effectiveMode}
              {threads}
              selection={validSelection}
              expanded={local.identity !== identity ||
                !local.collapsed.has(file.fileId)}
              onToggle={(expanded) => toggleFile(file.fileId, expanded)}
              onRequest={requestFile}
              onSelect={selectLine}
            />
          {/each}
        </div>
      </div>
    {/if}
  {/if}
</section>

<style>
  section {
    color: var(--vscode-editor-foreground);
    background: var(--vscode-editor-background);
    min-width: 0;
    font-family: var(--vscode-font-family, sans-serif);
    font-size: var(--vscode-font-size, 13px);
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    padding: 12px;
    border-bottom: 1px solid var(--vscode-panel-border);
  }
  h2 {
    margin: 0 auto 0 0;
    font-size: 1rem;
    font-weight: 600;
  }
  .count {
    color: var(--vscode-descriptionForeground);
    font-weight: 400;
  }
  .modes {
    display: flex;
    gap: 0;
  }
  button {
    font: inherit;
    border: 1px solid var(--vscode-button-border, var(--vscode-panel-border));
    background: var(--vscode-button-secondaryBackground);
    color: var(--vscode-button-secondaryForeground);
    padding: 5px 9px;
    border-radius: 3px;
    cursor: pointer;
  }
  button:hover {
    background: var(--vscode-button-secondaryHoverBackground);
  }
  button[aria-pressed="true"] {
    background: var(--vscode-button-background);
    color: var(--vscode-button-foreground);
  }
  button:focus-visible {
    outline: 2px solid var(--vscode-focusBorder);
    outline-offset: 2px;
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .layout {
    display: grid;
    grid-template-columns: 280px minmax(0, 1fr);
    align-items: start;
  }
  aside {
    min-width: 0;
    position: sticky;
    top: 0;
    max-height: 100vh;
    overflow: auto;
    border-right: 1px solid var(--vscode-panel-border);
  }
  .cards {
    min-width: 0;
    padding: 16px;
  }
  .notice {
    padding: 16px;
  }
  .drawer-toggle {
    display: none;
  }
  @media (max-width: 899px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }
    .drawer-toggle {
      display: inline-block;
    }
    aside {
      display: none;
      position: static;
      max-height: 50vh;
      border-bottom: 1px solid var(--vscode-panel-border);
    }
    aside.open {
      display: block;
    }
    .cards {
      padding: 8px;
    }
  }
</style>
