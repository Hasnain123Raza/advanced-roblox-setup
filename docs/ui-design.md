# UI design

> **Status:** starter seed. Neutral tokens a game re-themes in
> [`src/client/ui/theme.ts`](../src/client/ui/theme.ts); no theme of
> its own yet. Where things sit on screen is
> [React UI](react-ui.md).

The one design direction for every screen, window, button, and label:
the tokens, the component rules, and the device classes a component
must meet. Read this before adding or changing UI; when a surface and
this page disagree, fix the surface.

## Tokens

All tokens live in
[`theme.ts`](../src/client/ui/theme.ts): `THEME`, `TYPE`, `SPACE`,
`DEVICE`, `MOTION`, and the two font families. A component takes a
token by name; a raw `Color3`, pixel size, gap, or duration in a
component is a defect.

### Color roles

| Role                             | Token                               | Used for                                |
| -------------------------------- | ----------------------------------- | --------------------------------------- |
| Text                             | `TEXT`                              | Primary text and glyphs                 |
| Text, muted                      | `TEXT_MUTED`                        | Secondary lines                         |
| Surface                          | `SURFACE`                           | Panels, windows, banners, strips        |
| Surface, deep                    | `SURFACE_DEEP`                      | Wells and tracks sunk into a surface    |
| Surface, raised                  | `SURFACE_RAISED`                    | Idle tabs and rails, chips on a surface |
| Highlight                        | `HIGHLIGHT`                         | Selected, earned, the primary action    |
| Success / warning / error / info | `SUCCESS`, `WARN`, `ERROR`, `INFO`  | Status lines and state colors           |
| Backdrop                         | `BACKDROP`, `BACKDROP_TRANSPARENCY` | Behind a modal window                   |

- **Color means a job, not a mood.** Success, warning, and error also
  carry a label, so state is never color alone.
- **Contrast.** Text on its surface is at least 4.5:1 (WCAG 1.4.3).
  Re-check a pair when either token changes.

### Type ramp

Two faces: the body face (Gotham SSm) and the display face (Fredoka
One, one weight) for `hero`, `display`, and `heading`.

| Role      | Size | Compact | Floor | Use                        |
| --------- | ---: | ------: | ----: | -------------------------- |
| `hero`    |   64 |      44 |    44 | Countdown and result word  |
| `display` |   28 |      22 |    22 | Numbers that are the event |
| `heading` |   20 |       — |    20 | Window and card titles     |
| `title`   |   16 |       — |    16 | Banner and row titles      |
| `button`  |   16 |       — |    14 | Button labels              |
| `body`    |   14 |       — |    14 | Messages and details       |
| `caption` |   12 |       — |    12 | Counts, units, badges      |

- **Seven roles, no size under `12`.** `Text` takes `variant` and
  `compact`; nothing else sets a size or a face.
- **`fit` stops at the floor.** `fit` shrinks a label no lower than
  its role's `floor` (or a `floor` prop under it), then truncates on
  one line, or wraps at spaces with `lines = 2` in a container at
  least 32 px tall. It measures with an invisible twin label, so a
  changing translation re-measures without an async call. It never
  wraps inside a word.
- **Line height.** One line per `Text` unless the role allows wrapping;
  `Text` sets `LineHeight = 1`.

### Spacing, size, and edge

One 4 px scale, `SPACE`: `4, 8, 12, 16, 24, 32, 48`. Every `gap`,
padding, and margin is one of these.

| Token (`DEVICE[deviceClass]`)          | phone | tablet | desktop |      tv |
| -------------------------------------- | ----: | -----: | ------: | ------: |
| `controlSize` (button height)          |    48 |     48 |      40 |      56 |
| `touchTargetMin`                       |    44 |     44 |       0 |      56 |
| `edgeX` / `edgeY` (screen-edge margin) |    12 |     16 |      16 | 64 / 48 |
| `uiScale`                              |     1 |      1 |       1 |     1.5 |

A component takes `controlSize` from the layout, never a pixel literal.
Only the `tv` Play top inset (87 px) has been verified, measured in Play
against the Xbox One preset safe area; `uiScale` and the `edge*` tokens
remain provisional (re-measure against the Xbox One preset safe area in
Play); the 56 px targets are the ten-foot minimum.

### TV scale division

`UiScaleRoot` applies exactly one `UIScale` at the root (1.5 on TV, 1
otherwise) and every size below it stays in logical pixels. Any read
of a screen-pixel value (`AbsoluteSize`, a fit twin's natural width)
below the root must divide by the ancestor scale
(`ancestorScale`) first, so fit math stays in logical pixels. UDim
offsets are already logical and are never divided.

### Device-class thresholds

`classifyDeviceClass` (`src/shared/ui/deviceClass.ts`) decides the
class, first match wins: ten-foot interface, then gamepad at or above
`TV_MIN_WIDTH` (1600), then touch devices split on the short side at
`PHONE_MAX_SHORT_SIDE` (500), else desktop. These thresholds are
consensus values tuned in Studio, not engine facts; the creator
docs give console guidance, not numbers.

### Button roles

A button picks a role, never a color. `Button` takes `role`:

| Role        | Job                                   |
| ----------- | ------------------------------------- |
| `primary`   | The one commit of a screen            |
| `secondary` | Neutral choices and the way out       |
| `danger`    | An irreversible action, and only that |

At most one `primary` per window footer. A disabled button keeps its
role and is faded.

### Motion

`MOTION` in `theme.ts`, applied through a hook module a game adds when
it first animates something:

| Token   | Time | Use                           |
| ------- | ---: | ----------------------------- |
| `press` | 0.08 | Press and release of a button |
| `fast`  | 0.12 | A hover tint                  |
| `quick` | 0.06 | A small indicator in and out  |
| `show`  | 0.20 | A window or banner in         |
| `pop`   | 0.35 | The only spring               |

## Localization

- A label in a fixed-size space takes `fit` on `Text`; the floors are
  in the type ramp above.
- A site that cannot grow gets a `Short` key beside its key, and the
  key's `WHERE` note says "Short" so the translator keeps it brief.
- Plurals choose `_One` only at exactly `1`, and `_Other` otherwise:
  see [Localization](localization.md#plurals).
- **Expansion budget.** The pseudo-locale grows English by about
  +40% (a filler letter after every 2nd or 3rd letter); that is the
  stress shape the matrix checks against. Real-language expansion
  numbers are re-measure placeholders: this template has no
  measurements, so do not copy another game's claims.
- **Cyrillic fallback.** The display face (Fredoka One) has no
  Cyrillic, so a display-face role rendering Cyrillic content (checked
  on the resolved text by `usesCyrillic`) falls back to the body
  face at Heavy weight.
- **`TextScaled` is banned.** Every label sets `TextScaled = false`;
  scaling happens through `TextSize` (role size times the text
  scale), never through the engine's scaling.
- **One key per sentence.** Sentences stay whole in one key; fragments
  are never joined in code, so a translation can word the sentence.
