# Patterns

> **Status:** pattern notes only. No code for any pattern below exists in
> this template yet; each one lands with its first real consumer, in the
> shape described here.

Short notes for shapes a game built from this template copies when it
first needs them. Each section says when the pattern is needed, the shape
to copy, the traps, and where the pattern was measured (in toy-track,
read-only; the shape is restated here in neutral terms, not copied).

## Profile service

**When you need it:** a player has durable data that must survive a
rejoin or a server hop.

**Shape:** one session-locked profile per player through ProfileStore,
key `player_<UserId>`. The store name is `Example` live and
`ExampleStudio` in Studio, chosen with `RunService:IsStudio()`, so
playtest data never mixes with real data. Always supply a cancel
callback on load. Give the load a deadline longer than the
session-handoff time (measured: 40 seconds to take over a crashed
server's session, so a 45-second deadline), and space writes per player
(measured: at most once every 20 seconds). A `beforeLeave` hook lets
the owner of the data flush or settle in a fixed order before the
player's state is torn down; call it before the cleanup in
[Architecture](architecture.md).

**Traps:** when the load times out, mark the player unavailable for the
visit — count choices for the visit only, save nothing, and leave the
stored data untouched. Never warn on anything a client can trigger at
will.

**Measured in:** toy-track's `docs/profile.md` and
`docs/plot-saves.md` (storage).

## Schema migration

**When you need it:** you add a field to a stored template.

**Shape:** let the store's reconcile step fill missing keys from the
template, so a new field with a safe default needs no schema bump.
Read store data as `unknown` and validate it, keeping keys you do not
recognize.

**Traps:** never change an existing field's type or meaning — during a
deploy an older server still reads and writes, and it overwrites or
drops what it does not understand. When a shape must grow, add a new
field instead of enriching the old one. Never roll back past a store
widening: code from before the widening rewrites a document in the
narrower shape and erases the newer entries. A document written in a
newer format than the running code understands is read as unavailable
and never rewritten.

**Measured in:** toy-track's `docs/profile.md` and
`docs/shared-tracks.md` (older code).

## Analytics

**When you need it:** you want to report what players do beyond what the
dashboard already tracks (active users, retention, session time, frame
rate).

**Shape:** keep a registry of event names. Names are permanent:
append-only, new funnel steps go at the end, and a new event is one
name plus a field, not a name per case. Counted failures of ours go
through a closed `IssueKind` set (deliberately absent from this
template's `log.ts` — add it with its first consumer), reported at once
so a failure at shutdown is not lost. Batch the rest per player and
flush on leave. In Studio, debug-print events instead of recording them.

**Traps:** only the server sends; a client's request counts only
when the server accepts it. Client-originated data — the `Load*`
timings and `ClaimAttempt` presses — is the client's word, so it
counts only via a rate-limited remote the server accepts. Dedupe
repeats per kind and player per visit (or per kind per server), so
an outage is one count, not a
storm. Respect the budgets: 100 custom event names, 8,000 field-value
combinations across the whole experience, and a request rate of
120 + 20 × players per minute — send one name with fields rather than
one name per case.

**Measured in:** toy-track's `docs/analytics.md`.

## Entitlement `playerChecks`

**When you need it:** an entitlement answer comes from an external
service that can be slow or fail, and the answer is needed on a hot
path.

**Shape:** keep the last good answer per player and answer from it
synchronously — reads run in their own thread and never yield the
caller. Re-read on a slow cadence and on demand with spacing, retry a
failed read sooner than the next scheduled one, and keep the last good
answer while a read is failing.

**Traps:** with no good answer yet (`undefined` before the first good
read), treat the player as not entitled. A last-good answer is kept
indefinitely — staleness is bounded only by the recheck cadence
(120 s), not by an age check — so add an explicit age cutoff only
if a consumer needs fail-closed-on-expiry. A read that finishes
late must not overwrite a newer one.

**Measured in:** toy-track's `docs/game-pass.md`.

## Feedback, RTBF-first

**When you need it:** players send free text (or other personal data)
that you store.

**Shape:** per-player stores from day one: `Example_<UserId>` live and
`ExampleStudio_<UserId>` in Studio. Keys contain no `/` (the cloud API
reads it as a path), and writes carry the sender's user id so deletion
can find them. Right-to-be-forgotten deletion matches a fixed pattern
with a `{UserId}` token in a store, key, or scope name, so the
per-player shape is what makes deletion clear everything.

**Traps:** never copy player text into an issue — file a summary and
message keys only. Store text unfiltered only when it is never shown to
other players; filter it at display time if that ever changes. Rate
limit sends per player and per visit, and retry a failed write once
before warning.

**Measured in:** toy-track's `docs/feedback.md`.

## Moderation

**When you need it:** players can report or hide each other's content.

**Shape:** hiding is for the reporter only — the content disappears for
that player and for nobody else, however many players report it, and
the owner is never told. The developer reviews a stored copy later;
that review is the only way content is acted on for everyone. Review
tools default to the Studio stores and print a live banner first.

**Traps:** irreversible actions need both `--live` and `--yes`: either
one alone is a dry run (or an error), so a flag typed by mistake
cannot act on real data. Use a separate, destructive-action credential
that the everyday review key does not have. Dedupe repeat reports
from the same player in a short window, and keep a report only once
its copy is stored.

**Measured in:** toy-track's `docs/plot-reports.md`.

## UGC review-first

**When you need it:** players author or publish content other players
see.

**Shape:** nothing player-authored is public before review. Publishing
puts the item in a review queue first; the listed version stays live
until a replacement is approved, and a republish gets a new stamp and
goes back into review. A decision names one exact version and refuses
a stale one — the version must still be the one that was looked at.

**Traps:** write the review decision first, then the rest, so a rerun
after a crash finishes safely. A document in a newer format than the
running code understands is read as unavailable and never rewritten.
Never roll back past a store widening (see
[Schema migration](#schema-migration)).

**Measured in:** toy-track's `docs/shared-tracks.md`.

## Real-store tests

**When you need it:** fakes cannot prove the behavior — races between
servers, store caches, or cleanup against the real store.

**Shape:** run them against the real data stores of a separate private
universe, never the live universe and never in CI. They share the
test place with the in-engine Jest tests (`npm test`), so run one at a
time. Each run takes its own range of fake user ids, cleans up with
its own tasks at the end, and probes each id with an uncached read to
prove the keys are gone.

**Traps:** task creation is rate limited per API key, so the runner
stays under the limit and retries a 429. A run that dies leaves keys
behind; cleanup by run id must be possible afterwards.

**Measured in:** toy-track's `docs/shared-tracks.md` (real-store tests).

## Physics-check pattern

**When you need it:** behavior depends on a physics simulation, which
in-engine specs cannot run.

**Shape:** drive every item through short scripted tests in Studio
Play and judge each one pass, warn, or fail. A committed baseline
file records what the current code is known to trip, so a run fails
only on something worse than the baseline; `--update-baseline`
rewrites the file (a filtered run merges only what it ran). A
`--self-test` mode plants known faults and passes only when each fault
is caught, proving the harness itself still works. Exit codes
separate "something failed" from "could not measure".

**Traps:** a baseline entry hides a rise, so do not baseline a failure
you have not consciously accepted. Keep the pure planning and
judging logic in files that ordinary checks can test; only the
physics itself runs in Studio.

**Measured in:** toy-track's `docs/vehicles.md` (vehicle checks).
