# Localization

> **Status:** starter seed. The code holds only English; translations live in
> the game's cloud localization table once a game built from this template
> has one. Engine facts (the table, `Translator`, `FormatByKey`,
> parameters, language codes) are in the creator docs clone under
> `production/localization/`.

Every piece of text a player sees goes through a string key. The
template ships the translator service seed (no cloud table yet) and
no export script: the seed below is the shape to copy when a game
needs either.

## How it works

- **Keys and English** live in [`src/shared/strings/`](../src/shared/strings/):
  one file per area under `areas/` (the seed has one, `Example`), merged
  into `STRINGS`. A template uses named, typed parameters,
  `"Hello {name}, you have {coins} coins"`, checked at compile time, so a
  wrong key or value fails `npm run typecheck`. Each key has a `WHERE`
  note (where the text appears), which becomes the upload file's
  `Example` column.
- **One parameter kind per template.** An entry with several parameters
  takes all text or all numeric parameters (`:int`, `:fixed`, `:num`);
  `validateTemplate` rejects a mix, so pass a number as text when a
  template needs both.
- **Translation goes through the service.** `translateKey` (in
  `src/client/localization/translatorService.ts`) formats a key: the
  pseudo-locale in Studio, else a loaded `TranslatorLike` via
  `translateLoose`/`t`, falling back to the English template when there
  is no translator, the locale is a source locale (`en`, `en-us`), the
  key is missing, or the result is empty. Text never comes up blank or
  as a raw key.
- **Stores and views hold `LocText`** (`loc("Key", args)`), never an
  English string, so a language change re-translates what is on screen.
  A plain `string` is only for text that is the same in every language
  (a player name, a number); `Example_Verbatim` wraps one where a
  `LocText` is needed.
- **`AutoLocalize` is off** on every GUI a game owns, so Roblox's text
  replacement and Automatic Text Capture never touch its text.

## Adding text

1. Add the key, named `Area_Thing_Detail` (letters, digits,
   underscores), to the right `areas/<area>.ts`: English template plus
   its `WHERE` note (on a key with parameters it ends with
   `Values: {name} = what it is`). Keep sentences whole (no fragments
   joined in code), with `_One` / `_Other` keys where wording changes
   with a count.
2. Show it with `textKey`/`args` or `loc(...)` in a component, or `t(...)`
   elsewhere. Do not write the English in the component.
3. Run `npm run check`: the guard (below) rejects a literal in a text
   slot, and `strings.spec.ts` checks keys, parameters, and prefixes.

## Plurals

Roblox's localization table has no plural forms. Use `_One` for exactly
`1` and `_Other` for every other count, and choose between them in code
when the count is known. Where a count after a colon reads better than
a plural form, word it that way.

## The guard

`npm run lint` (part of `npm run check`) fails on a string or template
literal containing a letter in a text slot. The slot lists (props,
Roblox text properties, object field names) are in
[`eslint.config.mjs`](../eslint.config.mjs), which owns them:

- a text prop of a component, or a Roblox text property used as a prop;
- an assignment to `.Text`, `.PlaceholderText`, `.ActionText`,
  `.ObjectText`, or `.ToolTip`;
- the value of an object field named like a text slot.

`""`, digits, and symbols pass. Stories, specs, and
`src/shared/strings/` are exempt. A deliberate verbatim word takes
`// eslint-disable-next-line no-restricted-syntax -- why`.

Blind spots: text in a variable or returned by a function, and an object
field with another name. The `LocText` types cover those.

## Export and upload (once a game has a table)

When a game adds an export script, upload in Studio (Localization Tools,
Cloud Localization Table) with these rules:

- **Update, never Replace.** Replace deletes rows that are not in the
  file.
- **No language columns, on purpose.** Uploading an empty language
  cell for an existing row deletes that translation.
- **English never changes in place.** The table also refuses a new
  `Source` for an uploaded row. To reword a string that has been
  uploaded, give it a new key and delete the old one from the code.
- **Context never changes.** A row's `Context` (the key itself) cannot
  be changed after its first upload, so never change one.

## Pseudo-locale

The pseudo-locale (`TestLocale = "pseudo"`, Studio only) stretches
English by about +40% and maps Latin letters to Cyrillic look-alike letters,
leaving numbers, punctuation, and `{param}` values alone. It is a
stress test for longer, wider text, not a translation: no Latin
letters remain, and applying it twice changes nothing. `Text`
resolves keyed sources through it; verbatim text (names, numbers) is
never pseudo-transformed.

## Test hooks

`TestLocale` and `UiTextScale` are `ReplicatedStorage` attributes
the harness sets before a story is loaded and clears on `cleanup()`;
`Text` reads them on its first render and re-renders on attribute
change. `UiTextScale` multiplies the role size and the fit floor
before `pickFitSize` runs (still `TextScaled = false`). Production
code never sets these attributes; outside Studio they read as unset.

## Real-locale fallback

In an unpublished place there is no cloud table, so
`GetTranslatorForLocaleAsync` yields an empty translator, `FormatByKey`
errors, and the fallback above shows English with a debug line only
(never a warning: a missing row is expected). The seam is
`TranslatorLike` / `FormatByKey` in `translateLoose`; a game adds rows
to a real table, never invented strings in the template.

## Deferred

- A localization context for React and server-side localized instance
  text: each needs a consumer that does not exist in the template
  yet. Add them with the first feature that needs them, following the
  rules above.
