# Review and Git boundary amendment

T-028 implements the six bounded corrections accepted in the T-028 preparation and
T-003/T-005 decision reports. Source declarations are authoritative for spelling.
Schema version remains 2; operation and receipt names, request envelopes, Result,
storage locations, the five scopes and the semantic diff model are unchanged.

## Host mutation context

`ReviewStore.apply` and `applyBatch` require `ReviewMutationContext.authors`, a
host-only `ReadonlyMap<operationId, ReviewAuthor>`. T-005 must validate an author
for every submitted ID before transaction work, including exact replays. Clock
and UUID generation remain injected dependencies. Context and actor claims never
enter JSON operations or webview/file envelopes. T-006 supplies the local user;
T-018 supplies agent authors in a separate namespace derived from validated client
labels, including mixed-client batches. Labels are display metadata, not proof of
identity. There is one write boundary and no mutable global current actor.

T-005 hashes canonical UTF-8 JSON of
`{domain:'selfreview.operation.v1',operation,actor:{id,kind}}` using SHA-256 with
lowercase 64-hex output. Recursively sort object keys, preserve arrays, exact
strings and null, and omit absent properties. Reject non-JSON data first. Exclude
displayName, operationId, expectedRevision and time. Changed identity/kind or
payload conflicts; changed display labels/rebased revision do not duplicate a
receipt or rewrite the original author. Migration markers use the separate
`selfreview.migration.v1` domain and system actor. This amendment declares the
boundary and policy; it does not implement hashing, replay or transactions.

## Disk document and session snapshots

`ReviewDocument` extends `ReviewSession` with required `submissions`, including an
empty array. `parseReviewDocument` checks the whole 16 MiB plain-JSON budget,
allows only session own fields plus submissions, explicitly projects those
session fields and calls the existing strict `parseReviewSession`. Session
parsing still rejects submissions and all other unknown fields.

At most 100 proposals are allowed. Each has a unique UUID operationId, the
document sessionId, one common nonnegative safe baseRevision, clientId matching
`[A-Za-z0-9._-]{1,64}`, optional displayName of 1–80 Unicode code points and an
exact `comment.reply` or `thread.setStatus` operation. Base revision need not equal
the stored revision at this structural boundary; ingestion owns that conflict
check. Existing nested operation/enum/body/path rules apply. Unknown fields,
including actor/context/source/private metadata, are rejected. Proposals and
history count toward the same serialized 16 MiB ceiling.

T-005 writes accepted documents with `submissions: []`. Before T-018, generic
load/save must preserve nonempty proposals and fail with actionable unavailable
ingestion/recovery guidance; it must neither execute nor clear them. Snapshots,
bootstrap, exports and views must explicitly project **ReviewSession own
fields**, excluding proposals, inverse records and persistence internals.
Readonly typing and structural assignment do not provide that runtime isolation.
The document parser's projection is implemented here; Store/snapshot projection
and before-ingestion preservation still require T-005 behavior tests. Raw reads
must bound bytes before JSON parsing. Invalid unshipped v2/future/corrupt files
remain preserved for recovery; there is no schema 3 conversion.

## Activity and resolvable history

Every activity entry has exact receipt fields, UTC time, a canonical 64-hex hash,
and a positive appliedAtRevision no greater than the session revision. New event
IDs are host UUIDs; bounded opaque legacy IDs remain readable. Normal actors are
user/agent ReviewAuthor records. Only the revision-1 `legacy.statusPreserved`
marker permits the exact actor `{kind:'system',id:'selfreview:migration'}`, no
displayName, and literal `legacyStatus:'wontfix'`.

Activity revisions are non-decreasing in array order. Equal revisions are valid
for entries in one atomic batch, and their array order is preserved.

References are typed: `{kind:'thread',id}` or
`{kind:'comment',id,threadId}`. They are unique by `(kind,id)` within an event and
all belong to one parent thread. Cross-kind equal legacy strings remain separate
identities. Comment parentage is consistent across live and historical records.

| Kind                                               | Ordered entityRefs                                                      |
| -------------------------------------------------- | ----------------------------------------------------------------------- |
| thread.added                                       | Thread and its root comment                                             |
| thread.updated / thread.resolved / thread.reopened | Thread                                                                  |
| comment.replied / comment.edited / comment.deleted | Affected comment with parent; replied/deleted comments are replies      |
| thread.deleted                                     | Thread followed by every removed comment, root first, in original order |
| review.undone                                      | Actual affected refs, targetOperationId, effect remove/restore/update   |
| legacy.statusPreserved                             | Thread                                                                  |

The schema builds a catalogue from live identities and body-free inventories in
comment/thread deletion and undo-removal events. Ordinary references must resolve
against this union. Deletion inventories do not invent the parent of a removed
reply. Root identity and observable comment order must agree; duplicate creation
events cannot reuse an earlier identity. Restoration keeps the original identity
and its older history. These checks do not authenticate an editable file or
reconstruct every lifecycle transition. T-005 must capture every deletion's real
pre-state inventory and enforce lifecycle/inverse preconditions. The schema's
document budget bounds retained history; receipts are never silently truncated.

Undo targets an earlier non-migration, non-undo operation in array order, including
an earlier operation at the same atomic revision. Add/reply undo uses remove;
deletion undo uses restore; edit/metadata/status undo uses update. Its ordered refs
must exactly match that target's affected inventory. Self/future/undo-of-undo
targets, wrong effects and changed inventories fail. Inverse bodies remain
transient host memory; there is no persisted undo stack or redo.

`OperationReceipt` stays unchanged. T-005 projects entityIds as the thread ID
followed by affected comment IDs in event order; a comment-only event includes its
parent first. Do not deduplicate equal cross-kind strings. Actual delete/undo,
reload/replay and stable receipt behavior remains T-005 / FOUND-003 evidence.

## Legacy provenance and safe failures

Range anchors may contain migration-only `legacyCommitHash`, preserving absent,
empty and up-to-256 UTF-8-byte strings consistently in both anchor validators.
It is opaque data, never a blobOid, snapshotId or executable Git argument. New
callers cannot make anchor/provenance claims trusted; T-005/T-006 verify or derive
host-owned anchor information.

Import preserves IDs, order, exact bodies, times, paths, side, positive line and
contextHash; commitHash goes only to legacyCommitHash. Only an actual ai-origin
root becomes agent; all replies and human-origin roots remain user. Assign host
UUID author IDs consistently per exact `(kind,displayName)` pair; preserve the
display name. Old categories map to tags with minor priority; wontfix maps to
resolved plus the migration marker. The successful import is revision 1 at host
migration time, while original message times remain original. Valid unresolved
Git anchors start unmapped. Malformed required fields, unknown source/schema or
overflow block the whole import with original bytes retained; no invented line 1,
general-anchor fallback or dropped record is permitted. Conversion and idempotent
persistence remain T-005 work.

Result retains its existing shape and scalar safe details; only `undoConflict`
and `undoUnavailable` are added. Known-state failures supply safe sessionId and
nonnegative safe-integer currentRevision. Callers keep drafts, read getSnapshot
and explicitly resubmit; a newer snapshot is legitimate and no retry is implicit.
Pre/post-rename uncertainty remains private T-005 policy using ioFailure /
store.commitUncertain and outcome/lastAcceptedRevision/candidateRevision details,
never a fabricated currentRevision or success acknowledgement.

## Git reads and SourceLine

`GitReadOptions.signal` is host-only. Discovery, scope resolution and captured
content/patch/context reads accept trailing optional options because they may
perform expensive Git/disk work. DiffOptions extends those options and preserves
its signal. A bounded cached getRepository lookup and mutation DTOs are unchanged.

`getContext(snapshotId,fileId,side:DiffSide,range,options?)` returns readonly
SourceLine records, not DiffRows. Ranges use positive safe-integer 1-based inclusive
physical coordinates; reject zero/fractional/reversed ranges. End clamps at EOF;
start beyond EOF and a present empty file return `[]`. An absent side returns
notFound / git.sideMissing. Read immutable captured Git review text. Split only at
LF: text excludes LF but retains CR, bare CR, BOM and decoded characters. Only the
actual final unterminated physical line has noFinalNewline true; a terminal LF
adds no phantom line. Thus empty text has zero lines, `"\n"` has one terminated
empty line and `"a\r\nb"` yields `{1,"a\r",false}`, `{2,"b",true}`.

T-003 proves capture, strict decoding, side absence, EOF, limits and actual
cancellation/termination behavior. Cancellation returns cancelled without
publishing unfinished output or discarding a retained snapshot owned by another
request; callers correlate snapshot/file/side and ignore stale responses. These
declarations do not implement a parser or runner. Slot 4 owns old/new alignment
and DiffRows; unchanged-gap expansion remains T-007. DiffContextWindow and all
existing diff DTOs stay unchanged.

Before enabling diff.context, T-006 must add and strictly validate required side
on that currently disabled JSON route, rejecting missing/coercible/unknown sides.
No AbortSignal enters JSON. FOUND-004's redacted diagnostic callback remains
T-006. No protocol, dispatcher, service, watcher, ingestion or staging behavior is
implemented in this amendment.
