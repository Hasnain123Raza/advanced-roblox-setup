import { EXAMPLE_STRINGS, EXAMPLE_WHERE } from "./areas/example";
import type { ParamsOf } from "./types";

/**
 * Every English template in the template, keyed by string key (all areas merged). The only place English UI text
 * lives. To add a key, add it to the `areas/<area>.ts` file with a `WHERE` note.
 */
export const STRINGS = {
	...EXAMPLE_STRINGS,
} as const;

/**
 * Where each text appears (the CSV `Example` column), all areas merged. The note of a key with parameters ends with
 * `Values: {name} = what it is; ...`.
 */
export const WHERE: Readonly<Record<StringKey, string>> = {
	...EXAMPLE_WHERE,
};

/** The areas that own string files under `areas/`. */
export type AreaName = "Example";

/** The key and note tables of one area. */
export interface AreaTables {
	/** English templates by key. */
	readonly strings: Readonly<Record<string, string>>;
	/** Where each key's text appears, by key. */
	readonly where: Readonly<Record<string, string>>;
}

/** Every area's own tables, for tests that check each area on its own. */
export const AREAS: Readonly<Record<AreaName, AreaTables>> = {
	Example: { strings: EXAMPLE_STRINGS, where: EXAMPLE_WHERE },
};

/** A valid string key; a misspelled key does not compile. */
export type StringKey = keyof typeof STRINGS;

/** The named arguments a key's template needs, derived from the template text. */
export type StringArgs<K extends StringKey> = ParamsOf<(typeof STRINGS)[K]>;

/**
 * The trailing arguments of `t`/`loc` for a key: none for a key without parameters, else one object with the
 * values.
 */
export type ArgsTuple<K extends StringKey> = unknown extends StringArgs<K> ? [] : [args: StringArgs<K>];

/** A key whose template has no parameters: the only keys a bare key field may hold. */
export type PlainKey = {
	[K in StringKey]: unknown extends StringArgs<K> ? K : never;
}[StringKey];

/**
 * The trailing arguments of `locNested` for a key: none for a key without parameters, else one object whose values
 * are each the parameter's own type or another value of the given nested type.
 */
export type NestedArgsTuple<K extends StringKey, Nested> =
	unknown extends StringArgs<K> ? [] : [args: { readonly [P in keyof StringArgs<K>]: StringArgs<K>[P] | Nested }];
