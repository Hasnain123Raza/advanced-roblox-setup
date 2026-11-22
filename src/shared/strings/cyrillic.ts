/**
 * Whether `content` contains a Cyrillic character, checked on UTF-8 bytes: Cyrillic U+0400 to U+04FF encodes as a
 * lead byte `0xD0` or `0xD1` followed by a byte in `0x80` to `0xBF`. Content-driven, so pseudo-locale text (Cyrillic
 * look-alike letters) and real Cyrillic translations both trip it, while Latin content never does.
 *
 * @param content - Text to inspect.
 * @returns True when a Cyrillic character is present.
 */
export function usesCyrillic(content: string): boolean {
	const length = content.size();
	for (let index = 1; index < length; index++) {
		const lead = content.byte(index)[0];
		if (lead === 0xd0 || lead === 0xd1) {
			const following = content.byte(index + 1)[0];
			if (following !== undefined && following >= 0x80 && following <= 0xbf) {
				return true;
			}
		}
	}
	return false;
}

/**
 * Real locales expected to render in Cyrillic, so a display face without Cyrillic falls back to the body face.
 * Provisional: a named record of the locales known today (`ru`, `uk`, `bg`); the content check in
 * {@link usesCyrillic} is authoritative and this set is documentation for future locales.
 */
export const CYRILLIC_LOCALES: readonly string[] = ["ru", "uk", "bg"];

/**
 * Whether a locale id is one of the provisional Cyrillic locales in {@link CYRILLIC_LOCALES}, by its first two
 * characters, lowercased (so `ru-ru` and `RU` both match).
 *
 * @param localeId - A locale id, e.g. `ru-ru` or `en-us`.
 * @returns True when the locale's language is in {@link CYRILLIC_LOCALES}.
 */
export function isCyrillicLocale(localeId: string): boolean {
	return CYRILLIC_LOCALES.includes(localeId.lower().sub(1, 2));
}
