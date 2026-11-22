import { describe, expect, it } from "@rbxts/jest-globals";

import { isSourceLocale, pseudoOf, t, translateLoose, type TranslatorLike } from "../translate";

function fake(localeId: string, impl: (key: string, args?: object) => string): TranslatorLike {
	return {
		LocaleId: localeId,
		FormatByKey(key, args) {
			return impl(key, args);
		},
	};
}

describe("translateLoose", () => {
	it("calls onFallback when a translation is missing", () => {
		const seen: string[] = [];
		const out = translateLoose(
			fake("es-es", () => error("missing")),
			"Example_Probe",
			undefined,
			(key) => {
				seen.push(key);
			},
		);
		expect(out).toBe("Localization probe");
		expect(seen).toEqual(["Example_Probe"]);
	});
});

describe("pseudoOf", () => {
	it("pseudo-transforms a key's English, preserving parameter values", () => {
		const out = pseudoOf("Example_Count_Other", { count: 2 });
		expect(out.sub(-1, -1)).toBe("2");
		expect(string.match(out, "[A-Za-z]")[0]).toBeUndefined();
		expect(pseudoOf("Example_Probe") === "Localization probe").toBe(false);
	});
});

describe("t", () => {
	it("uses English without a translator", () => {
		expect(t(undefined, "Example_Count_Other", { count: 2 })).toBe("2 items");
		expect(t(undefined, "Example_Probe")).toBe("Localization probe");
	});

	it("returns the translator's text for a translated locale", () => {
		const translator = fake("es-es", () => "es text");
		expect(t(translator, "Example_Probe")).toBe("es text");
	});

	it("falls back to English when FormatByKey errors", () => {
		const translator = fake("es-es", () => error("no such key"));
		expect(t(translator, "Example_Count_Other", { count: 2 })).toBe("2 items");
	});

	it("falls back to English for an empty translation", () => {
		const translator = fake("ru-ru", () => "");
		expect(t(translator, "Example_Probe")).toBe("Localization probe");
	});

	it("never asks the translator for the source locales", () => {
		let asked = false;
		const translator = fake("en-us", () => {
			asked = true;
			return "stale";
		});
		expect(t(translator, "Example_Probe")).toBe("Localization probe");
		expect(asked).toBe(false);
		expect(isSourceLocale("en")).toBe(true);
		expect(isSourceLocale("EN-US")).toBe(true);
		expect(isSourceLocale("en-gb")).toBe(false);
		expect(isSourceLocale("pt-br")).toBe(false);
	});

	it("asks the translator for en-gb and falls back to English when the row is missing", () => {
		expect(
			t(
				fake("en-gb", () => "UK probe"),
				"Example_Probe",
			),
		).toBe("UK probe");
		expect(
			t(
				fake("en-gb", () => {
					error("missing");
				}),
				"Example_Probe",
			),
		).toBe("Localization probe");
	});

	it("passes numeric parameters as numbers and text parameters as strings", () => {
		const received: object[] = [];
		const translator = fake("id-id", (_key, args) => {
			received.push(args ?? {});
			return "ok";
		});
		t(translator, "Example_Count_Other", { count: 3 });
		t(translator, "Example_Greeting", { name: "Ann", coins: "3" });
		expect(received[0]).toEqual({ count: 3 });
		expect(received[1]).toEqual({ name: "Ann", coins: "3" });
	});
});
