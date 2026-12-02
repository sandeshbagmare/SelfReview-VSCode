<script lang="ts">
  import { onMount, tick } from "svelte";
  import { strings, type MessageKey } from "../shared/i18n";
  import type { ReviewError } from "../shared/result";
  import DiffView from "./diff/DiffView.svelte";
  import {
    createReviewState,
    type ReviewClientState,
    type ReviewState,
  } from "./reviewState";
  import { createReviewTransport } from "./transport";

  let client: ReviewState | undefined;
  let view = $state.raw<ReviewClientState>();
  let root = $state<HTMLElement>();
  let refreshButton = $state<HTMLButtonElement>();
  let retryButton = $state<HTMLButtonElement>();
  let diffRoot = $state<HTMLDivElement>();
  let commentOpen = $state(false);
  let commentBody = $state("");
  let commentSaving = $state(false);
  let commentError = $state<string>();
  let commentNotice = $state<string>();
  const bootstrap = $derived(view?.bootstrap);
  const activeSession = $derived(
    bootstrap?.status === "ready" ? bootstrap.value.activeSession : undefined,
  );
  const connecting = $derived(
    !bootstrap ||
      bootstrap.status === "notLoaded" ||
      bootstrap.status === "loading",
  );

  async function refresh(): Promise<void> {
    const active = document.activeElement;
    const restoreFocus = active !== null && root?.contains(active);
    const fromDiff = active !== null && diffRoot?.contains(active);
    await client?.refresh();
    await tick();
    if (
      !restoreFocus ||
      !root?.isConnected ||
      !document.hasFocus() ||
      document.activeElement !== document.body
    )
      return;
    const documentRetry =
      view?.document.status === "error"
        ? (diffRoot?.querySelector(
            '[role="alert"] button:not(:disabled)',
          ) as HTMLButtonElement | null)
        : undefined;
    const target =
      retryButton ??
      (fromDiff ? (documentRetry ?? diffRoot) : refreshButton) ??
      root;
    target.focus({ preventScroll: true });
  }
  function failureMessage(error: ReviewError): string {
    if (error.messageKey === "store.commitUncertain")
      return strings["review.storeCommitUncertain"];
    if (error.code === "corruptStore" || error.messageKey.startsWith("store."))
      return strings["review.storeLoadFailed"];
    return Object.prototype.hasOwnProperty.call(strings, error.messageKey)
      ? strings[error.messageKey as MessageKey]
      : strings["app.connectionFailed"];
  }
  async function postComment(): Promise<void> {
    const current = client;
    if (!current || commentSaving || !commentBody.trim()) return;
    commentSaving = true;
    commentError = undefined;
    commentNotice = undefined;
    const result = await current.addComment(commentBody);
    commentSaving = false;
    if (!result.ok) {
      commentError = failureMessage(result.error);
      return;
    }
    commentBody = "";
    commentOpen = false;
    commentNotice = strings["review.commentAdded"];
  }

  onMount(() => {
    const current = createReviewState(createReviewTransport());
    client = current;
    view = current.getSnapshot();
    const unsubscribe = current.subscribe((next) => {
      view = next;
    });
    void current.load();
    return () => {
      unsubscribe();
      current.dispose();
      client = undefined;
    };
  });
</script>

<main
  bind:this={root}
  tabindex="-1"
  aria-labelledby="title"
  aria-busy={connecting || view?.document.status === "loading"}
>
  <header class="app-header">
    <div>
      <h1 id="title">{strings["app.title"]}</h1>
      <p>{strings["app.description"]}</p>
    </div>
    {#if bootstrap?.status === "ready"}
      <button
        bind:this={refreshButton}
        onclick={refresh}
        disabled={view?.document.status === "loading"}
      >
        {strings["diff.refresh"]}
      </button>
    {/if}
  </header>
  {#if connecting}
    <p class="notice" role="status">{strings["app.loading"]}</p>
  {:else if bootstrap?.status === "error"}
    <div class="notice" role="alert">
      <p>{failureMessage(bootstrap.error)}</p>
      {#if bootstrap.error.retryable}
        <button bind:this={retryButton} onclick={refresh}>
          {strings["app.retry"]}
        </button>
      {/if}
    </div>
  {:else if bootstrap?.status === "ready" && view}
    {#if bootstrap.value.diffState === "noRepository"}
      <p class="notice" role="status">{strings["review.noRepository"]}</p>
    {:else}
      <div
        class="diff-focus-target"
        bind:this={diffRoot}
        role="group"
        aria-label={strings["diff.title"]}
        tabindex="-1"
      >
        <DiffView
          document={view.document}
          files={view.files}
          mode={view.mode}
          threads={activeSession?.session.threads ?? []}
          selection={view.selection}
          onRequestDocument={refresh}
          onRequestFile={(request) => {
            void client?.requestFile(request);
          }}
          onSelect={(selection) => client?.select(selection)}
          onModeChange={(mode) => client?.setMode(mode)}
        />
      </div>
      <section class="comments" aria-labelledby="comments-title">
        <h2 id="comments-title">{strings["review.comments"]}</h2>
        {#if activeSession?.session.threads.length}
          <ul>
            {#each activeSession.session.threads as thread (thread.id)}
              <li>
                {#if thread.anchor.kind === "range"}
                  <p class="comment-location">
                    {thread.anchor.path} · {strings[
                      thread.anchor.side === "new"
                        ? "diff.newSide"
                        : "diff.oldSide"
                    ]} · {thread.anchor.startLine}{thread.anchor.endLine !==
                    thread.anchor.startLine
                      ? `–${thread.anchor.endLine}`
                      : ""}
                  </p>
                {:else if thread.anchor.kind === "file"}
                  <p class="comment-location">{thread.anchor.path}</p>
                {/if}
                {#each thread.comments as comment (comment.id)}
                  <p class="comment-body">{comment.body}</p>
                {/each}
              </li>
            {/each}
          </ul>
        {:else}
          <p class="comment-empty">{strings["review.noComments"]}</p>
        {/if}
        {#if view.selection}
          <button
            type="button"
            onclick={() => {
              commentOpen = true;
              commentError = undefined;
              commentNotice = undefined;
            }}
          >
            {strings["review.addCommentToLine"]}
          </button>
        {/if}
        {#if commentOpen}
          <form
            onsubmit={(event) => {
              event.preventDefault();
              void postComment();
            }}
          >
            <label for="new-comment">{strings["review.newComment"]}</label>
            <textarea
              id="new-comment"
              aria-label={strings["review.newComment"]}
              placeholder={strings["review.commentPlaceholder"]}
              bind:value={commentBody}
              disabled={commentSaving}
              rows="4"></textarea>
            <button
              type="submit"
              disabled={commentSaving || !commentBody.trim()}
            >
              {commentSaving
                ? strings["app.loading"]
                : strings["review.postComment"]}
            </button>
          </form>
        {/if}
        {#if commentError}
          <p role="alert">{commentError}</p>
        {:else if commentNotice}
          <p role="status">{commentNotice}</p>
        {/if}
      </section>
    {/if}
  {/if}
</main>

<style>
  :global(body) {
    margin: 0;
    color: var(--vscode-editor-foreground);
    background: var(--vscode-editor-background);
    font-family: var(--vscode-font-family, sans-serif);
    font-size: var(--vscode-font-size, 13px);
  }
  main {
    min-width: 0;
  }
  .app-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    padding: 12px;
    border-bottom: 1px solid var(--vscode-panel-border);
  }
  h1 {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
  }
  .app-header p {
    margin: 4px 0 0;
    color: var(--vscode-descriptionForeground);
    font-size: 12px;
  }
  .notice {
    padding: 16px;
  }
  .comments {
    display: grid;
    gap: 8px;
    padding: 12px;
    border-top: 1px solid var(--vscode-panel-border);
  }
  .comments h2,
  .comment-location,
  .comment-body,
  .comment-empty {
    margin: 0;
  }
  .comments h2 {
    font-size: 0.95rem;
  }
  .comments ul {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .comments li {
    border-left: 2px solid var(--vscode-focusBorder);
    padding: 6px 10px;
  }
  .comment-location,
  .comment-empty {
    color: var(--vscode-descriptionForeground);
    font-size: 0.9em;
  }
  .comment-body {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .comments form {
    display: grid;
    justify-items: start;
    gap: 6px;
  }
  textarea {
    box-sizing: border-box;
    width: min(100%, 720px);
    resize: vertical;
    font: inherit;
    color: var(--vscode-input-foreground);
    background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, var(--vscode-panel-border));
    padding: 8px;
  }
  textarea:focus-visible {
    outline: 1px solid var(--vscode-focusBorder);
  }
  button {
    font: inherit;
    background: var(--vscode-button-background);
    color: var(--vscode-button-foreground);
    border: 1px solid var(--vscode-button-border, transparent);
    border-radius: 3px;
    padding: 5px 9px;
    cursor: pointer;
  }
  button:hover {
    background: var(--vscode-button-hoverBackground);
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  button:focus-visible {
    outline: 2px solid var(--vscode-focusBorder);
    outline-offset: 2px;
  }
  main:focus-visible,
  .diff-focus-target:focus-visible {
    outline: 2px solid var(--vscode-focusBorder);
    outline-offset: -2px;
  }
</style>
