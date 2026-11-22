import { describe, expect, it } from "@rbxts/jest-globals";

import { AREAS, STRINGS, WHERE } from "../index";
import { isStringKey } from "../localized";
import { paramsOfTemplate, validateTemplate } from "../template";

const AREA_PREFIX: Readonly<Record<keyof typeof AREAS, string>> = {
	Example: "Example_",
};

function countOf(values: object): number {
	let count = 0;
	for (const [,] of pairs(values)) {
		count += 1;
	}
	return count;
}

describe("STRINGS", () => {
	it("merges every area without a duplicate key", () => {
		let sum = 0;
		for (const [, area] of pairs(AREAS)) {
			sum += countOf(area.strings);
		}
		expect(countOf(STRINGS)).toBe(sum);
	});

	it("uses valid key syntax and the owning area's prefix", () => {
		for (const [name, area] of pairs(AREAS)) {
			const prefix = AREA_PREFIX[name];
			for (const [key] of pairs(area.strings)) {
				expect(string.match(key, "^[A-Za-z][A-Za-z0-9_]*$")[0]).toBeDefined();
				expect(key.sub(1, prefix.size())).toBe(prefix);
			}
		}
	});

	it("has valid, non-empty templates", () => {
		for (const [, template] of pairs(STRINGS)) {
			expect(template).never.toBe("");
			expect(validateTemplate(template)).toEqual([]);
		}
	});

	it("has exactly one WHERE note per key, naming every parameter", () => {
		expect(countOf(WHERE)).toBe(countOf(STRINGS));
		for (const [key, template] of pairs(STRINGS)) {
			expect(isStringKey(key)).toBe(true);
			const note = WHERE[key];
			expect(note).never.toBe("");
			const params = paramsOfTemplate(template);
			if (params.size() > 0) {
				expect(note.find("Values:", 1, true)[0]).toBeDefined();
				for (const param of params) {
					expect(note.find(`{${param.name}}`, 1, true)[0]).toBeDefined();
				}
			}
		}
	});

	it("keeps every WHERE note short enough for the cloud localization table", () => {
		for (const [key, note] of pairs(WHERE)) {
			expect([key, note.size() <= 258]).toEqual([key, true]);
		}
	});
});
