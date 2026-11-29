import type { Result } from "../shared/result";
import { isRecord } from "../shared/validation";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
const api =
  typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : undefined;
let sequence = 0;

/** Resolves only the corresponding host bootstrap and cleans up on every outcome. */
export function connectWorkspace(): Promise<Result<unknown>> {
  return new Promise((resolve) => {
    const requestId = `bootstrap-${++sequence}`;
    const failure: Result<never> = {
      ok: false,
      error: {
        code: "ioFailure",
        messageKey: "app.connectionFailed",
        retryable: true,
      },
    };
    const finish = (result: Result<unknown>): void => {
      clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
      resolve(result);
    };
    const onMessage = (event: MessageEvent<unknown>): void => {
      const value = event.data;
      if (
        !isRecord(value) ||
        value.protocolVersion !== 1 ||
        value.type !== "response" ||
        value.requestId !== requestId ||
        !isRecord(value.result) ||
        typeof value.result.ok !== "boolean"
      )
        return;
      finish(
        value.result.ok && "value" in value.result
          ? { ok: true, value: value.result.value }
          : failure,
      );
    };
    const timeout = setTimeout(() => finish(failure), 10_000);
    if (!api) {
      finish(failure);
      return;
    }
    window.addEventListener("message", onMessage);
    try {
      api.postMessage({
        protocolVersion: 1,
        requestId,
        type: "bootstrap",
        payload: {},
      });
    } catch {
      finish(failure);
    }
  });
}
