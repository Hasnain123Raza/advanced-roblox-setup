import { describe, expect, it } from "@rbxts/jest-globals";

import { CYRILLIC_LOCALES, isCyrillicLocale, usesCyrillic } from "../cyrillic";

describe("usesCyrillic", () => {
	it("is false for Latin text and digits", () => {
		expect(usesCyrillic("Hello world")).toBe(false);
		expect(usesCyrillic("1:23.45")).toBe(false);
	});

	it("is false for the empty string", () => {
		expect(usesCyrillic("")).toBe(false);
	});

	it("is true for a Cyrillic lead-byte pair", () => {
		// U+430 (a Cyrillic look-alike) encodes as 0xD0 0xB0; built from code points, no literal Cyrillic.
		expect(usesCyrillic(utf8.char(0x430))).toBe(true);
		expect(usesCyrillic(`Hello ${utf8.char(0x44b)} world`)).toBe(true);
	});

	it("is false for a lone lead byte not followed by a continuation byte", () => {
		expect(usesCyrillic("a")).toBe(false);
	});
});

describe("CYRILLIC_LOCALES and isCyrillicLocale", () => {
	it("lists the provisional Cyrillic locales", () => {
		expect(CYRILLIC_LOCALES).toEqual(["ru", "uk", "bg"]);
	});

	it("matches by first two characters, case-insensitively", () => {
		expect(isCyrillicLocale("ru-ru")).toBe(true);
		expect(isCyrillicLocale("uk")).toBe(true);
		expect(isCyrillicLocale("BG-bg")).toBe(true);
		expect(isCyrillicLocale("en-us")).toBe(false);
		expect(isCyrillicLocale("en")).toBe(false);
	});
});
