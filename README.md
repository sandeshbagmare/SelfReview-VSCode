# SelfReview

SelfReview is an in-editor workspace for reviewing local Git changes, recording structured discussion, and preparing review context for external tools. The 1.0 design keeps Git, storage, and credentials in the VS Code extension host. It does not bundle model providers, perform remote inference, or request model API keys.

## Project status

The 1.0 implementation is in progress. This branch contains the foundation and Svelte migration shell; the full review workflow is not yet implemented, so this is not a release build.

## Development

Use Node.js 24.22.3 (pinned in `.node-version` and `.nvmrc`), npm 11.20.0, Git, and VS Code 1.90 or newer. Install the locked dependencies and run the checks from the repository root:

```sh
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run compile
```

Press F5 in VS Code to launch the extension development host after compiling. `npm run package` creates a VSIX for local inspection. Do not publish this foundation build as a release.

See the [current-source harness guide](docs/testing/harness.md) for coverage budgets, real VS Code tests, artifacts and CI scope.

## Product direction

The planned review surface includes local Git scopes, structured comments, portable exports, and a command bridge for external tools. The extension host validates requests and owns Git and persistence operations; the Svelte webview renders validated snapshots under a restrictive Content Security Policy. The browser viewer and remote provider integrations are planned separately and must remain local-first and credential-safe.

## License

MIT. See [LICENSE](LICENSE).
