export type ReviewErrorCode =
  | "invalidInput"
  | "sizeLimit"
  | "unsupportedSchema"
  | "corruptStore"
  | "revisionConflict"
  | "staleSnapshot"
  | "notFound"
  | "notAllowed"
  | "gitUnavailable"
  | "gitFailure"
  | "remoteConflict"
  | "authentication"
  | "offline"
  | "cancelled"
  | "ioFailure"
  | "idempotencyConflict"
  | "undoConflict"
  | "undoUnavailable";

export interface ReviewError {
  code: ReviewErrorCode;
  messageKey: string;
  details?: Readonly<Record<string, string | number | boolean>>;
  retryable: boolean;
}

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ReviewError };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const err = (error: ReviewError): Result<never> => ({
  ok: false,
  error,
});
export const isOk = <T>(
  result: Result<T>,
): result is { readonly ok: true; readonly value: T } => result.ok;
export const isErr = <T>(
  result: Result<T>,
): result is { readonly ok: false; readonly error: ReviewError } => !result.ok;
