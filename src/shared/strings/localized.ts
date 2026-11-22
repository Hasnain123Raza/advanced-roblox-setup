import { type ArgsTuple, type NestedArgsTuple, STRINGS, type StringKey } from "./index";
import { formatTemplate, parseTemplate } from "./template";

/**
 * Values of a stored {@link LocText}: strings and numbers by parameter name, or another `LocText` that is translated
 * first and inserted as its text (a name built from translated words).
 */
export type LocArgs = Readonly<Record<string, string | number | LocText>>;

/**
 * Player-facing text as data: a key and its values, formatted into the player's language where it is shown. Stores and
 * view types hold this, never an English `string`, so a language change re-translates what is on screen.
 */
export interface LocText {
	/** The string key. */
	readonly key: StringKey;
	/** Values for the template's parameters, when it has any. */
	readonly args?: LocArgs;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeIs(value, "table");
}

function isNestedLoc(value: unknown): value is LocText {
	return isRecord(value) && typeIs(value.key, "string");
}

/**
 * Turns the values of a {@link LocText} into plain strings and numbers: a nested `LocText` becomes its text.
 *
 * @param args - The values, or `undefined`.
 * @param format - Formats a nested `LocText` (English in tests, the player's language on a client).
 * @returns The plain values, or `undefined` when there are none.
 */
export function resolveArgs(
	args: LocArgs | undefined,
	format: (text: LocText) => string,
): Record<string, string | number> | undefined {
	if (args === undefined) {
		return undefined;
	}
	const out: Record<string, string | number> = {};
	for (const [name, value] of pairs(args)) {
		out[name] = isNestedLoc(value) ? format(value) : value;
	}
	return out;
}

/**
 * Builds a {@link LocText} whose values may include other `LocText`s. Like {@link loc}, it is checked against the
 * template at compile time: a wrong or missing parameter fails, and each value is the parameter's own type or a
 * `LocText`.
 *
 * @param key - String key.
 * @param rest - The values for the template's parameters, when it has any.
 * @returns The key with its values.
 */
export function locNested<K extends StringKey>(key: K, ...rest: NestedArgsTuple<K, LocText>): LocText {
	const args = firstArgs(rest);
	return args === undefined ? { key } : { key, args };
}

/**
 * Whether two texts are the same key with the same values (nested texts compared the same way).
 *
 * @param a - A text, or `undefined`.
 * @param b - Another text, or `undefined`.
 * @returns True when both are present and equal.
 */
export function isSameLoc(a: LocText | undefined, b: LocText | undefined): boolean {
	if (a === undefined || b === undefined) {
		return false;
	}
	if (a.key !== b.key) {
		return false;
	}
	for (const [name, value] of pairs(a.args ?? {})) {
		const other = b.args?.[name];
		if (isNestedLoc(value) ? !isNestedLoc(other) || !isSameLoc(value, other) : value !== other) {
			return false;
		}
	}
	for (const [name] of pairs(b.args ?? {})) {
		if (a.args?.[name] === undefined) {
			return false;
		}
	}
	return true;
}

/**
 * Narrows an unknown value to {@link LocArgs} (a table; the values are checked where they are read).
 *
 * @param value - Any value.
 * @returns True for a table.
 */
export function isLocArgs(value: unknown): value is LocArgs {
	return typeIs(value, "table");
}

/**
 * Reads the optional values argument that follows a key, when the call was made through `ArgsTuple`.
 *
 * @param rest - The rest parameter of a typed key function.
 * @returns The values table, or `undefined` for a key without parameters.
 */
export function firstArgs(rest: readonly unknown[]): LocArgs | undefined {
	const first = rest[0];
	return isLocArgs(first) ? first : undefined;
}

/**
 * Whether a value is a string key of `STRINGS`.
 *
 * @param value - Any value.
 * @returns True when it is a known key.
 */
export function isStringKey(value: unknown): value is StringKey {
	return typeIs(value, "string") && value in STRINGS;
}

/**
 * Builds a {@link LocText}. The key and values are checked together here, where the text is made.
 *
 * @param key - String key.
 * @param rest - The values for the template's parameters, when it has any.
 * @returns The key with its values.
 */
export function loc<K extends StringKey>(key: K, ...rest: ArgsTuple<K>): LocText {
	const args = firstArgs(rest);
	return args === undefined ? { key } : { key, args };
}

/**
 * Checks that a value is a well-formed {@link LocText}: a known key whose template parameters all have a string or
 * number value.
 *
 * @param value - Any value, e.g. read from a remote or attributes.
 * @returns True for a usable `LocText`.
 */
export function isLocText(value: unknown): value is LocText {
	if (!isRecord(value)) {
		return false;
	}
	const key = value.key;
	if (!isStringKey(key)) {
		return false;
	}
	const args = value.args;
	if (args !== undefined && !isRecord(args)) {
		return false;
	}
	for (const part of parseTemplate(STRINGS[key])) {
		if (!typeIs(part, "string")) {
			const argValue = args?.[part.name];
			if (!typeIs(argValue, "string") && !typeIs(argValue, "number") && !isLocText(argValue)) {
				return false;
			}
		}
	}
	return true;
}

/**
 * The English text of a {@link LocText} (tests, logs, and the fallback).
 *
 * @param text - Key and values.
 * @returns The English text with the values filled in.
 */
export function englishOf(text: LocText): string {
	return formatTemplate(STRINGS[text.key], resolveArgs(text.args, englishOf));
}
