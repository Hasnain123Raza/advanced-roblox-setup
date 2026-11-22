import { describe, expect, it } from "@rbxts/jest-globals";

import { pickFitSize } from "../fitSize";

describe("pickFitSize", () => {
	it("keeps the role size when the text fits", () => {
		expect(pickFitSize(60, 100, 16, 14)).toEqual({ size: 16, overflows: false });
	});

	it("shrinks by whole pixels until the text fits", () => {
		// 112 px at 16 is 7 px per size step: 15 -> 105, 14 -> 98.
		expect(pickFitSize(112, 100, 16, 12)).toEqual({ size: 14, overflows: false });
	});

	it("stops at the floor and reports the overflow", () => {
		expect(pickFitSize(160, 100, 16, 14)).toEqual({ size: 14, overflows: true });
	});

	it("stops at a floor that is not a whole number of steps below the size", () => {
		// The floor of a large Text Size: 14 px drawn 1.5 times bigger.
		expect(pickFitSize(1000, 100, 16, 9.5)).toEqual({ size: 9.5, overflows: true });
		expect(pickFitSize(160, 98, 16, 9.5)).toEqual({ size: 9.5, overflows: false });
	});

	it("draws at the floor before it has measured anything", () => {
		expect(pickFitSize(0, 100, 16, 14)).toEqual({ size: 14, overflows: false });
		expect(pickFitSize(60, 0, 16, 14)).toEqual({ size: 14, overflows: false });
	});

	it("never grows past the role size or below a floor that is above it", () => {
		expect(pickFitSize(10, 1000, 12, 14).size).toBe(12);
	});
});
