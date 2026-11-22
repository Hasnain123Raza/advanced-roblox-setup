import { describe, expect, it } from "@rbxts/jest-globals";

import { englishOf, isLocArgs, isLocText, isSameLoc, isStringKey, loc, locNested, resolveArgs } from "../localized";

describe("loc", () => {
	it("keeps the key and values", () => {
		expect(loc("Example_Probe")).toEqual({ key: "Example_Probe" });
		expect(loc("Example_Count_Other", { count: 3 })).toEqual({
			key: "Example_Count_Other",
			args: { count: 3 },
		});
		expect(englishOf(loc("Example_Count_Other", { count: 3 }))).toBe("3 items");
		expect(englishOf(loc("Example_Greeting", { name: "Ann", coins: "4" }))).toBe("Hello Ann, you have 4 coins");
	});

	it("validates stored text", () => {
		expect(isLocText({ key: "Example_Probe" })).toBe(true);
		expect(isLocText({ key: "Example_Count_Other", args: { count: 1 } })).toBe(true);
		expect(isLocText({ key: "Example_Count_Other" })).toBe(false);
		expect(isLocText({ key: "Nope" })).toBe(false);
		expect(isLocText("Example_Probe")).toBe(false);
		expect(isStringKey("Example_Probe")).toBe(true);
		expect(isStringKey("Nope")).toBe(false);
	});

	it("narrows values to LocArgs tables", () => {
		expect(isLocArgs({})).toBe(true);
		expect(isLocArgs("Example_Probe")).toBe(false);
		expect(isLocArgs(undefined)).toBe(false);
	});

	it("compares texts by key and values", () => {
		expect(isSameLoc(loc("Example_Probe"), loc("Example_Probe"))).toBe(true);
		expect(isSameLoc(loc("Example_Count_Other", { count: 1 }), loc("Example_Count_Other", { count: 2 }))).toBe(
			false,
		);
		expect(isSameLoc(loc("Example_Probe"), undefined)).toBe(false);
	});
});

describe("nested values", () => {
	it("formats a value that is itself a text", () => {
		const text = locNested("Example_Greeting", { name: loc("Example_Probe"), coins: "2" });
		expect(englishOf(text)).toBe("Hello Localization probe, you have 2 coins");
		expect(isLocText(text)).toBe(true);
	});

	it("turns nested values into plain text with the formatter it is given", () => {
		const text = locNested("Example_Greeting", { name: loc("Example_Probe"), coins: "2" });
		expect(resolveArgs(text.args, (nested) => `<${nested.key}>`)).toEqual({
			name: "<Example_Probe>",
			coins: "2",
		});
		expect(resolveArgs(undefined, englishOf)).toBeUndefined();
	});
});
