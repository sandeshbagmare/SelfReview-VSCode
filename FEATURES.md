# FEATURES

The 70 items remain the product roadmap, not a release-count quota. The owner-approved 1.0.0 scope is the current focused review flow plus basic single-line inline comments as defined in [the scope decision](docs/reports/T-026-owner-scope-decision-20261202.md). Every behavior actually included in the candidate still needs evidence; unbuilt backlog is owner-approved post-1.0 and must not be advertised as shipped. No item is Verified merely because it is deferred.

| ID | Feature | Owner slot | Build | Unit tests | UI test | Verified |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Side-by-side diff view in a webview, Bitbucket style. | 4 | Backlog | Pending | Pending | No |
| 2 | Unified diff view toggle. | 4 | Backlog | Pending | Pending | No |
| 3 | File tree sidebar with changed files, status badges (added, modified, deleted, renamed) and counts. | 4 | Backlog | Pending | Pending | No |
| 4 | Collapsible files and folders. | 4 | Backlog | Pending | Pending | No |
| 5 | Syntax highlighting using VS Code's own theme tokens. | 4 | Backlog | Pending | Pending | No |
| 6 | Line numbers on both sides with click to select. | 4 | Backlog | Pending | Pending | No |
| 7 | Expand collapsed unchanged context, up, down and all. | 4 | Backlog | Pending | Pending | No |
| 8 | Word-level intra-line highlighting. | 4 | Backlog | Pending | Pending | No |
| 9 | Jump to next and previous change, next and previous comment. | 4 | Backlog | Pending | Pending | No |
| 10 | Binary and image file diff placeholders, with image side by side. | 4 | Backlog | Pending | Pending | No |
| 11 | Large file handling with virtualized rendering. | 4 | Backlog | Pending | Pending | No |
| 12 | Whitespace ignore toggle and wrap lines toggle. | 4 | Backlog | Pending | Pending | No |
| 13 | Add a comment on a single line by clicking the plus on the gutter. | 5 | In progress | Pending | Pending | No |
| 14 | Add a comment on a line range. | 5 | Backlog | Pending | Pending | No |
| 15 | Add a general comment on the whole review. | 5 | Backlog | Pending | Pending | No |
| 16 | Add a comment on a file. | 5 | Backlog | Pending | Pending | No |
| 17 | Severity levels: blocker, major, minor, nit, suggestion, question. | 5 | Backlog | Pending | Pending | No |
| 18 | Colour coded severity badges and filter by severity. | 5 | Backlog | Pending | Pending | No |
| 19 | Comment categories or tags: bug, security, performance, style, test, docs. | 5 | Backlog | Pending | Pending | No |
| 20 | Threaded replies on every comment. | 5 | Backlog | Pending | Pending | No |
| 21 | Edit and delete comments with undo. | 5 | Backlog | Pending | Pending | No |
| 22 | Resolve and reopen comments, with resolved comments collapsing. | 5 | Backlog | Pending | Pending | No |
| 23 | Markdown in comments with preview. | 5 | Backlog | Pending | Pending | No |
| 24 | Suggested change blocks inside comments. | 5 | Backlog | Pending | Pending | No |
| 25 | Comment sidebar listing all comments grouped by file or severity, click to jump. | 5 | Backlog | Pending | Pending | No |
| 26 | Review summary panel with counts by severity and status. | 5 | Backlog | Pending | Pending | No |
| 27 | Detect repository, branch and base branch automatically. | 3 | Backlog | Pending | Pending | No |
| 28 | Choose what to review: working changes, staged, a commit, a commit range, or branch against base. | 3 | Backlog | Pending | Pending | No |
| 29 | Stage and unstage files from the review. | 3 | Backlog | Pending | Pending | No |
| 30 | Stage and unstage individual hunks. | 3 | Backlog | Pending | Pending | No |
| 31 | Stage and unstage selected lines. | 3 | Backlog | Pending | Pending | No |
| 32 | Discard a hunk with confirmation. | 3 | Backlog | Pending | Pending | No |
| 33 | Commit view listing every commit on the branch with author, date and file count. | 6 | Backlog | Pending | Pending | No |
| 34 | Per-commit diff and the ability to step through commits. | 6 | Backlog | Pending | Pending | No |
| 35 | Commits counter badge showing how many commits the branch holds. | 6 | Backlog | Pending | Pending | No |
| 36 | Edit a commit message, using reword or amend as appropriate. | 6 | Backlog | Pending | Pending | No |
| 37 | Push to remote, with force-with-lease when history was edited and the user confirms. | 6 | Backlog | Pending | Pending | No |
| 38 | Multi-root workspace and worktree support. | 3 | Backlog | Pending | Pending | No |
| 39 | Provider adapters for GitHub, Bitbucket and GitLab. | 6 | Backlog | Pending | Pending | No |
| 40 | Sign in using VS Code's authentication API where available, otherwise secure token storage. | 6 | Backlog | Pending | Pending | No |
| 41 | Review description editor with Markdown and live preview, templates supported. | 6 | Backlog | Pending | Pending | No |
| 42 | Pair the description with the remote pull request description. | 6 | Backlog | Pending | Pending | No |
| 43 | Pull the remote description into the editor. | 6 | Backlog | Pending | Pending | No |
| 44 | Push the edited description to the remote. | 6 | Backlog | Pending | Pending | No |
| 45 | Conflict detection when local and remote descriptions differ, with a small merge view. | 6 | Backlog | Pending | Pending | No |
| 46 | Pull request link, state and reviewer display when a remote pull request exists. | 6 | Backlog | Pending | Pending | No |
| 47 | Export comments to Markdown. | 7 | Backlog | Pending | Pending | No |
| 48 | Export comments to XML. | 7 | Backlog | Pending | Pending | No |
| 49 | Export comments to JSON. | 7 | Backlog | Pending | Pending | No |
| 50 | Export comments to HTML report. | 7 | Backlog | Pending | Pending | No |
| 51 | Export comments to plain text and CSV. | 7 | Backlog | Pending | Pending | No |
| 52 | Export format picker with filters: severity, status, file, tag. | 7 | Backlog | Pending | Pending | No |
| 53 | Optional prompt bundle in the export: an instruction block telling an AI how to address each comment. | 7 | Backlog | Pending | Pending | No |
| 54 | Prompt templates, editable: address and fix, answer only, explain, write tests, refactor. | 7 | Backlog | Pending | Pending | No |
| 55 | Per-comment prompt override. | 7 | Backlog | Pending | Pending | No |
| 56 | Agent bridge file: a stable review file in the workspace that Copilot, Claude Code, Cursor and others can read directly with no manual export. | 7 | Backlog | Pending | Pending | No |
| 57 | Agent reply ingestion: agents write replies and resolutions back into the review file and the UI updates live. | 7 | Backlog | Pending | Pending | No |
| 58 | Commands for agents: list comments, reply, resolve, stage, so any extension or agent can drive the review. Copy to clipboard shortcut for pasting into any chat. | 7 | Backlog | Pending | Pending | No |
| 59 | Full-screen review tab inside VS Code. | 9 | Backlog | Pending | Pending | No |
| 60 | Open in browser: local server serving the same UI, with a copyable link. | 9 | Backlog | Pending | Pending | No |
| 61 | Static self-contained HTML export that can be shared as a file. | 9 | Backlog | Pending | Pending | No |
| 62 | Read-only share mode for the browser view. | 9 | Backlog | Pending | Pending | No |
| 63 | Built-in themes: follows VS Code, GitHub Light, GitHub Dark, Bitbucket Light, Bitbucket Dark, high contrast. | 8 | Backlog | Pending | Pending | No |
| 64 | Custom theme editor with colour pickers for diff, comment and severity colours. | 8 | Backlog | Pending | Pending | No |
| 65 | Import and export themes as JSON. | 8 | Backlog | Pending | Pending | No |
| 66 | Smooth animations: panel transitions, comment expand and collapse, resolve confirmation, with a reduced motion setting. | 8 | Backlog | Pending | Pending | No |
| 67 | First-run onboarding walkthrough with sample review. | 8 | Backlog | Pending | Pending | No |
| 68 | Keyboard shortcuts for everything, with a shortcut cheat sheet. | 8 | Backlog | Pending | Pending | No |
| 69 | Accessibility: screen reader labels, focus order, contrast checks. | 8 | Backlog | Pending | Pending | No |
| 70 | Settings page, telemetry off by default, localisation-ready strings. | 8 | Backlog | Pending | Pending | No |

## Post-1.0

The owner has approved remaining unbuilt roadmap work as post-1.0. This is not a claim that existing code works or that any row is Verified. At minimum, advanced comments (ranges/general/file comments, severity/tag filters, Markdown/suggested changes, replies, edit/delete/undo and resolve/reopen UI), additional diff features (context/navigation, folder-collapse behavior, theme-token syntax highlighting and virtualization), staging/commit/remote features, exports/bridge, themes/onboarding, browser/static viewers and other backlog capabilities are not 1.0. The focused single-line create/show/persist/reload comment path is in 1.0. Hosted sharing remains outside the local-only product scope.
