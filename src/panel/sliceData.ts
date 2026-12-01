import type {
  DiffDocument,
  DiffFileSummary,
  NormalizedFilePatch,
} from "../shared/diff";
import type { RepositoryId, ReviewScope } from "../shared/git";
import type { MessageKey } from "../shared/i18n";
import { err, type Result } from "../shared/result";
import type { ReviewSnapshot } from "../store/ReviewStore";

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

const unavailable = (): Result<never> =>
  err({
    code: "notAllowed",
    messageKey: "protocol.routeNotAvailable",
    retryable: false,
  });

/** Projects only portable session fields from a host-owned Store snapshot. */
export function projectSnapshot(
  _value: ReviewSnapshot,
  _repositoryId: RepositoryId,
): Result<ReviewSnapshot> {
  return unavailable();
}

/** Validates the private bootstrap payload before publishing client state. */
export function parseBootstrap(_value: unknown): Result<SliceBootstrap> {
  return unavailable();
}

/** Validates a strict snapshot against the selected registered repository. */
export function parseSnapshot(
  _value: unknown,
  _repositoryId: RepositoryId,
): Result<ReviewSnapshot> {
  return unavailable();
}

/** Validates a captured document against its host-owned repository and scope. */
export function parseDocument(
  _value: unknown,
  _repositoryId: RepositoryId,
  _scope: ReviewScope,
): Result<DiffDocument> {
  return unavailable();
}

/** Validates a lazy patch against every field of the captured file summary. */
export function parsePatch(
  _value: unknown,
  _summary: DiffFileSummary,
): Result<NormalizedFilePatch> {
  return unavailable();
}

/** Validates and projects a controlled host failure without private details. */
export function parseFailure(_value: unknown): Result<never> {
  return unavailable();
}
