import { type ArgsTuple, STRINGS, type StringKey } from "./index";
import { englishOf, firstArgs, resolveArgs } from "./localized";
import { type FormatArgs, formatPseudo, formatTemplate, toTranslatorArgs } from "./template";

/**
 * The part of a Roblox `Translator` the template uses; a fake of it stands in for tests.
 */
export interface TranslatorLike {
	/** The locale this translator translates into, e.g. `es-es`. */
	readonly LocaleId: string;
	/**
	 * Formats the cloud table's entry for a key; errors when the key or a parameter is missing.
	 *
	 * @param key - String key.
	 * @param args - Values by parameter name.
	 * @returns The translated, formatted text.
	 */
	FormatByKey(key: string, args?: object): string;
}

/**
 * Whether a locale id reads the code's English as is (`en`, `en-us`), so the translator is never asked. Other English
 * locales (`en-gb`) do ask it, so the portal can override wording for them; a missing row falls back to the code's
 * English.
 *
 * @param localeId - A locale id.
 * @returns True for the locales that read the code's English.
 */
export function isSourceLocale(localeId: string): boolean {
	const id = localeId.lower();
	return id === "en" || id === "en-us";
}

/**
 * Translates a key with a translator, or falls back to the English template filled in by our own formatter when
 * there is no translator, the locale is `en` or `en-us`, the key is missing from the cloud table, or the result is
 * empty. Text never comes up blank or as a raw key.
 *
 * @param translator - The loaded translator, or `undefined` (offline, server, tests, failed load).
 * @param key - String key.
 * @param args - Values by parameter name.
 * @param onFallback - Called with the key when a non-English translator failed to give text.
 * @returns The text to show.
 */
export function translateLoose(
	translator: TranslatorLike | undefined,
	key: StringKey,
	args?: FormatArgs,
	onFallback?: (key: StringKey) => void,
): string {
	const english = STRINGS[key];
	if (translator !== undefined && !isSourceLocale(translator.LocaleId)) {
		const [ok, text] = pcall(() => translator.FormatByKey(key, toTranslatorArgs(english, args)));
		if (ok && typeIs(text, "string") && text !== "") {
			return text;
		}
		onFallback?.(key);
	}
	return formatTemplate(english, args);
}

/**
 * The pseudo-locale text of a key: its English template pseudo-transformed, with parameter values unchanged. A
 * stress test for longer, wider text, not a translation.
 *
 * @param key - String key.
 * @param args - Values by parameter name.
 * @returns The pseudo-locale text.
 */
export function pseudoOf(key: StringKey, args?: FormatArgs): string {
	return formatPseudo(STRINGS[key], args);
}

/**
 * The typed entry point for translating a key: the values must match the key's template.
 *
 * @param translator - The loaded translator, or `undefined`.
 * @param key - String key.
 * @param rest - The values for the template's parameters, when it has any.
 * @returns The text to show.
 */
export function t<K extends StringKey>(translator: TranslatorLike | undefined, key: K, ...rest: ArgsTuple<K>): string {
	return translateLoose(translator, key, resolveArgs(firstArgs(rest), englishOf));
}
