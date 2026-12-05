# Owner decision: explicit interrupted-save confirmation

2026-12-05. The owner selected **“Allow confirmation (Recommended)”** in response to this question:

> The current protocol requires explicit recovery consent but forbids new UI. May I add a native VS Code confirmation only when Open Review encounters an interrupted save? Confirmation would authorize only that inspected save; Cancel changes nothing. No new command or automatic recovery.

This is a narrow exception to the protocol's no-new-UI restriction. An explicit existing **Open Review** invocation may offer an extension-owned native confirmation identifying the repository, session/revision and inspected transaction/action. Only that confirmation authorizes that inspected save. Dismissal or Cancel performs no resolution. Opening/reopening the panel, bootstrap, ordinary load/retry, matching files or regranting trust alone remains non-authorizing. Do not introduce a public/webview recovery command or change portable schema-2 data.

Fresh trust, writability, root registration/generation and the exact inspected journal/plan/prefix must be revalidated before effects; stale consent is unusable. Unknown/torn/ambiguous history, foreign locks and changed external data remain blocked and retained. The UI exception grants no new overwrite/delete power and does not approve any proposed lock-proof transfer, resolution grammar or partial-plan continuation without independent design/source/test review. Original byte, receipt, replay, event, deadline and platform gates remain.

This records a product decision, not implementation, tester evidence, owner approval of unreviewed mechanics or release Go. Scope remains the focused 1.0 workflow in PROJECT.md; release remains No-go.
