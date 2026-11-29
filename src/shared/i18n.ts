export const strings = {
  "app.title": "SelfReview",
  "app.description": "Review Git changes and discuss findings before you push.",
  "app.loading": "Connecting to the review workspace…",
  "app.ready": "Review workspace connected.",
  "app.foundation":
    "The review foundation is ready. Diff and comment tools are being integrated.",
  "app.retry": "Retry connection",
  "app.connectionFailed":
    "Could not connect to the review workspace. Retry or reopen the review.",
  "protocol.workspaceUntrusted":
    "Trust this workspace before opening SelfReview.",
  "protocol.readOnly": "This review can only be viewed.",
  "protocol.routeNotAvailable": "This review action is not available yet.",
  "protocol.unexpectedFailure":
    "The review could not be loaded. Retry the action.",
} as const;

export type MessageKey = keyof typeof strings;
