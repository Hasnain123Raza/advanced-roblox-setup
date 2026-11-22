# AGENTS.md

Operating manual for AI coding agents (pi, Claude Code, ...) working in this repository. Read this before touching anything. It states what the project is, which commands matter, and the constraints that silently break the build, the push, or shared Roblox state when ignored. The README is the human-facing landing page; this file is the superset.

## What this project is

**Advanced Roblox Setup** is a Roblox game template built on one premise: the game is a software project.

- **The language is TypeScript.** `src/` compiles to Luau with roblox-ts into `out/`, and Rojo syncs it into Studio and builds the `.rbxl` places. Server code (`src/server`) runs on the Roblox server, client code (`src/client`) on the client, shared code (`src/shared`) on both.
- **Git is the source of truth.** Studio consumes git; it does not author it. Studio-built content is pulled into `place/` (`npm run place:fetch`) and shipped back by Rojo. Edits made directly in Studio never reach git and can be overwritten.
- **Quality gates are non-negotiable.** Formatting, lint (TypeScript and Luau), types, docs, dependencies, and secrets are checked by git hooks locally and by CI. `npm run check` runs all of them.
- **Tests run in the engine.** Jest Lua specs execute inside a real Roblox server through Open Cloud Luau execution (`npm test`).
- **Libraries come chosen.** Janitor, Observers, remo with `t`, ProfileStore, and React with UI Labs are installed, configured, and documented, with no code using them yet (see "Libraries").
- **UI is React, checked on real screens.** UI is written in code with React, each component has a UI Labs story, and agents check stories and the live UI at real device resolutions through the Studio MCP (see "React UI" and "Visual UI checks").
- **Roblox engine knowledge comes from a local reference.** The creator docs are cloned into `roblox-creator-docs/` as part of the setup; search it before relying on Roblox API behavior — never guess (see "Roblox documentation reference").
- **The game is documented in `docs/`.** The big picture, design, and progress of the game being built in this repo live in `docs/` — read it to orient before answering questions about the game (see "Game documentation").
- **It is a template.** It is expected to be cloned and started from. It ships with `Workspace`, `Lighting`, and `TextChatService` captured as whole services (no other service content) and without assets; do not "complete" the game.

### Invariants — do not break

1. `npm run check` passes before you commit.
2. No `any` anywhere: type coverage must stay at 100%.
3. Every exported `src/shared` symbol carries a complete JSDoc comment (description, `@param`, `@returns`) — TypeDoc fails the build on missing or incomplete docs.
4. Never hand-edit or commit generated output: `out/`, `include/`, `build/`, `generated-docs/`, `src/shared/assets/`.
5. Studio content changes only through `place/` and `npm run place:fetch`.
6. Commit messages follow Conventional Commits (`feat:`, `fix:`, `chore:`, ...).
7. `.env` values never enter the conversation, output, docs, or the repository; reference `.env.example` instead.

## Commands

| Command                     | What it does                                                                                          |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| `mise install`              | Node and every CLI tool, pinned with checksums (`mise.toml` / `mise.lock`)                            |
| `npm install`               | npm packages and the git hooks (Lefthook)                                                             |
| `npm run setup`             | Lune editor type definitions (`~/.lune`)                                                              |
| `npm run watch`             | Recompile TypeScript on save                                                                          |
| `npm run serve`             | Rojo sync into Studio                                                                                 |
| `npm run check`             | **Every local gate** — the CI check job, minus the in-engine tests                                    |
| `npm run build`             | Compile and build `build/game.rbxl` (the game)                                                        |
| `npm run build:test-place`  | Compile and build `build/test.rbxl` (the test place)                                                  |
| `npm test`                  | **Shared state!** Build the test place, upload it as a new saved version, run Jest in a Roblox server |
| `npm run test:tools`        | Unit tests for the tooling: `tools/` with Node's test runner; `lune/lib/` and `tasks/` in Lune        |
| `npm run format` / `lint`   | Prettier + StyLua / type-aware ESLint (add `:fix` to repair)                                          |
| `npm run lint:luau`         | selene + luau-lsp over `lune/` and `tasks/`                                                           |
| `npm run lint:md` / `spell` | markdownlint / CSpell                                                                                 |
| `npm run typecheck`         | `tsc --noEmit` for `src/`, then for `tools/` (`tools/tsconfig.json`)                                  |
| `npm run knip`              | Unused files, exports, and dependencies                                                               |
| `npm run docs`              | TypeDoc API docs into `generated-docs/` (generated)                                                   |
| `npm run place:fetch`       | Pull Studio-authored content into `place/` (see "Studio content pipeline")                            |
| `npm run roblox:docs`       | Fetch or refresh the local Roblox creator docs clone into `roblox-creator-docs/`                      |
| `npm run assets:sync`       | Upload `assets/` and regenerate the typed asset module                                                |
| `npm run agent:up <name>`   | A parallel agent's worktree, compiler, sync server, and Studio window (see "Parallel agents")         |

Fresh machine order: `mise install` → `npm install` → `npm run setup` → `cp .env.example .env` → `npm run roblox:docs`.

## Quality gates

`npm run check` runs, in order: format, lint, lint:luau, lint:md, lint:ci (actionlint), spell, typecheck, coverage:types, test:tools, knip, docs, assets:check, build. The strict ones:

- **TypeScript:** `strict` plus `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `allowUnreachableCode: false`. ESLint adds `strictTypeChecked` + `stylisticTypeChecked` + the roblox-ts rules; `consistent-type-imports` and `explicit-module-boundary-types` are errors; `while (true)` game loops are allowed.
- **Node tooling (`tools/`):** TypeScript that Node runs directly (type stripping), so imports name their `.ts` files and only erasable syntax is allowed: no `enum`, `namespace`, or constructor parameter properties. It is held to the same compiler strictness, type-aware ESLint rules, and 100% type coverage as `src/`, through `tools/tsconfig.json`. Parse JSON into `unknown` and narrow it with guards; a type assertion counts against type coverage.
- **Docs:** TypeDoc validates `notExported`, `invalidLink`, `notDocumented` with `treatWarningsAsErrors` — a missing or incomplete JSDoc on a `src/shared` export is a **build error**. Test files and the `*.client.ts` / `*.server.ts` entry points do not need doc comments.
- **Luau:** selene (`std = "roblox"`) and luau-lsp strict mode over `lune/` and `tasks/`, via `lune run analyze` (downloads Roblox type definitions once per luau-lsp version into `.cache/`).
- **Knip:** entries are `*.client.ts`, `*.server.ts`, `jest.config.ts`, spec files, `*.story.tsx` stories, the `tools/` scripts that `package.json` runs, and `tools/**/*.test.ts` — anything unreachable from them is a failure. `@rbxts/types` and `@rbxts/compiler-types` are expected peers, not dead weight; the libraries not yet imported are listed in `ignoreDependencies` too (see "Libraries").
- **Assets:** `asphalt sync cloud --dry-run` fails when a file in `assets/` is not in the cloud lockfile.
- **CSpell** ignores lowercase JSX tag names (`<textlabel>`, `<uilistlayout>`) through `ignoreRegExpList`.

**Git hooks** (Lefthook, installed by `npm install`): pre-commit runs Prettier, ESLint, and StyLua (fixes are restaged), plus gitleaks and CSpell on staged files; commit-msg runs commitlint (Conventional Commits); pre-push runs typecheck + lint. Do not fight them — run `npm run format` and `npm run lint:fix`, and let the hook restage.

## File layout

- `src/client/` → `StarterPlayerScripts.TS` (client scripts)
- `src/server/` → `ServerScriptService.TS` (server scripts)
- `src/shared/` → `ReplicatedStorage.TS` (module scripts, both sides)
- `src/**/__tests__/*.spec.ts` — Jest specs; **present in the test place only**
- `src/**/*.story.tsx` — UI Labs stories, next to their components (see "React UI")
- `src/shared/assets/` — generated by Asphalt; import from here, never edit
- `place/` — Studio-authored content: `replicated-models/` and `server-models/` (one `.rbxm` per child of the place's `Models` folders), and `Workspace.rbxm`, `Lighting.rbxm`, `TextChatService.rbxm` (whole services)
- `assets/` — source assets; `asphalt.lock.toml` — the lockfile
- `lune/` — Luau tooling scripts (place fetch, test runner, analysis); `lune/lib/` — their shared logic; `lune/tests/` — Lune unit tests for `lune/lib/` and `tasks/` (run by `lune/test.luau`)
- `tasks/` — Luau that runs inside Roblox (the Jest bootstrap and per-suite setup, the visual UI check harness, the agent code sync)
- `tools/` — Node tooling in TypeScript (`agent.ts`, the parallel agent workspaces), with `*.test.ts` unit tests next to the code
- `docs/` — documentation of the game itself (see "Game documentation")
- `default.project.json` — the game; `test.project.json` — the test place (game + specs + harness)
- `out/`, `include/`, `build/`, `generated-docs/`, `.cache/` — **generated; never edit or commit**
- `roblox-creator-docs/` — local clone of the Roblox creator docs (part of the setup, `npm run roblox:docs`); gitignored, not part of the project (see below)

## Game documentation

`docs/` is where the game being built in this repo is documented: the big picture, design decisions, and current progress. It has **no required structure** — the game decides what files it needs, and [docs/README.md](docs/README.md) explains the folder.

- It is hand-written, committed project content — distinct from `generated-docs/` (generated API docs) and `roblox-creator-docs/` (the engine reference clone), both gitignored.
- Read it to orient when a question is about the game, not the toolchain.
- Keep it true: edit in place when the game changes, delete what is no longer true, and prefer links to code or the engine reference over copies.

## Studio content pipeline

`npm run place:fetch` pulls Studio-authored content out of a saved place into `place/`, where Rojo ships it. By default it captures the **children of the onboarded folders**: `ReplicatedStorage.Models` → `place/replicated-models/` and `ServerStorage.Models` → `place/server-models/`, one `.rbxm` per child (stale `.rbxm` files in those directories are deleted on each fetch), and the **entire `Workspace`, `Lighting`, and `TextChatService` services** → `place/<Service>.rbxm`.

Whole-service capture is **opt-in**: the template onboards `Workspace`, `Lighting`, and `TextChatService` by default. Do not onboard other services (e.g. `Teams`, `SoundService`) unless the task calls for it. `StarterGui` is deliberately not captured: all UI is React in `src/client/` (see "React UI"), so do not author UI in Studio.

**Disconnect Rojo before `npm run place:fetch`.** The fetch rewrites every `place/` file, and a connected Rojo (7.7.1) live-syncs them back into the open Studio session (measured November 2026):

- Existing models lose `Model.PrimaryPart` (weld `Part0`/`Part1` survive), so code that reads a model's `PrimaryPart` finds none.
- A child fetched for the first time gets a second, Rojo-owned copy beside the Studio-built one. On its next sync Rojo deletes the Studio-built one as unknown, along with any edits made to it since the fetch, and a save in between captures both copies (a fetch then writes whichever comes last).

The fetched files are correct, but the session is not: do not save it. Rebuild (`npm run build`), reopen `build/game.rbxl`, and reconnect.

### Onboarding a service

To capture a whole service (e.g. `ReplicatedFirst`), update both of these **in sync** — they form one pipeline, and a mismatch either ships stale content into Studio or silently drops Studio edits:

1. Add the service name to `SERVICES` in `lune/fetch-place.luau` (currently `{ "Workspace", "Lighting", "TextChatService" }`).
2. Add a matching node to the top level of `tree` in `default.project.json`:

   ```json
   "ReplicatedFirst": { "$path": "place/ReplicatedFirst.rbxm" }
   ```

3. Make sure the saved place's service contains the desired content, run `npm run place:fetch`, and commit the new `place/ReplicatedFirst.rbxm`.
4. Verify: `npm run build` must succeed, and a Rojo sync in Studio must show the content.

Rules:

- Keep the two files in sync; no quality gate checks this.
- Never onboard a service Rojo already owns (`ServerScriptService`, `StarterPlayerScripts`, `ReplicatedStorage.TS`, ...) — those nodes hold the compiled TypeScript.
- The entire `Workspace` service is Rojo-owned: all Studio-authored Workspace content is captured into `place/Workspace.rbxm`.
- `test.project.json` does not mount `place/`; onboarding a service affects the game place only.

## Assets

Put files in `assets/`, set `ASPHALT_API_KEY` (needs `asset:read` and `asset:write`), and run `npm run assets:sync`. Asphalt uploads the files to the creator in `asphalt.toml`, updates `asphalt.lock.toml`, and generates the typed asset module in `src/shared/assets/`. Commit the new files, the lockfile, and the generated module together — CI's `assets:check` fails on drift.

## Libraries

These are installed and configured, but nothing in the template uses them yet. Use them instead of writing your own:

| Package                                | Use it for                                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `@rbxts/janitor`                       | Owning cleanup: connections, instances, threads, and callbacks, released together                 |
| `@rbxts/observers`                     | Running code for every tagged instance, player, character, attribute, or property, now and later  |
| `@rbxts/remo` + `@rbxts/t`             | Typed client–server remotes, with one `t` validator per argument                                  |
| `@rbxts/profile-store`                 | Player data: one session-locked profile per player, saved to a data store                         |
| `@rbxts/react` + `@rbxts/react-roblox` | All UI (see "React UI")                                                                           |
| `@rbxts/ui-labs`                       | Stories for UI components, which the visual checks render (see "React UI" and "Visual UI checks") |

- **Unused until used.** Knip fails on dependencies nothing imports, so these are listed in `ignoreDependencies` in `knip.json`. When a library gets its first import, remove it from that list so Knip guards it again.
- **Janitor owns cleanup.** Whatever starts something (a controller, a session, an input mode) creates a `Janitor`, `Add`s every connection, instance, and cleanup callback it creates, and calls `Destroy()` when it ends. Expose that one teardown rather than disconnecting piece by piece.
- **Observers instead of hand-written listeners.** `observeTag`, `observePlayer`, `observeCharacter`, `observeLocalCharacter`, `observeAttribute`, and `observeProperty` call back for what exists now and for what appears later, and run the cleanup the callback returns when it goes away (tag removed, player left, character respawned). Prefer them to pairing `CollectionService:GetTagged` with `GetInstanceAddedSignal`, or `CharacterAdded` with `CharacterRemoving`. They nest — return an `observeTag` from an `observeLocalCharacter` callback — and each returns a stop function to hand to a Janitor. Under `StreamingEnabled`, observing a tag is also how a client waits for a model that streams in after the remote that mentions it.
- **remo for every remote.** Define remotes once in `src/shared` with `createRemotes` and `namespace`, and mark each one's direction: `remote<Server, [...]>` is fired by the client and handled by the server, `remote<Client, [...]>` the reverse.
- **Validate, then rate-limit, on the server.** Every `Server` remote takes one `t` validator per argument: clients can send anything. `t.number` rejects `NaN` but accepts `±math.huge`, so bound numbers and string lengths explicitly. Then limit each player before doing work: `throttleMiddleware` on the remote is a per-sender throttle that drops extra calls; a per-player limiter in the handler fits when one quota spans several remotes or the client must hear about the rejection. Check every client-sent ID or position against server state.
- **Malformed payloads error before middleware.** remo `assert`s the validators before middleware runs, so a bad payload surfaces as a server error (`Invalid parameter #N for event remote '...'`). Group those with an Error Report custom rule instead of trying to silence them in code.
- **Specs can watch remotes.** Each remote has a `test` interface (`remote.test.onFire`) that observes outgoing fires without a client on the other side.
- **ProfileStore session-locks each player's profile.** `StartSessionAsync` loads it on one server at a time, so a server hop never reads stale data or overwrites the new server's. Once it starts, `AddUserId` (for erasure requests) and `Reconcile` (template defaults); `EndSession` when the player leaves, and if `OnSessionEnd` fires while they are still in the server, another server took the session — kick them. `StartSessionAsync` returns `nil` when the session cannot start or is cancelled; the typings leave that out.
- **Always pass a `Cancel` callback.** ProfileStore retries a load for as long as `Cancel` allows (its own 120 s limit applies only without one). Cancel when the player leaves, and give up after a deadline longer than the 40 s ProfileStore needs to take a session from a crashed server.
- **Studio gets its own store.** Choose the store name with `RunService.IsStudio()` (`PlayerData` / `PlayerDataStudio`) so playtests never touch players' data. Without Studio API access, ProfileStore keeps profiles in memory.

## React UI

All UI is React, written in code: `@rbxts/react` and `@rbxts/react-roblox` (`17.3.13-ts.1`), with `@rbxts/ui-labs` (`2.4.2`) for stories. Nothing is authored in `StarterGui`. Record the game's actual UI hierarchy and data flow in `docs/`.

- **Layers.** Tokens (colors, a type scale, sprites) → primitives (text, image, panel, button, stack) that take tokens only → composites (a status banner, a touch pad) that take props and densities as plain data → feature pieces, next to their controllers, that turn one feature's data into composite props → layout shells, one per input mode, that place pieces into screen zones. Only shells read the screen size; they pass limits such as `maxWidth` down. Extend the tokens rather than passing raw sizes and colors.
- **One root, stores in.** One `createRoot`, mounted from the client entry point. Controllers stay imperative and write small stores (a value with `get` / `set` / `subscribe`); context hands the stores to the tree, and each zone subscribes only to the stores it shows. Stories supply their own stores, so every piece renders in Edit mode without a player.
- **Per-frame values** (a speedometer, a timer) go through bindings (`createBinding`, `useBinding`), not state, so they update instances without re-rendering.
- **Buttons drive actions.** An on-screen button binds to an Input Action System action with its own `InputBinding` (`UIButton`), so a key, a gamepad button, and a touch button share one action, and buttons sharing an action never unbind each other.
- **Hooks are linted.** `react-hooks/rules-of-hooks` and `react-hooks/exhaustive-deps` are errors; never call a hook conditionally, including inside JSX props.
- **Cap text, not parents.** A `UISizeConstraint` does not cap a parent that uses `AutomaticSize`; cap the stretchy text and let the parent follow. A truncated auto-sized label hugs its truncated text, so it can end up narrower than the cap.
- **Subscribe to sizes.** Anything that reads a container's `AbsoluteSize` must subscribe to it (`Change={{ AbsoluteSize: ... }}` into state) and clamp derived limits to their minimum — a component that reads a 0×0 container once stays broken after it is sized.
- **Scrolling content sizes itself in code.** Inside a `ScrollingFrame`, `AutomaticSize` children (and a `TextBox` anywhere) are capped at the frame's height, so they never scroll. Measure the content (`TextService:GetTextBoundsAsync`) and set an explicit `CanvasSize`.
- **Billboards stay `AlwaysOnTop = false`** (with `LightInfluence = 0`) unless they must draw through geometry: `AlwaysOnTop` billboards are missing from screen captures, so no visual check can see them.
- **Keys name instances.** React names each instance after its `key` and numbers children without one, so give children keys: check reports and the Explorer then read `Banner.Status`, not `Frame.1.2`.
- **Stories live next to their component** as `*.story.tsx` in UI Labs format (`CreateReactStory`). roblox-ts isolates `StarterPlayerScripts` (`noIsolatedImport`), so a dev-only folder elsewhere cannot import client components; colocated stories ship as inert modules. Every component gets a story — it is what the visual checks render.
- **Editor noise.** Some editors report false errors in `.tsx` files (`Cannot find name 'Enum'`, `react/jsx-runtime`, `export =`); `npm run typecheck` and `rbxtsc` are the authority.

### React runtime packages

Two things keep React working inside Roblox; no gate checks either.

1. **One copy of each `@rbxts-js` package.** In Roblox, React's packages find each other by sibling lookup inside the flat `node_modules/@rbxts-js` folder, so npm's nested copies are invisible at runtime. Jest's `pretty-format` depends on older React internals, so the `overrides` in `package.json` pin `@rbxts-js/shared`, `react-is`, `react-globals`, and `safe-flags` to React's version; without them React silently loads the old copies. After any React or Jest update, `npm ls @rbxts-js/shared` must show one version and `find node_modules/@rbxts-js -mindepth 2 -name node_modules` must print nothing.
2. **An allowlist mount.** `default.project.json` mounts only the transitive closure of `react` + `react-roblox` (19 packages) under `ReplicatedStorage.rbxts_include.node_modules["@rbxts-js"]`, each keyed by its own `default.project.json` `name` (`node_modules/@rbxts-js/luau-polyfill` → `LuauPolyfill`). Mounting the whole folder would ship all of Jest to every client; `test.project.json` mounts it whole for Jest. When React changes, re-derive the closure by following the `@rbxts-js/*` `dependencies` of each `package.json`, and verify with `rojo sourcemap default.project.json`.

## Visual UI checks

Agents look at UI at real device resolutions through the Roblox Studio MCP, with the harness in [tasks/ui-check.luau](tasks/ui-check.luau). It runs locally only: Studio must be open with the MCP server (see "Roblox Studio MCP") and Rojo syncing the current build (`npm run watch` + `npm run serve`, then Connect in the Rojo plugin). CI cannot run it. The Studio skill `rbx-device-simulator-lua` (`get_roblox_skill`) documents the simulator API the harness drives.

**Do not scale fake screens into the default viewport** (~712 px wide): text under ~5 px vanishes and measured sizes come out scaled. The harness resizes the real viewport with the Device Simulator (`StudioDeviceSimulatorService`).

**Load it** by sending the whole file as the `code` of one `execute_luau` call. It stores itself in `_G.UiCheck`, which persists between calls in that data model; send it again after editing the file, and in the Client data model after each Play start. Then call it by name, for example `return _G.UiCheck.devices()`.

**Device matrix** — the screens every UI change must survive. Any other preset display name also works, and `resolution = { width, height }` overrides the size for one session without creating a custom device.

| Key              | Preset               | Edit viewport | Play safe area |
| ---------------- | -------------------- | ------------- | -------------- |
| `low-end-phone`  | Samsung Galaxy A06   | 706×339       | 706×281        |
| `notch-phone`    | iPhone 17 Pro        | 750×382       | 750×324        |
| `tablet`         | iPad 10th Generation | 1180×820      | 1180×762       |
| `desktop`        | Average Windows      | 1366×768      | 1366×710       |
| `narrow-desktop` | VGA                  | 640×480       | 640×422        |

The difference is the Play-mode top bar, 58 px on every device (measured November 2026). When Roblox changes the top bar, re-measure each device with `measure()` and update `playTopInset` in the harness.

### Component check (Edit mode, about 1 s per device)

For each matrix device, render the story, capture, and read the report; finish with `cleanup()`:

```lua
return _G.UiCheck.story({ device = "low-end-phone", story = "ui/button.story" })
-- screen_capture, next device ...
return _G.UiCheck.cleanup()
```

- `story` is the module path under `StarterPlayerScripts.TS` (compiled `src/client`) without an extension: `src/client/ui/button.story.tsx` is `ui/button.story`. `controls = { ... }` overrides the story's control defaults, `verbose = true` lists the bounds of every object, and `settle` waits longer than the default 0.5 s.
- The story renders into a `SafeArea` frame in a temporary `UiCheckHarness` `ScreenGui` in `StarterGui` (`CoreUISafeInsets`); Edit-mode captures draw `StarterGui`, never `CoreGui`.
- **Edit mode has no top bar** (`GuiService:GetGuiInset()` is `0, 0`), so its safe area is too tall and size decisions come out wrong: iPhone 17 Pro is 750×382 in Edit but 750×324 in Play. The harness reserves each matrix device's Play top bar inside `SafeArea`, so the story sees the Play safe area.
- Each call clones the compiled code before `require`: `require` caches modules per instance and Rojo updates instances in place, so requiring the synced originals returns stale code.
- The report lists `OUTSIDE` (an object leaves the safe area), `TEXT-CLIPPED` (`TextFits` is false, which includes deliberate truncation), and `SMALL-TARGET` (a button under 44 px on a phone or tablet). Judge with both the numbers and the screenshot.
- Always end with `cleanup()`: it unmounts, removes the harness GUI and code clones, and resets the simulator. A `UiCheckHarness` left in `StarterGui` is cloned into `PlayerGui` on Play.
- **Billboard mode** (Edit only) checks world-space UI: `billboard = { studs, height }` mounts the story in a `BillboardGui` of that size (or `pixels = { width, height }` for one that keeps its screen size) and offset on a `UiCheckBillboardBlock` in `Workspace`, and points the camera at it. `blockSize`, `cameraOffset`, and `lookOffset` (relative to the block) default to a Roblox default part seen from about the default camera's distance; set them to the game's object and camera so the capture shows the billboard at the size players see. `cleanup()` deletes the block and restores the camera; `Workspace` is captured by `place:fetch`, so never leave the block behind.

### Screen check (Play mode, about 10 s per device)

1. In Edit, `return _G.UiCheck.device("notch-phone")` — simulator setters fail during Play, so set the device first.
2. Start Play (`start_stop_play`) and give the UI a few seconds.
3. In the Client data model, send the harness file, then `return _G.UiCheck.measure()`: viewport, top inset, safe area, and issues for each enabled `PlayerGui` screen. Pass `gui = "Name"` for one screen; Roblox's `TouchGui` and `Freecam` are skipped unless named. `story({ story = ... })` also works here and mounts a story into the live `PlayerGui`.
4. `screen_capture`, stop Play, then `return _G.UiCheck.cleanup()` in Edit.

Captures include `TouchGui` (thumbstick, jump button) but not the top bar, chat, or leaderboard; check those zones from the numbers. In Play, `user_mouse_input` does not reach GUI buttons while a phone or tablet preset is active (no `InputBegan` fires); test button presses under a desktop preset, or fire the bound action with `InputAction:Fire`.

## Parallel agents

Several agents can build features at once, each in its own git worktree with its own compiler, sync server, and Roblox Studio window. [tools/agent.ts](tools/agent.ts) sets them up and tears them down. It runs only in WSL with Roblox Studio installed on the Windows side: Studio must be logged in, with the Studio MCP enabled (see "Roblox Studio MCP"). CI never uses it.

| Command                                                    | What it does                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run agent:up -- <name> [--from <ref>]`                | Worktree `../<repo>-worktrees/<name>` (beside the repository, named after its folder) on branch `agent/<name>` (from the main checkout's `HEAD` unless `--from`), `npm ci`, compile, `rbxtsc --watch`, sync server, and Studio on `build/game-<name>.rbxl`. Writes `build/agent.json`. Run it again to recover from any crash |
| `npm run agent:pull -- <name>`                             | Pulls the compiled code into the agent's Studio from a shell (the same as the `execute_luau` call below)                                                                                                                                                                                                                      |
| `npm run agent:reload -- <name>`                           | Restarts whatever is down (compiler, sync server), rebuilds the place, and reopens its Studio. The window gets a new `studio_id`, the sync server possibly a new port                                                                                                                                                         |
| `npm run agent:status`                                     | Every agent: branch, sync port, `studio_id`, and whether its compiler, sync server, and Studio are up, and whether its last start finished                                                                                                                                                                                    |
| `npm run agent:down -- <name> [--force] [--delete-branch]` | Closes Studio without saving, stops the processes, and removes the worktree. Refuses uncommitted changes unless `--force`; keeps the branch unless `--delete-branch`                                                                                                                                                          |

`up` takes about 25 s with a warm npm cache, plus Studio's start; `reload` about 10 s. Each Studio uses about 1.8 GB of memory idle and 2.8 GB after a Play session.

### Working in an agent worktree

1. Read `build/agent.json` for `name`, `syncPort`, and `studioId`. Pass that `studio_id` to every Studio MCP call: the other windows belong to other agents or to the user.
2. Edit `src/`. `rbxtsc --watch` is already running (log: `build/agent-watch.log`); do not start `npm run watch` or `npm run serve`.
3. After it compiles, pull the code into Studio with `execute_luau` in the Edit data model, with Play stopped: `return _G.AgentSync.pull(<syncPort>, "<name>")`. It writes changed scripts, creates new ones, and deletes scripts whose files are gone, under the folders `out/` maps to. If `_G.AgentSync` is missing, run `npm run agent:pull -- <name>`, which loads it. A result starting with `WARNING:` means the code may be stale (the compiler is not running): run `npm run agent:reload -- <name>`.
4. Start Play and check the change; the visual UI checks work as usual in this window.
5. Changes outside `out/` (`place/`, `default.project.json`, packages, assets) need `npm run agent:reload -- <name>`. Read `build/agent.json` again afterwards: `studioId` changes, and `syncPort` can.
6. Finish by committing on `agent/<name>`, pushing that branch, and opening a pull request. Never push to `main`: a push to `main` publishes the live game.

Shared state still needs care: only one agent at a time changes `place/` (its `.rbxm` files are binary and cannot be merged), agents do not run `npm test` (it shares one cloud test place), and nobody calls `save_place`.

### How it works

- The sync server (`node tools/agent.ts serve`) listens on `127.0.0.1` on a port the operating system picks. On each request it runs `rojo sourcemap` and answers with every compiled script under `out/`, its instance path, and the agent's name. [tasks/agent-sync.luau](tasks/agent-sync.luau) fetches that over HTTP (`HttpEnabled` is on in the built place) and writes `Source`; it refuses a server that answers with another agent's name.
- [tools/agent-core.ts](tools/agent-core.ts) holds everything that needs neither Windows nor Studio (names and paths, the state file, process matching, the launch lock, the sync server), tested in `agent-core.test.ts`; `agent.ts` adds the Windows and Studio side, which only a real run checks. In `tasks/agent-sync.luau`, `apply` holds the sync logic and is tested in Lune (`lune/tests/agent-sync.spec.luau`); only the HTTP fetch and the editor fallback are left to a real Studio. After changing either file, also run `up`, a pull, and `down` against Studio.
- Studio windows start one at a time, under the lock `../<repo>-worktrees/.studio-launch.lock`: two Studios starting in the same second race over the stored Roblox login, and one is left on the login page (measured December 2026). `up` waits for the lock.
- `agent.ts` talks to Studio through its own Studio MCP bridge (`%LOCALAPPDATA%\Roblox\mcp.bat`), finds the window by its place file name, and starts Studio with `--task EditFile --localPlaceFile`.

### When something crashes

The tool finds an agent's processes by their command lines, not by recorded process ids: the compiler and sync server by the worktree path, the Studio window by its place file path. So leftovers of a killed run are always found, and a process id that Windows reused after a reboot never matches the user's own Studio.

| What crashed                                     | What to do                                                                                                                                                               |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The agent's Studio, compiler, or sync server     | `npm run agent:reload -- <name>`. `agent:status` shows which is down; a pull warns when the compiler is down                                                             |
| `up` or `reload`, while running (killed, reboot) | Run it again. Interrupted with Ctrl-C, it stops what it started itself; killed outright, the rerun stops the leftovers first. `agent:status` shows `NOT READY` meanwhile |
| WSL (`wsl --shutdown`) or Windows restarted      | `npm run agent:reload -- <name>`, or `up` again                                                                                                                          |
| `down`                                           | Run it again; it skips what is already done                                                                                                                              |
| The terminal or the agent's session              | Nothing: the processes keep running. A new session reads `build/agent.json`                                                                                              |

Uncommitted work is on disk in the worktree and survives any crash. Changes made only in Studio do not: Studio is never the source of truth.

### Not yet

- Jest does not run in agent Studios: specs run only through `npm test`, on the cloud test place.

## Tests

- Specs live in `src/**/__tests__/*.spec.ts` and import `describe` / `expect` / `it` from `@rbxts/jest-globals`.
- They run inside a real Roblox server, not a simulator: `npm test` builds `test.project.json` → `build/test.rbxl`, uploads it as a new **saved** version of the shared test place, then runs `tasks/jest-runner.luau` through Open Cloud Luau execution.
- Requires `ROBLOX_API_KEY` (permissions `universe.places:write` and `universe.place.luau-execution-session:write`), `ROBLOX_TEST_UNIVERSE_ID`, and `ROBLOX_TEST_PLACE_ID`. Use a separate, private experience for tests.
- **`npm test` mutates shared state and consumes Roblox rate limits — do not run it casually.** Run it only when a test change actually needs in-engine verification.
- There is no test-coverage report for code running in Roblox.
- `tasks/jest-setup.luau` runs before every spec file (`setupFiles` in each `jest.config.ts`, mounted as `ReplicatedStorage.JestSetup` in the test place only). Jest loads a fresh roblox-ts runtime per spec file while `_G` is shared, so without it every spec file after the first fails with `Invalid module access! Do you have multiple TS runtimes trying to import this?` ([roblox-ts#3011](https://github.com/roblox-ts/roblox-ts/issues/3011)). Keep it until that issue is fixed.
- The test place sets `Workspace.SignalBehavior` to `Deferred`, like `place/Workspace.rbxm`; `Default` still means `Immediate`, so without it specs would run with different event timing than the game.

### Tooling tests

`npm run test:tools` runs on every `npm run check` and in CI, with no Roblox credentials:

- `tools/**/*.test.ts` — Node's built-in test runner (`node:test`, `node:assert/strict`), next to the code. Tests may run `rojo` on a temporary project.
- `lune/tests/*.spec.luau` — Lune, run by `lune/test.luau`. A spec returns a list of cases, each a function that errors to fail; register a new spec in `lune/test.luau`.
  - **Lune scripts:** a script runs its work as soon as it loads, so keep its logic in `lune/lib/` as functions that take their inputs (a place, text, a folder) and test those; the script stays a thin wrapper over arguments, downloads, and `process.exit`. Tests that write files use a scratch folder under `.cache/` and remove it.
  - **`tasks/` code:** [lune/lib/robloxTask.luau](lune/lib/robloxTask.luau) loads the file with an in-memory place as `game`. Lune's roblox library models instances, not the engine (no layout, physics, HTTP, or running scripts), so only logic over the instance tree is testable this way.

## CI/CD

`ci.yaml` (pull requests, pushes to `main`, manual):

1. **check** — every gate in `npm run check`; uploads `build/game.rbxl` as an artifact.
2. **secrets** — gitleaks over the full history.
3. **dependency-review** — pull requests only; fails on newly vulnerable dependencies (high and above).
4. **test** — `npm test` in Roblox. Skipped unless `vars.ROBLOX_TEST_PLACE_ID` is set, and always skipped on fork PRs (they have no secret access). Serialized by a concurrency group because the test place is shared.
5. **deploy** — pushes to `main` only, after check + secrets + (test or skipped) pass; publishes the exact `game.rbxl` from step 1 with rbxcloud, behind the `production` environment.

Repository settings (local analogs in `.env.example`):

| Kind                         | Name                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| Variables (repository-level) | `ROBLOX_TEST_UNIVERSE_ID`, `ROBLOX_TEST_PLACE_ID`, `ROBLOX_UNIVERSE_ID`, `ROBLOX_PLACE_ID` |
| Secrets                      | `ROBLOX_TEST_API_KEY`                                                                      |
| Secrets (env: `production`)  | `ROBLOX_DEPLOY_API_KEY` (place publishing permission)                                      |

All four IDs must be **repository-level** variables: GitHub does not expose environment-level variables in job-level `if:` conditions, and the deploy gate reads `vars.ROBLOX_PLACE_ID` there. Put `ROBLOX_DEPLOY_API_KEY` on a `production` environment to add required reviewers before publishing.

`docs.yaml` publishes the TypeDoc API docs to GitHub Pages when the `DEPLOY_DOCS` variable is `true` (and Pages source is set to GitHub Actions).

## Toolchain and updates

| Tool                                                                                                    | Role                                                     |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| [mise](https://mise.jdx.dev)                                                                            | Pins Node and the CLI tools, with checksums              |
| [roblox-ts](https://roblox-ts.com)                                                                      | Compiles TypeScript to Luau                              |
| [Rojo](https://rojo.space)                                                                              | Builds places and syncs files into Studio                |
| [Lune](https://lune-org.github.io/docs)                                                                 | Runs the Luau tooling scripts in `lune/`                 |
| [Node test runner](https://nodejs.org/api/test.html) (`node:test`)                                      | Unit tests for `tools/`                                  |
| [Asphalt](https://github.com/jackTabsCode/asphalt)                                                      | Uploads assets and generates typed asset IDs             |
| [rbxcloud](https://github.com/Sleitnick/rbxcloud)                                                       | Publishes the place from CI                              |
| [Jest Lua](https://jsdotlua.github.io/jest-lua/) via `@rbxts/jest`                                      | Test runner, executed inside a Roblox server             |
| [React](https://github.com/littensy/rbxts-react) via `@rbxts/react` + `@rbxts/react-roblox`             | UI components                                            |
| [UI Labs](https://ui-labs-roblox.github.io/ui-labs-docs/) via `@rbxts/ui-labs`                          | Story format for UI components                           |
| [Janitor](https://github.com/OverHash/Roblox-TS-Libraries/tree/master/janitor) via `@rbxts/janitor`     | Cleanup ownership                                        |
| [Observers](https://github.com/Sleitnick/RbxObservers) via `@rbxts/observers`                           | Observing tags, players, characters, and properties      |
| [remo](https://github.com/littensy/remo) via `@rbxts/remo` + [t](https://github.com/osyrisrblx/t)       | Typed remotes with runtime argument validation           |
| [ProfileStore](https://github.com/MadStudioRoblox/ProfileStore) via `@rbxts/profile-store`              | Session-locked player data                               |
| [ESLint](https://eslint.org) + [typescript-eslint](https://typescript-eslint.io)                        | Type-aware linting, plus roblox-ts and JSDoc rules       |
| [Prettier](https://prettier.io) / [StyLua](https://github.com/JohnnyMorganz/StyLua)                     | Formatting for TypeScript/JSON/Markdown/YAML and Luau    |
| [selene](https://kampfkarren.github.io/selene/) / [luau-lsp](https://github.com/JohnnyMorganz/luau-lsp) | Luau linting and strict type checking                    |
| [Knip](https://knip.dev)                                                                                | Unused files, exports, and dependencies                  |
| [type-coverage](https://github.com/plantain-00/type-coverage)                                           | Fails if any `any` creeps in                             |
| [TypeDoc](https://typedoc.org)                                                                          | API docs for `src/shared`; fails on undocumented exports |
| [CSpell](https://cspell.org) / [markdownlint](https://github.com/DavidAnson/markdownlint-cli2)          | Spelling and Markdown checks                             |
| [actionlint](https://github.com/rhysd/actionlint)                                                       | Checks the GitHub workflows                              |
| [gitleaks](https://github.com/gitleaks/gitleaks)                                                        | Blocks committed secrets                                 |
| [Lefthook](https://lefthook.dev) + [commitlint](https://commitlint.js.org)                              | Git hooks and Conventional Commit messages               |

Updates are by hand: `npm update` for packages, `mise use <tool>@<version>` for the CLI tools, and version tags in `.github/workflows/` (actions use `@vN` tags).

- **The locked trio:** `typescript`, `roblox-ts`, and `@rbxts/compiler-types` move together — roblox-ts bundles an exact TypeScript (currently 5.5.3) and its compiler types only work with that version.
- After a Lune update, run `npm run setup` to refresh the editor type definitions.
- **`@types/node`** (types for `tools/`) is pinned to a version that still supports the locked TypeScript: each release states its minimum (`npm view @types/node@<version> typeScriptVersion`). `24.13.2` is the newest Node 24 release that accepts TypeScript 5.5; move it with the trio.
- **The React set:** `@rbxts/react`, `@rbxts/react-roblox`, and the four `@rbxts-js` `overrides` move together; after any React or Jest update, re-check "React runtime packages".

## Roblox gotchas

- Roblox API keys auto-expire after 60 days of inactivity. A suddenly expired key is the first thing to check when Roblox APIs start failing.
- `.env` holds all local secrets and is gitignored. Never read its values into docs, commits, or output; reference `.env.example` only.
- `place:fetch` downloads use the login cookie Roblox Studio stores on this machine — you must be logged in to Studio (or use `--file`).
- Disconnect Rojo before `npm run place:fetch`, or the open Studio session is corrupted (see "Studio content pipeline").
- `warn` and uncaught errors reach the Creator Dashboard **Error Report** from live servers and clients; `print` only reaches the developer console. Warn about problems a developer must fix, never about anything a client can trigger at will (a rejected remote call), or the report fills with noise. Keep the message text fixed and put changing values after it (`key=value`), so repeats group together in the report.
- `Enum.KeyCode.Tab` is taken by the Roblox player list; do not bind game actions to it.
- `ContextActionService:BindAction` is planned for deprecation; use the Input Action System (`InputContext` / `InputAction` / `InputBinding`) for new input.
- In `roblox-ts@3.0.0`, avoid `return` statements inside `try { ... } catch {}` blocks — the emitted `unpack(_returns)` wrapper can crash at runtime; set a flag inside `try` and `return` after it.

## Roblox documentation reference

`roblox-creator-docs/` is a local clone of [Roblox/creator-docs](https://github.com/Roblox/creator-docs) — the source of create.roblox.com/docs. It holds the complete engine API reference (classes, enums, data types, libraries, globals) alongside the guides and tutorials. It is part of the working setup (`npm run roblox:docs`), gitignored and excluded from every linter, and **not part of the project**: game code must never reference it.

**Rule: never guess Roblox engine behavior.** Before writing or reviewing code that relies on a class, property, method, event, service, or physics behavior, search the local clone. The web is only a fallback when the local search turns up nothing.

- Engine API reference (classes, enums, data types — YAML files): `rg -in "<name>" roblox-creator-docs/content/en-us/reference/engine/`
- Guides and tutorials (markdown): `rg -in "<topic>" roblox-creator-docs/content/en-us/`
- Set up or refresh with `npm run roblox:docs` (clones if absent, refreshes if present).
- Treat it as read-only reference material: never edit, reformat, or commit it.

## Roblox Studio MCP (requires Studio running)

Roblox Studio ships a built-in MCP server (Assistant → Manage MCP Servers → "Enable Studio as MCP server"). When connected, it gives an agent direct tools: script read/edit, Luau execution in the Edit/Client/Server datamodels, game tree exploration, asset search/insert, AI generation (mesh, model, avatar, animation, scene, texture), play mode control, simulated keyboard/mouse input, character navigation, console output, screenshots, and video capture.

- The MCP is only available while Roblox Studio is running with the server enabled (Windows/WSL). If `list_roblox_studios` shows nothing — Studio closed, CI, another machine — the MCP tools do not exist, and the git pipeline (`npm test`, `npm run place:fetch`, Rojo sync) is the only route.
- Call `list_roblox_studios` first and use the returned `studio_id` in every tool call.
- **This is not the source of truth for this repository.** Game code is TypeScript in `src/` (synced by Rojo), and Studio content is under `place/`. Treat the MCP as a tool for inspection, playtesting, and prototyping: changes made directly in Studio never reach git and can be overwritten by the next Rojo sync or `place:fetch`.
- `save_place` creates a new version of a **shared cloud place** — same caution as `npm test`; do not call it casually.
- Play mode is Studio's standard "Play" (a single local player; Client and Server datamodels are accessible). There are no server-only or multi-client modes.
- `screen_capture` returns the image as **inline data without a file path** (unlike `video_capture`, which returns artifact paths). If a workflow must hand the image to a separate process that only accepts file paths, note that Studio also persists captures to `%LOCALAPPDATA%\Roblox\tmp-capture-storage\` as extensionless files (e.g. `wob-2548000006`) — copy the newest one to a `.png` path.
- `Render` is unavailable in the `execute_luau` context (e.g. `Render:CaptureScreenshot` fails); use `screen_capture` instead.
- `_G` persists between `execute_luau` calls within one data model; Play starts fresh Client and Server data models.
- For UI work, use the visual check loop in "Visual UI checks".

## Definition of done

- `npm run check` passes (pre-push re-runs typecheck + lint).
- Claims about Roblox engine behavior are verified against `roblox-creator-docs/` (web only when the local clone has no answer).
- `npm test` passes **only if** the change actually needs in-engine verification — remember it mutates shared state.
- UI changes have a story and pass the component check on every matrix device, plus a Play screen check when they change the live UI (see "Visual UI checks"). Without Studio, say the check was not run.
- `docs/` reflects the change when it affects the game's big picture or current state — keep it true, edit in place.
- The commit message is Conventional, and the hooks are satisfied.
- Generated output is consistent with source: `assets/` matches `asphalt.lock.toml` and `src/shared/assets/`; Studio content changes live in `place/`.
