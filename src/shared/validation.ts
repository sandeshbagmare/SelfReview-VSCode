import { err, ok, type Result } from "./result";
import type { ReviewScope } from "./git";
import type { PullRequestLocator, RemoteRevision } from "./remote";

export const MAX_REQUEST_BYTES = 1024 * 1024 + 16 * 1024;
export const MAX_REQUEST_SERIALIZED_BYTES = 6 * 1024 * 1024 + 16 * 1024;
export const MAX_REMOTE_ORIGIN_BYTES = 2048;
export const MAX_REMOTE_SEGMENT_BYTES = 256;
export const MAX_REMOTE_NAMESPACE_BYTES = 4096;

export const isStringEnum = <T extends string>(
  value: unknown,
  allowed: readonly T[],
): value is T => typeof value === "string" && allowed.includes(value as T);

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
  typeof value === "string" &&
  value.length <= bytes &&
  utf8Length(value) <= bytes;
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
    !isStringEnum(repo.provider, ["github", "bitbucket", "gitlab"]) ||
    !boundedString(repo.origin, MAX_REMOTE_ORIGIN_BYTES) ||
    !Array.isArray(repo.namespace) ||
    repo.namespace.length < 1 ||
    repo.namespace.length > 20 ||
    !repo.namespace.every(
      (part) => isId(part) && boundedString(part, MAX_REMOTE_SEGMENT_BYTES),
    ) ||
    remoteLocatorExceedsLimits(value) ||
    !isId(repo.name) ||
    !boundedString(repo.name, MAX_REMOTE_SEGMENT_BYTES)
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

/** Checks metadata budgets before URL parsing or concatenating a remote path. */
export function remoteLocatorExceedsLimits(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.repository)) return false;
  const repo = value.repository;
  if (
    typeof repo.origin === "string" &&
    !boundedString(repo.origin, MAX_REMOTE_ORIGIN_BYTES)
  )
    return true;
  if (
    typeof repo.name === "string" &&
    !boundedString(repo.name, MAX_REMOTE_SEGMENT_BYTES)
  )
    return true;
  if (Array.isArray(repo.namespace)) {
    if (repo.namespace.length > 20) return true;
    let bytes = Math.max(0, repo.namespace.length - 1);
    for (const part of repo.namespace) {
      if (typeof part !== "string") continue;
      if (!boundedString(part, MAX_REMOTE_SEGMENT_BYTES)) return true;
      bytes += utf8Length(part);
      if (bytes > MAX_REMOTE_NAMESPACE_BYTES) return true;
    }
  }
  return false;
}

/** Measures bounded plain JSON without serializing it or invoking coercion hooks. */
export function validateJsonSize(
  input: unknown,
  maxBytes: number,
  maxSerializedBytes = maxBytes,
): Result<void> {
  let bytes = 0;
  let serializedBytes = 0;
  let tooLarge = false;
  const active = new WeakSet<object>();
  const add = (count: number, serializedCount = count): boolean => {
    bytes += count;
    serializedBytes += serializedCount;
    if (bytes > maxBytes || serializedBytes > maxSerializedBytes)
      tooLarge = true;
    return !tooLarge;
  };
  const string = (value: string): boolean => {
    if (
      value.length >
      Math.min(maxBytes - bytes - 2, maxSerializedBytes - serializedBytes - 2)
    ) {
      tooLarge = true;
      return false;
    }
    if (!add(2)) return false;
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      let width = 1;
      let decodedWidth: number | undefined;
      if (code === 34 || code === 92 || [8, 9, 10, 12, 13].includes(code))
        width = 2;
      else if (code < 32) width = 6;
      else if (code < 128) width = 1;
      else if (code < 2048) width = 2;
      else if (code >= 0xd800 && code <= 0xdbff) {
        const next = value.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          width = 4;
          i++;
        } else width = 6;
      } else if (code >= 0xdc00 && code <= 0xdfff) width = 6;
      else width = 3;
      if (code < 128) decodedWidth = 1;
      else if (code >= 0xd800 && code <= 0xdfff && width === 6)
        decodedWidth = 3;
      if (!add(decodedWidth ?? width, width)) return false;
    }
    return true;
  };
  const visit = (value: unknown, depth: number): boolean => {
    if (depth > 64) return false;
    if (value === null) return add(4);
    if (typeof value === "string") return string(value);
    if (typeof value === "boolean") return add(value ? 4 : 5);
    if (typeof value === "number")
      return Number.isFinite(value) && add(JSON.stringify(value).length);
    if (typeof value !== "object" || active.has(value)) return false;
    const proto: unknown = Object.getPrototypeOf(value);
    if (!Array.isArray(value) && proto !== Object.prototype && proto !== null)
      return false;
    active.add(value);
    let valid = true;
    if (Array.isArray(value)) {
      if (!add(value.length ? value.length + 1 : 2)) return false;
      for (let i = 0; valid && i < value.length; i++) {
        const property = Object.getOwnPropertyDescriptor(value, i);
        valid =
          !!property && "value" in property && visit(property.value, depth + 1);
      }
    } else {
      valid = add(2);
      let count = 0;
      for (const key in value) {
        if (!valid) break;
        if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
        const property = Object.getOwnPropertyDescriptor(value, key);
        valid =
          !!property &&
          "value" in property &&
          (count++ === 0 || add(1)) &&
          string(key) &&
          add(1) &&
          visit(property.value, depth + 1);
      }
    }
    active.delete(value);
    return valid;
  };
  try {
    if (visit(input, 0)) return ok(undefined);
  } catch {
    /* Accessor/proxy failures are invalid data, never host exceptions. */
  }
  return err({
    code: tooLarge ? "sizeLimit" : "invalidInput",
    messageKey: tooLarge ? "protocol.sizeLimit" : "protocol.invalidJson",
    retryable: false,
  });
}
