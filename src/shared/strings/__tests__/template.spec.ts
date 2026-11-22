import { describe, expect, it } from "@rbxts/jest-globals";

import {
	formatPseudo,
	formatTemplate,
	formatValue,
	paramsOfTemplate,
	parseTemplate,
	pseudoText,
	toTranslatorArgs,
	validateTemplate,
} from "../template";

describe("parseTemplate", () => {
	it("splits literals and parameters", () => {
		expect(parseTemplate("Hello {name}, you have {coins} coins")).toEqual([
			"Hello ",
			{ name: "name", spec: "" },
			", you have ",
			{ name: "coins", spec: "" },
			" coins",
		]);
	});

	it("reads adjacent parameters and a name used twice", () => {
		expect(paramsOfTemplate("{a}{b:int}{a}").map((param) => param.name)).toEqual(["a", "b", "a"]);
	});

	it("keeps text that is not a parameter", () => {
		expect(parseTemplate("100% sure")).toEqual(["100% sure"]);
	});
});

describe("validateTemplate", () => {
	it("accepts good templates and rejects bad ones", () => {
		expect(validateTemplate("Hello {name}, {count} left")).toEqual([]);
		expect(validateTemplate("{a:int} of {b:int}")).toEqual([]);
		expect(validateTemplate("Hello {name}, {n:int} left").size()).toBeGreaterThan(0);
		expect(validateTemplate("Hello {name").size()).toBeGreaterThan(0);
		expect(validateTemplate("Hello name}").size()).toBeGreaterThan(0);
		expect(validateTemplate("{1:int}").size()).toBeGreaterThan(0);
		expect(validateTemplate("{n:bogus}").size()).toBeGreaterThan(0);
		expect(validateTemplate("{n:int} {n}").size()).toBeGreaterThan(0);
		expect(validateTemplate("{n:int} {n:int}")).toEqual([]);
	});
});

describe("formatTemplate", () => {
	it("fills named values", () => {
		expect(formatTemplate("Hello {name}, you have {coins} coins", { name: "Ann", coins: "3" })).toBe(
			"Hello Ann, you have 3 coins",
		);
		expect(formatTemplate("{count:int} items", { count: 2 })).toBe("2 items");
	});

	it("leaves a percent sign alone", () => {
		expect(formatTemplate("100% of {name}", { name: "Ann" })).toBe("100% of Ann");
	});

	it("renders a missing value as empty", () => {
		expect(formatTemplate("{count:int} items", {})).toBe(" items");
	});

	it("handles every specifier", () => {
		expect(formatValue(2.6, "int")).toBe("3");
		expect(formatValue(-2.6, "int")).toBe("-3");
		expect(formatValue(1234.5, "int")).toBe("1235");
		expect(formatValue(1.5, "fixed")).toBe("1.50");
		expect(formatValue(1234567.891, "num")).toBe("1,234,567.89");
		expect(formatValue(-1234.5, "num")).toBe("-1,234.50");
		expect(formatValue("1:23.45", "")).toBe("1:23.45");
	});
});

function charCount(text: string): number {
	const [count] = utf8.len(text);
	return typeIs(count, "number") ? count : 0;
}

describe("pseudo-locale", () => {
	it("expands a letter-bearing string by about 40%", () => {
		const original = "Claim plot";
		const out = pseudoText(original);
		expect(charCount(out)).toBeGreaterThan(charCount(original));
		expect(charCount(out)).toBeLessThanOrEqual(math.ceil(charCount(original) * 1.5));
	});

	it("leaves no Latin letters behind", () => {
		expect(string.match(pseudoText("Hello World"), "[A-Za-z]")[0]).toBeUndefined();
	});

	it("is idempotent: a second application is a fixed point", () => {
		expect(pseudoText(pseudoText("Hello World"))).toBe(pseudoText("Hello World"));
	});

	it("preserves digits, punctuation, and whitespace exactly", () => {
		expect(pseudoText("1:23.45")).toBe("1:23.45");
		expect(pseudoText("100%")).toBe("100%");
	});

	it("keeps punctuation between words from leaking filler across it", () => {
		const out = pseudoText("Hello, world!");
		expect(out.find(", ", 1, true)[0]).toBeDefined();
		expect(out.sub(-1, -1)).toBe("!");
	});

	it("returns the empty string unchanged", () => {
		expect(pseudoText("")).toBe("");
	});

	it("passes non-ASCII input through unchanged", () => {
		const input = utf8.char(0x430);
		expect(pseudoText(input)).toBe(input);
	});

	it("preserves parameter values and numbers in formatPseudo", () => {
		expect(formatPseudo("Lap {lap:int}", { lap: 2 }).sub(-1, -1)).toBe("2");
		expect(formatPseudo("Hello {name}", { name: "Ann" })).toContain("Ann");
		expect(formatPseudo("{count:int} items", { count: 1234 })).toContain("1234");
	});

	it("renders a missing value as empty, as formatTemplate does", () => {
		expect(formatPseudo("Lap {lap:int}", {}).find("{", 1, true)[0]).toBeUndefined();
	});
});

describe("toTranslatorArgs", () => {
	it("passes numbers for numeric specifiers and strings otherwise", () => {
		const args = toTranslatorArgs("{who} {n:int}", { who: "Ann", n: 3 });
		expect(args.who).toBe("Ann");
		expect(args.n).toBe(3);
	});

	it("ignores values the template does not name", () => {
		const args = toTranslatorArgs("{who}", { who: "Ann", extra: 1 });
		expect(args.extra).toBeUndefined();
	});
});
