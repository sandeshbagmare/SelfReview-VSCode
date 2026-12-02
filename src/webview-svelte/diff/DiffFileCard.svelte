<script lang="ts">
  import type { DiffFileSummary, DiffFileModel } from "../../shared/diff";
  import type { ReviewThread } from "../../shared/review";
  import { strings } from "../../shared/i18n";
  import { isCurrentPatch, type SourceSelection } from "../../diff/viewModel";
  import type { LoadState, DiffMode, FileRequest } from "./types";
  import DiffFileHeader from "./DiffFileHeader.svelte";
  import DiffBody from "./DiffBody.svelte";
  let {
    file,
    state: loadState,
    mode,
    threads = [],
    selection,
    expanded,
    onToggle,
    onRequest,
    onSelect,
  }: {
    file: DiffFileSummary;
    state: LoadState<DiffFileModel>;
    mode: DiffMode;
    threads?: readonly ReviewThread[];
    selection?: SourceSelection;
    expanded: boolean;
    onToggle: (expanded: boolean) => void;
    onRequest: (request: FileRequest) => void;
    onSelect: (selection: SourceSelection) => void;
  } = $props();
  let visible = $state(false);
  let requestedIdentity: string | undefined;
  const identity = $derived(JSON.stringify([file.snapshotId, file.fileId]));
  const model = $derived(
    loadState.status === "ready" &&
      isCurrentPatch(loadState.value, file.snapshotId, file.fileId)
      ? loadState.value
      : undefined,
  );
  function request(): void {
    requestedIdentity = identity;
    onRequest({ snapshotId: file.snapshotId, fileId: file.fileId });
  }
  function observe(node: HTMLElement) {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
    });
    observer.observe(node);
    return {
      destroy() {
        observer.disconnect();
      },
    };
  }
  $effect(() => {
    if (
      expanded &&
      visible &&
      loadState.status === "notLoaded" &&
      requestedIdentity !== identity
    )
      request();
  });
  function toggle(next: boolean): void {
    onToggle(next);
    if (
      next &&
      loadState.status === "notLoaded" &&
      requestedIdentity !== identity
    )
      request();
  }
</script>

<article data-file-id={file.fileId} use:observe>
  <DiffFileHeader {file} {expanded} onToggle={toggle} />
  {#if expanded}
    {#if loadState.status === "loading"}
      <p class="notice" role="status">{strings["diff.fileLoading"]}</p>
    {:else if loadState.status === "error"}
      <div class="notice" role="alert">
        <p>
          {strings[
            loadState.error.code === "sizeLimit"
              ? "diff.patchTooLarge"
              : loadState.error.code === "invalidInput" ||
                  loadState.error.code === "staleSnapshot"
                ? "diff.invalidPatch"
                : "diff.loadError"
          ]}
        </p>
        {#if loadState.error.retryable}<button type="button" onclick={request}>
            {strings["diff.retry"]}
          </button>{/if}
      </div>
    {:else if loadState.status === "ready" && !model}
      <p class="notice" role="alert">{strings["diff.invalidPatch"]}</p>
    {:else if model}
      {#if model.isBinary}<p class="notice">{strings["diff.binary"]}</p>
      {:else if model.hunks.length === 0}<p class="notice">
          {strings["diff.metadataOnly"]}
        </p>
      {:else}<DiffBody {model} {mode} {threads} {selection} {onSelect} />{/if}
    {:else}
      <div class="notice">
        <p>{strings["diff.fileNotLoaded"]}</p>
        <button type="button" onclick={request}>
          {strings["diff.loadFile"]}
        </button>
      </div>
    {/if}
  {/if}
</article>

<style>
  article {
    min-width: 0;
    border: 1px solid var(--vscode-panel-border);
    margin-bottom: 1rem;
    background: var(--vscode-editor-background);
  }
  .notice {
    padding: 1rem;
    margin: 0;
    color: var(--vscode-descriptionForeground);
  }
  .notice p {
    margin: 0 0 0.75rem;
  }
  button {
    font: inherit;
    padding: 0.4rem 0.7rem;
    color: var(--vscode-button-foreground);
    background: var(--vscode-button-background);
    border: 1px solid var(--vscode-button-border, transparent);
    cursor: pointer;
  }
  button:hover {
    background: var(--vscode-button-hoverBackground);
  }
  button:focus-visible {
    outline: 2px solid var(--vscode-focusBorder);
    outline-offset: 2px;
  }
</style>
