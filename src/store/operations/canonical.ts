import { createHash } from "node:crypto";
import type {
  ReviewAuthor,
  ReviewOperation,
  ReviewSession,
} from "../../shared/review";

export const isUuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );

/** Canonicalizes already validated plain JSON, retaining exact strings and array order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export const fingerprint = (bytes: string | Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

export const operationHash = (
  operation: ReviewOperation,
  actor: ReviewAuthor,
): string =>
  fingerprint(
    canonicalJson({
      domain: "selfreview.operation.v1",
      operation,
      actor: { id: actor.id, kind: actor.kind },
    }),
  );

/** Copies only the portable session's own fields across the disk boundary. */
export function projectSession(value: ReviewSession): ReviewSession {
  return {
    schemaVersion: value.schemaVersion,
    id: value.id,
    revision: value.revision,
    repositoryId: value.repositoryId,
    title: value.title,
    scope: value.scope,
    description: value.description,
    threads: value.threads,
    activity: value.activity,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

export function freeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
