# React UI

> **Status:** starter seed. One root, tokens, three primitives, and a
> safe-area probe. No HUD, zones, shells, composites, or stores yet.

All UI is React, written in code: `@rbxts/react` and `@rbxts/react-roblox`,
with `@rbxts/ui-labs` for stories. Nothing is authored in `StarterGui`.
How to work with React here (packages, conventions, the visual check
loop) is in [AGENTS.md](../AGENTS.md) under "React UI" and "Visual UI
checks". What everything looks like is in [UI design](ui-design.md).

## How it works

`main.client.ts` starts the client once: one event bus, the example
controller, and the safe-area probe. There is no `createRoot` or screen
yet: a game mounts one root from its client entry point, and controllers
stay imperative, writing small stores (a value with `get` / `set` /
`subscribe`) that zones subscribe to. Stories supply their own data,
so every piece renders in Edit mode without a player. The store pattern
lands with the first feature that needs one.

## Layers

| Layer          | Where                                                               | Knows about                                                                                  |
| -------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Tokens         | [`src/client/ui/theme.ts`](../src/client/ui/theme.ts)               | Colors, type, spacing, motion; values and roles are in [UI design](ui-design.md#tokens)      |
| Scale root     | [`src/client/ui/uiScaleRoot.tsx`](../src/client/ui/uiScaleRoot.tsx) | One `UIScale` at the root (1.5 on TV); screen-pixel reads below it divide by `ancestorScale` |
| Primitives     | [`src/client/ui/primitives/`](../src/client/ui/primitives/)         | Tokens only: `Text`, `Button`, `Stack`                                                       |
| Composites     | _not yet_                                                           | Props and densities (plain data), built from primitives                                      |
| Feature pieces | _not yet_                                                           | One feature's data, turned into composite props                                              |
| Shells, zones  | _not yet_                                                           | Which piece goes where on screen, and when it shows                                          |

Only shells read the screen size (through the safe-area probe); they
pass limits such as `maxWidth` down. A component never reads the screen
size itself. Extend the tokens rather than passing raw sizes and colors.

## Safe area

[`startSafeAreaProbe()`](../src/client/ui/safeArea.tsx) starts a hidden
`ScreenGui` with `CoreUISafeInsets` in `PlayerGui`; its size is the
screen's safe area (top bar and notch included). `useSafeAreaSize()`
reads it as React state, updated when the probe reports a new size. The
probe is started once from `main.client.ts` and is idempotent.

## Rules

- **Cap text, not parents.** A `UISizeConstraint` does not cap a parent
  that uses `AutomaticSize`; cap the stretchy text (`Text`'s `maxWidth`)
  and let the parent follow.
- **Subscribe to sizes.** Anything that reads a container's
  `AbsoluteSize` must subscribe to it (`Change={{ AbsoluteSize: ... }}`
  into state) and clamp derived limits to their minimum — a component
  that reads a 0×0 container once stays broken after it is sized.
- **Text goes through a key.** `Text` takes exactly one source: a
  verbatim `text` (names, numbers), a typed `textKey` with `args`, or a
  stored `loc`. See [Localization](localization.md).
- **Keys name instances.** React names each instance after its `key`,
  so give children keys: check reports then read `Row.One`, not
  `Frame.1.2`.
- **Billboards stay `AlwaysOnTop = false`** (with `LightInfluence = 0`)
  unless they must draw through geometry: `AlwaysOnTop` billboards are
  missing from screen captures, so no visual check can see them.
- **Stories live next to their component** as `*.story.tsx` in UI Labs
  format (`CreateReactStory`). Every component gets a story — it is
  what the visual checks render.
- **Hooks are linted.** `react-hooks/rules-of-hooks` and
  `react-hooks/exhaustive-deps` are errors; never call a hook
  conditionally, including inside JSX props.

## Stories and checks

Every component has a UI Labs story next to it (`*.story.tsx`); the
harness renders it. Run the component check with
[`tasks/ui-check.luau`](../tasks/ui-check.luau) on every matrix device
(see [AGENTS.md](../AGENTS.md#visual-ui-checks)). The template's stories
are `text`, `button`, and `stack` in
[`src/client/ui/primitives/`](../src/client/ui/primitives/).

**Matrix rule.** Every story is checked on `low-end-phone`, `desktop`,
and `tv`, in English and in the pseudo-locale (`TestLocale = "pseudo"`),
at `textScale` 1 and 1.5. Live UI is checked with Play-mode
`measure()`; the TV inset is re-measured with `measure()` in Play
before any TV number is trusted. The harness runs locally only —
CI cannot run it.
