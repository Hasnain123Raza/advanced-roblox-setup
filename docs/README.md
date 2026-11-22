# Game documentation

**Status:** starter seeds only — no game yet. The pages below document the
patterns a game built from this template copies; game-specific pages land
with their features.

This folder documents the game built in this repository: what it is, how
it works, and where it stands. The root [AGENTS.md](../AGENTS.md) is the
operating manual for _working in this repo_; this folder documents _the
game itself_.

## Skeleton

| Folder        | What lives there                                              |
| ------------- | ------------------------------------------------------------- |
| `src/client/` | Client scripts (`StarterPlayerScripts.TS`)                    |
| `src/server/` | Server scripts (`ServerScriptService.TS`)                     |
| `src/shared/` | Code shared by both sides (`ReplicatedStorage.TS`)            |
| `lune/`       | Luau tooling; `lune/lib/` holds its shared logic              |
| `tasks/`      | Luau that runs inside Roblox                                  |
| `place/`      | Studio-authored content, pulled in with `npm run place:fetch` |
| `docs/`       | This folder                                                   |

## What belongs here

- **The big picture** — what the game is, the core loop, its rules and pillars.
- **Design decisions** — how systems, mechanics, and content work, and why.
- **Progress and activity** — the current state of the game and what changed recently. Git history is the full log; this folder is the curated view.

## What does not belong here

- How to build, test, or run the project — that is [AGENTS.md](../AGENTS.md).
- Generated or reference material — `generated-docs/` (API docs) and `roblox-creator-docs/` (engine reference) are gitignored and not part of the project.
- Secrets and credentials — ever. The environment holds them; `.env.example` lists what exists.

## Rules

- **One rule, one owner.** A rule lives in exactly one section of one page; other pages link to it instead of restating it.
- **Keep it true.** Docs that drift from the game are worse than no docs: edit in place when the game changes, and delete what is no longer true.
- **Write less, sync often.** A few current pages beat a pile of stale ones.
- **Point, don't copy.** Link to the code, configs, and the engine reference instead of duplicating their contents.

## Index

- [Architecture](architecture.md) — service/controller shape, the event bus, readiness, remotes, cleanup, and logging.
- [Localization](localization.md) — string keys, typed parameters, `LocText`, English fallback, and the upload rules.
- [Patterns](patterns.md) — when-you-need-it pattern notes: profiles, migrations, analytics, entitlements, feedback, moderation, UGC review, real-store and physics checks.
- [React UI](react-ui.md) — layers, the safe-area probe, and the UI rules.
- [UI design](ui-design.md) — tokens, the type ramp and floors, button roles, spacing, and motion.
