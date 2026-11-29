import type { ReviewScope } from "./git";
import type { PullRequestLocator, RemoteRevision } from "./remote";

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function exactKeys(
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = [],
): boolean {
  const allowed = new Set([...required, ...optional]);
  return (
    required.every((key) => Object.prototype.hasOwnProperty.call(value, key)) &&
    Object.keys(value).every((key) => allowed.has(key))
  );
}

export const isId = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= 256 &&
  !/[\u0000-\u001f\u007f]/.test(value);
export const isSafeInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value);
export const utf8Length = (value: string): number =>
  new TextEncoder().encode(value).length;
export const boundedString = (value: unknown, bytes: number): value is string =>
  typeof value === "string" && utf8Length(value) <= bytes;
export const safePath = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= 4096 &&
  !/[\u0000-\u001f\\:]/.test(value) &&
  !value.startsWith("/") &&
  !value
    .split("/")
    .some((part) => part === ".." || part === "." || part === "");
export const utcIso = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value;

export function validScope(value: unknown): value is ReviewScope {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case "working":
    case "staged":
      return exactKeys(value, ["kind"]);
    case "commit":
      return exactKeys(value, ["kind", "commitOid"]) && isId(value.commitOid);
    case "range":
      return (
        exactKeys(value, ["kind", "startOid", "endOid"]) &&
        isId(value.startOid) &&
        isId(value.endOid)
      );
    case "branch":
      return (
        exactKeys(value, ["kind", "baseRef", "headRef"]) &&
        isId(value.baseRef) &&
        isId(value.headRef)
      );
    default:
      return false;
  }
}

export function validRevision(value: unknown): value is RemoteRevision {
  return (
    isRecord(value) &&
    exactKeys(value, ["token", "mode"]) &&
    isId(value.token) &&
    (value.mode === "conditional" || value.mode === "preflight")
  );
}

export function validLocator(value: unknown): value is PullRequestLocator {
  if (
    !isRecord(value) ||
    !exactKeys(value, ["repository", "number"]) ||
    !isSafeInteger(value.number) ||
    value.number < 1
  )
    return false;
  const repo = value.repository;
  if (
    !isRecord(repo) ||
    !exactKeys(repo, ["provider", "origin", "namespace", "name"]) ||
    !["github", "bitbucket", "gitlab"].includes(String(repo.provider)) ||
    typeof repo.origin !== "string" ||
    !Array.isArray(repo.namespace) ||
    repo.namespace.length < 1 ||
    repo.namespace.length > 20 ||
    !repo.namespace.every(isId) ||
    !isId(repo.name)
  )
    return false;
  try {
    const origin = new URL(repo.origin);
    return (
      origin.protocol === "https:" &&
      origin.origin === repo.origin &&
      !origin.username &&
      !origin.password
    );
  } catch {
    return false;
  }
}
