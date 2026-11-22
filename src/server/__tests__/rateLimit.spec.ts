import { describe, expect, it } from "@rbxts/jest-globals";
import { Players } from "@rbxts/services";

import { createPlayerRateLimiter, createRateLimiter } from "../rateLimit";

const INTERVAL_SECONDS = 2;

describe("createRateLimiter", () => {
	it("accepts a key's first call", () => {
		const limiter = createRateLimiter<string>(INTERVAL_SECONDS, () => 0);
		expect(limiter.consume("a")).toBe(true);
	});

	it("refuses a call inside the interval and accepts one at the interval", () => {
		let now = 10;
		const limiter = createRateLimiter<string>(INTERVAL_SECONDS, () => now);
		expect(limiter.consume("a")).toBe(true);

		now = 11;
		expect(limiter.consume("a")).toBe(false);

		// The interval counts from the last accepted call (10), not from the refused one (11).
		now = 12;
		expect(limiter.consume("a")).toBe(true);

		now = 13;
		expect(limiter.consume("a")).toBe(false);
	});

	it("limits each key on its own", () => {
		let now = 0;
		const limiter = createRateLimiter<string>(INTERVAL_SECONDS, () => now);
		expect(limiter.consume("a")).toBe(true);

		now = 1;
		expect(limiter.consume("b")).toBe(true);
		expect(limiter.consume("a")).toBe(false);

		now = 2;
		expect(limiter.consume("a")).toBe(true);
		expect(limiter.consume("b")).toBe(false);
	});

	it("accepts a key's next call after forget, and leaves other keys alone", () => {
		const limiter = createRateLimiter<string>(INTERVAL_SECONDS, () => 0);
		expect(limiter.consume("a")).toBe(true);
		expect(limiter.consume("b")).toBe(true);
		expect(limiter.consume("a")).toBe(false);

		limiter.forget("a");
		expect(limiter.consume("a")).toBe(true);
		expect(limiter.consume("a")).toBe(false);
		expect(limiter.consume("b")).toBe(false);
	});

	it("ignores forget for a key it never saw", () => {
		const limiter = createRateLimiter<string>(INTERVAL_SECONDS, () => 0);
		limiter.forget("a");
		expect(limiter.consume("a")).toBe(true);
	});
});

describe("createPlayerRateLimiter", () => {
	it("accepts a player's first call and refuses an immediate second when a player exists (Jest normally has none)", () => {
		const limiter = createPlayerRateLimiter(60);
		const player = Players.GetPlayers()[0];
		if (player === undefined) {
			// No player in a Luau execution run: only the handle's shape is asserted here.
			expect(typeIs(limiter.consume, "function")).toBe(true);
			return;
		}
		expect(limiter.consume(player)).toBe(true);
		expect(limiter.consume(player)).toBe(false);
	});
});
