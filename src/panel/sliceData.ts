import type {
  DiffDocument,
  DiffFileSummary,
  NormalizedFilePatch,
} from "../shared/diff";
import type { RepositoryId, ReviewScope } from "../shared/git";
import { strings as compiledStrings, type MessageKey } from "../shared/i18n";
import { err, ok, type Result, type ReviewError } from "../shared/result";
import {
  boundedString,
  exactKeys,
  isId,
  isRecord,
  isSafeInteger,
  isStringEnum,
  utcIso,
  validateJsonSize,
  validScope,
} from "../shared/validation";
import type { ReviewSnapshot } from "../store/ReviewStore";
import { parseReviewSession } from "../store/schema";

/** Private payload for the restricted saved-review bootstrap. */
export interface SliceBootstrap {
  readonly protocolVersion: 1;
  readonly capabilities: readonly [];
  readonly locale: string;
  readonly strings: Readonly<Record<MessageKey, string>>;
  readonly repositories: readonly {
    readonly id: RepositoryId;
    readonly label: string;
  }[];
  readonly activeSession: ReviewSnapshot | null;
  readonly diffState: "notLoaded" | "noRepository";
}

const MIB = 1024 * 1024;
const SNAPSHOT_LIMIT = 16 * MIB;
const BOOTSTRAP_FRAMING_LIMIT = MIB;
const PATCH_METADATA_LIMIT = 64 * 1024;
const SESSION_FIELDS = [
  "schemaVersion",
  "id",
  "revision",
  "repositoryId",
  "title",
  "scope",
  "description",
  "threads",
  "activity",
  "createdAt",
  "updatedAt",
] as const;
const SUMMARY_FIELDS = [
  "fileId",
  "snapshotId",
  "status",
  "additions",
  "deletions",
  "isBinary",
] as const;
const PATH_FIELDS = ["oldPath", "newPath"] as const;
const CATALOGUE_KEYS = Object.keys(compiledStrings);
const ERROR_CODES = [
  "invalidInput",
  "sizeLimit",
  "unsupportedSchema",
  "corruptStore",
  "revisionConflict",
  "staleSnapshot",
  "notFound",
  "notAllowed",
  "gitUnavailable",
  "gitFailure",
  "remoteConflict",
  "authentication",
  "offline",
  "cancelled",
  "ioFailure",
  "idempotencyConflict",
  "undoConflict",
  "undoUnavailable",
] as const satisfies readonly ReviewError["code"][];

const invalid = (): Result<never> =>
  err({
    code: "invalidInput",
    messageKey: "review.invalidResponse",
    retryable: false,
  });
const tooLarge = (): Result<never> =>
  err({
    code: "sizeLimit",
    messageKey: "protocol.sizeLimit",
    retryable: false,
  });

function ownValue(value: object, key: string): unknown {
  const property = Object.getOwnPropertyDescriptor(value, key);
  if (!property || !property.enumerable || !("value" in property))
    throw new Error("Invalid data property");
  return property.value;
}

function plainRecord(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Detaches own JSON data before any semantic reads, including proxy reads. */
function decodeJson(input: unknown, maxBytes: number): Result<unknown> {
  let remaining = maxBytes;
  let oversized = false;
  const active = new WeakSet<object>();
  const charge = (bytes: number): void => {
    remaining -= bytes;
    if (remaining < 0) {
      oversized = true;
      throw new Error("JSON size limit");
    }
  };
  const copy = (value: unknown, depth: number): unknown => {
    if (depth > 64) throw new Error("JSON nesting limit");
    if (value === null) {
      charge(4);
      return null;
    }
    if (typeof value === "string") {
      charge(value.length + 2);
      return value;
    }
    if (typeof value === "boolean") {
      charge(value ? 4 : 5);
      return value;
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      charge(JSON.stringify(value).length);
      return value;
    }
    if (typeof value !== "object" || active.has(value))
      throw new Error("Invalid JSON value");
    active.add(value);
    if (Array.isArray(value)) {
      const prototype: unknown = Object.getPrototypeOf(value);
      const length: unknown = Object.getOwnPropertyDescriptor(
        value,
        "length",
      )?.value;
      if (
        (prototype !== Array.prototype && prototype !== null) ||
        !isSafeInteger(length) ||
        length < 0
      )
        throw new Error("Invalid JSON array");
      charge(length ? length + 1 : 2);
      if (Reflect.ownKeys(value).length !== length + 1)
        throw new Error("Invalid JSON array fields");
      const result: unknown[] = [];
      for (let index = 0; index < length; index++)
        result.push(copy(ownValue(value, String(index)), depth + 1));
      active.delete(value);
      return result;
    }
    if (!plainRecord(value)) throw new Error("Invalid JSON object");
    charge(2);
    const result: Record<string, unknown> = Object.create(null);
    let count = 0;
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") throw new Error("Invalid JSON key");
      charge(key.length + 3 + (count++ ? 1 : 0));
      result[key] = copy(ownValue(value, key), depth + 1);
    }
    active.delete(value);
    return result;
  };
  try {
    // The lower-bound charge bounds copying; the shared counter checks UTF-8
    // and escaped serialization without allocating a serialized payload.
    const value = copy(input, 0);
    const size = validateJsonSize(value, maxBytes, 6 * maxBytes);
    return size.ok ? ok(value) : size;
  } catch {
    return oversized ? tooLarge() : invalid();
  }
}

function snapshotData(
  value: unknown,
  repositoryId: RepositoryId,
): Result<ReviewSnapshot> {
  if (
    !isRecord(value) ||
    !exactKeys(value, ["session", "revision"]) ||
    !isId(repositoryId) ||
    !isSafeInteger(value.revision) ||
    value.revision < 0
  )
    return invalid();
  const session = parseReviewSession(value.session);
  if (!session.ok) return session;
  if (
    session.value.repositoryId !== repositoryId ||
    session.value.revision !== value.revision
  )
    return invalid();
  return ok({ session: session.value, revision: value.revision });
}

function sameScope(left: ReviewScope, right: ReviewScope): boolean {
  if (left.kind !== right.kind) return false;
  switch (left.kind) {
    case "working":
    case "staged":
      return true;
    case "commit":
      return right.kind === "commit" && left.commitOid === right.commitOid;
    case "range":
      return (
        right.kind === "range" &&
        left.startOid === right.startOid &&
        left.endOid === right.endOid
      );
    case "branch":
      return (
        right.kind === "branch" &&
        left.baseRef === right.baseRef &&
        left.headRef === right.headRef
      );
  }
}

function validSummary(
  value: unknown,
  required: readonly string[] = [],
  optional: readonly string[] = [],
): value is DiffFileSummary {
  return (
    isRecord(value) &&
    exactKeys(
      value,
      [...SUMMARY_FIELDS, ...required],
      [...PATH_FIELDS, ...optional],
    ) &&
    isId(value.fileId) &&
    isId(value.snapshotId) &&
    PATH_FIELDS.every((key) => {
      const path = value[key];
      return (
        path === undefined || (boundedString(path, 4096) && path.length > 0)
      );
    }) &&
    isStringEnum(value.status, [
      "added",
      "modified",
      "deleted",
      "renamed",
      "copied",
      "typeChanged",
      "untracked",
    ]) &&
    isSafeInteger(value.additions) &&
    value.additions >= 0 &&
    isSafeInteger(value.deletions) &&
    value.deletions >= 0 &&
    typeof value.isBinary === "boolean"
  );
}

/** Projects only portable session fields from a host-owned Store snapshot. */
export function projectSnapshot(
  value: ReviewSnapshot,
  repositoryId: RepositoryId,
): Result<ReviewSnapshot> {
  try {
    if (!plainRecord(value)) return invalid();
    const session = ownValue(value, "session");
    if (!plainRecord(session)) return invalid();
    const projected: Record<string, unknown> = Object.create(null);
    for (const key of SESSION_FIELDS) projected[key] = ownValue(session, key);
    return parseSnapshot(
      { session: projected, revision: ownValue(value, "revision") },
      repositoryId,
    );
  } catch {
    return invalid();
  }
}

/** Validates the private bootstrap payload before publishing client state. */
export function parseBootstrap(value: unknown): Result<SliceBootstrap> {
  const decoded = decodeJson(value, SNAPSHOT_LIMIT + BOOTSTRAP_FRAMING_LIMIT);
  if (!decoded.ok) return decoded;
  const data = decoded.value;
  if (
    !isRecord(data) ||
    !exactKeys(data, [
      "protocolVersion",
      "capabilities",
      "locale",
      "strings",
      "repositories",
      "activeSession",
      "diffState",
    ]) ||
    data.protocolVersion !== 1 ||
    !Array.isArray(data.capabilities) ||
    data.capabilities.length !== 0 ||
    !boundedString(data.locale, 128) ||
    !isRecord(data.strings) ||
    !exactKeys(data.strings, CATALOGUE_KEYS) ||
    !Object.values(data.strings).every((text) => boundedString(text, 4096)) ||
    !Array.isArray(data.repositories) ||
    data.repositories.length > 1
  )
    return invalid();
  const framing = validateJsonSize(
    { ...data, activeSession: null },
    BOOTSTRAP_FRAMING_LIMIT,
    6 * BOOTSTRAP_FRAMING_LIMIT,
  );
  if (!framing.ok) return framing;
  if (data.repositories.length === 0)
    return data.activeSession === null && data.diffState === "noRepository"
      ? ok(data as unknown as SliceBootstrap)
      : invalid();
  const repository: unknown = data.repositories[0];
  if (
    !isRecord(repository) ||
    !exactKeys(repository, ["id", "label"]) ||
    !isId(repository.id) ||
    !boundedString(repository.label, 4096) ||
    repository.label.length === 0 ||
    data.diffState !== "notLoaded"
  )
    return invalid();
  const session = parseSnapshot(
    data.activeSession,
    repository.id as RepositoryId,
  );
  if (!session.ok) return session;
  return ok({
    ...data,
    activeSession: session.value,
  } as unknown as SliceBootstrap);
}

/** Validates a strict snapshot against the selected registered repository. */
export function parseSnapshot(
  value: unknown,
  repositoryId: RepositoryId,
): Result<ReviewSnapshot> {
  const decoded = decodeJson(value, SNAPSHOT_LIMIT);
  return decoded.ok ? snapshotData(decoded.value, repositoryId) : decoded;
}

/** Validates a captured document against its host-owned repository and scope. */
export function parseDocument(
  value: unknown,
  repositoryId: RepositoryId,
  scope: ReviewScope,
): Result<DiffDocument> {
  const decoded = decodeJson(value, SNAPSHOT_LIMIT);
  if (!decoded.ok) return decoded;
  const savedScope = decodeJson(scope, 4096);
  if (!savedScope.ok || !validScope(savedScope.value)) return invalid();
  const data = decoded.value;
  if (
    !isRecord(data) ||
    !exactKeys(
      data,
      [
        "snapshotId",
        "repositoryId",
        "scope",
        "files",
        "createdAt",
        "freshnessFingerprint",
      ],
      ["headOid", "indexFingerprint"],
    ) ||
    !isId(repositoryId) ||
    data.repositoryId !== repositoryId ||
    !isId(data.snapshotId) ||
    !validScope(data.scope) ||
    !sameScope(data.scope, savedScope.value) ||
    !utcIso(data.createdAt) ||
    !isId(data.freshnessFingerprint) ||
    (data.headOid !== undefined && !isId(data.headOid)) ||
    (data.indexFingerprint !== undefined && !isId(data.indexFingerprint)) ||
    !Array.isArray(data.files)
  )
    return invalid();
  const ids = new Set<string>();
  for (const file of data.files as unknown[]) {
    if (
      !validSummary(file) ||
      file.snapshotId !== data.snapshotId ||
      ids.has(file.fileId)
    )
      return invalid();
    ids.add(file.fileId);
  }
  return ok(data as unknown as DiffDocument);
}

/** Validates a lazy patch against every field of the captured file summary. */
export function parsePatch(
  value: unknown,
  summary: DiffFileSummary,
): Result<NormalizedFilePatch> {
  const decoded = decodeJson(value, SNAPSHOT_LIMIT + PATCH_METADATA_LIMIT);
  if (!decoded.ok) return decoded;
  const captured = decodeJson(summary, PATCH_METADATA_LIMIT);
  if (!captured.ok) return invalid();
  const leaf = captured.value;
  if (!validSummary(leaf)) return invalid();
  const data = decoded.value;
  if (
    !isRecord(data) ||
    !validSummary(data, ["patchText"], ["oldBlobOid", "newBlobOid"]) ||
    ![...SUMMARY_FIELDS, ...PATH_FIELDS].every(
      (key) => data[key] === leaf[key],
    ) ||
    (data.oldBlobOid !== undefined && !isId(data.oldBlobOid)) ||
    (data.newBlobOid !== undefined && !isId(data.newBlobOid)) ||
    typeof data.patchText !== "string"
  )
    return invalid();
  if (!boundedString(data.patchText, SNAPSHOT_LIMIT)) return tooLarge();
  const metadata = { ...data };
  delete metadata.patchText;
  const size = validateJsonSize(
    metadata,
    PATCH_METADATA_LIMIT,
    6 * PATCH_METADATA_LIMIT,
  );
  return size.ok ? ok(data as unknown as NormalizedFilePatch) : size;
}

/** Validates and projects a controlled host failure without private details. */
export function parseFailure(value: unknown): Result<never> {
  const decoded = decodeJson(value, PATCH_METADATA_LIMIT);
  if (!decoded.ok) return decoded;
  const data = decoded.value;
  if (
    !isRecord(data) ||
    !exactKeys(data, ["code", "messageKey", "retryable"], ["details"]) ||
    !isStringEnum(data.code, ERROR_CODES) ||
    !boundedString(data.messageKey, 4096) ||
    data.messageKey.length === 0 ||
    typeof data.retryable !== "boolean" ||
    (data.details !== undefined && !isRecord(data.details))
  )
    return invalid();
  const error: ReviewError = {
    code: data.code,
    messageKey: data.messageKey,
    retryable: data.retryable,
  };
  if (isRecord(data.details)) {
    const details: Record<string, string | number | boolean> = {};
    if (isId(data.details.sessionId))
      details.sessionId = data.details.sessionId;
    for (const key of [
      "currentRevision",
      "lastAcceptedRevision",
      "candidateRevision",
    ]) {
      const revision = data.details[key];
      if (isSafeInteger(revision) && revision >= 0) details[key] = revision;
    }
    if (isStringEnum(data.details.outcome, ["unknown", "uncertain"]))
      details.outcome = data.details.outcome;
    if (Object.keys(details).length > 0) error.details = details;
  }
  return err(error);
}
