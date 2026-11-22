import { describe, expect, it } from "@rbxts/jest-globals";

import { isFiniteNumber, isNonNegativeInteger, isUserIdLike } from "shared/remotes/guards";

describe("shared remote payload guards", () => {
	it("accepts finite numbers and rejects NaN, infinities, and non-numbers", () => {
		expect(isFiniteNumber(0)).toBe(true);
		expect(isFiniteNumber(-0)).toBe(true);
		expect(isFiniteNumber(-3.14)).toBe(true);
		expect(isFiniteNumber(1e6)).toBe(true);
		expect(isFiniteNumber(math.huge)).toBe(false);
		expect(isFiniteNumber(-math.huge)).toBe(false);
		expect(isFiniteNumber(0 / 0)).toBe(false);
		expect(isFiniteNumber("123")).toBe(false);
		expect(isFiniteNumber(true)).toBe(false);
		expect(isFiniteNumber(undefined)).toBe(false);
		expect(isFiniteNumber({})).toBe(false);
	});

	it("accepts non-negative finite integers and rejects out-of-range, fractional, or non-numeric values", () => {
		expect(isNonNegativeInteger(0)).toBe(true);
		expect(isNonNegativeInteger(1)).toBe(true);
		expect(isNonNegativeInteger(12)).toBe(true);
		expect(isNonNegativeInteger(-1)).toBe(false);
		expect(isNonNegativeInteger(0.5)).toBe(false);
		expect(isNonNegativeInteger(math.huge)).toBe(false);
		expect(isNonNegativeInteger(0 / 0)).toBe(false);
		expect(isNonNegativeInteger("0")).toBe(false);
		expect(isNonNegativeInteger(undefined)).toBe(false);
	});

	it("accepts non-zero finite integers, including negative Studio test ids, and rejects zero", () => {
		expect(isUserIdLike(1)).toBe(true);
		expect(isUserIdLike(9_876_543_210)).toBe(true);
		expect(isUserIdLike(-1)).toBe(true);
		expect(isUserIdLike(-2)).toBe(true);
		expect(isUserIdLike(0)).toBe(false);
		expect(isUserIdLike(-1.5)).toBe(false);
		expect(isUserIdLike(1.5)).toBe(false);
		expect(isUserIdLike(-math.huge)).toBe(false);
		expect(isUserIdLike(math.huge)).toBe(false);
		expect(isUserIdLike(0 / 0)).toBe(false);
		expect(isUserIdLike("-1")).toBe(false);
		expect(isUserIdLike(undefined)).toBe(false);
	});
});
