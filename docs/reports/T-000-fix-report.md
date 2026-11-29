# T-000 documentation fixes

Review findings: T-000-independent-review.md items1 and2.

- Included dependency register and all23 referenced safe evidence files, including logs otherwise ignored by upstream. Artifact manifest records exact bytes/SHA256; scoped .gitattributes prevents newline normalization of run evidence and recognizes preserved CRLF as line endings. Validated every staged artifact blob against the manifest.
- Reconciled TASKS/STATUS/TESTING current-state text, committed foundation checkpoint and minimum-runtime bootstrap outcome. Historical baseline failures remain explicit; no feature or release sign-off added.
- Checks: all23 staged blobs match SHA256 manifest; referenced UI/SKILLS relative links resolve; git diff --cached --check passes. Product source/manifests/build remain unchanged.
