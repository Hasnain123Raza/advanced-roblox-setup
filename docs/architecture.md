# Architecture

How systems are put together in this template. This is the seed version: one
neutral example per pattern, in `src/server/example/` and
`src/client/example/`. Copy the shape when a real feature lands; do not grow
the example into a system.

## One fact, one source

Each fact is owned by one system, which keeps the state and announces changes
after the fact. Other systems ask the owner through the handle it returns, or
listen for the announcement. Nothing reads another system's module state, and
nothing centralizes a list every feature must remember to add itself to.

## Service / controller shape

A server system is `start<Name>Service(deps)` and a client system is
`start<Name>Controller(deps)`, each called once from its entry point
(`src/server/main.server.ts`, `src/client/main.client.ts`). Dependencies are
plain functions or handles passed in `deps`; a service never imports another
system's module state, so its spec can pass stubs. A service returns a handle
— the only surface other systems may call. A controller returns nothing, and takes only the half of the client bus it
needs: the example takes the emitter half (it announces `ExamplePingSent`), while a
controller that reacts to announcements takes the listeners half instead.

State lives inside the `start` call, never at module scope. The example keeps
its per-player counts in a `Map` keyed by user id inside `startExampleService`;
the remote handler is the only place that touches `Player`.

## Game events

Systems announce facts on a typed event bus (`src/shared/events/eventBus.ts`):
the producer emits after its state has changed, and listeners subscribe in
their own start function with their own logger. There is no listener order,
and listeners must not yield. A throwing listener is caught and warned as
`hook failed: <name>` under its own logger, so one bad listener never breaks
the action or the next listener. `emit` works on a snapshot, so a listener
may subscribe or unsubscribe while an emit runs.

## Readiness

Readiness (`src/server/readiness/playerReadiness.ts`) is a set of unordered
flags per player, not a ladder. The owning system calls `reach(player, stage)`
on the line after the state the stage implies exists; everyone else waits with
`observeReady`, which runs at once if the stage is already reached. The
example stages are `joined` and `playable`. A player who leaves is first
cancelled (`cancelPending`: waiters never fire, `has` still answers) and only
then forgotten, so other leave handlers read what the player had.

## Remotes and rate limiting

Remotes are defined once in `src/shared` with remo (`src/shared/example/remotes.ts`).
On the server, validate every argument with `t` validators plus the guards in
`src/shared/remotes/guards.ts` (finite numbers, non-negative integers,
non-zero user ids — negative Studio test ids included), then rate-limit per
player before doing work. Malformed payloads error before middleware runs.
Refusals are logged at `debug`, never `warn`: a client can trigger them at
will. Server rate limiters are in `src/server/rateLimit.ts`; the client
spaces its own calls a little wider than the server's limit (about 1.25×).

## Cleanup

A service clears all of its per-player state in one `Players.PlayerRemoving`
handler of its own. A `beforeLeave` hook, where one is needed, runs in a
fixed order before that teardown, so the data owner can flush or settle
first. A `Janitor` is only for a session that owns several
things to release (connections, instances, threads) together; the example
needs none, so it uses none.

## Anchors and activities: pattern only

No ids, files, or consumers exist in the template yet. When a consumer
exists: an owner registers by id from a central id list, and consumers ask
by id — never by name or path search. Write the code with its first real
consumer, not before.

## Logging

Log with `createLogger("Scope")` from `src/shared/log.ts`. Messages are
fixed; variable data goes in sorted `key=value` fields. `warn` sends only
`[Scope] message` to the Error Report (so repeats group) and prints the full
line after it; `print`-based levels reach only the developer console. Never
warn on anything a client can trigger at will. `debug` prints in Studio or
while the `ReplicatedStorage` `DebugLogging` attribute is `true`.
