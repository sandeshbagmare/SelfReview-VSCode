<script lang="ts">
  import { onMount } from "svelte";
  import { strings } from "../shared/i18n";
  import { connectWorkspace } from "./transport";
  let state = $state<"loading" | "ready" | "failed">("loading");
  async function connect(): Promise<void> {
    state = "loading";
    state = (await connectWorkspace()).ok ? "ready" : "failed";
  }
  onMount(() => {
    void connect();
  });
</script>

<main aria-labelledby="title" aria-busy={state === "loading"}>
  <h1 id="title">{strings["app.title"]}</h1>
  <p>{strings["app.description"]}</p>
  <p role="status">
    {strings[
      state === "loading"
        ? "app.loading"
        : state === "ready"
          ? "app.ready"
          : "app.connectionFailed"
    ]}
  </p>
  {#if state === "ready"}<p>{strings["app.foundation"]}</p>{/if}
  {#if state === "failed"}<button onclick={connect}>
      {strings["app.retry"]}
    </button>{/if}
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
    padding: 1.5rem;
    max-width: 52rem;
  }
  p {
    line-height: 1.6;
  }
  button {
    font: inherit;
    background: var(--vscode-button-background);
    color: var(--vscode-button-foreground);
    border: 1px solid var(--vscode-button-border, transparent);
    border-radius: 3px;
    padding: 0.5rem 0.8rem;
    cursor: pointer;
  }
  button:focus-visible {
    outline: 2px solid var(--vscode-focusBorder);
    outline-offset: 2px;
  }
</style>
