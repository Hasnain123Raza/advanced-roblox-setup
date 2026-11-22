import { describe, expect, it } from "@rbxts/jest-globals";

import { createEventBus } from "shared/events/eventBus";
import { exampleRemotes } from "shared/example/remotes";
import type { Logger } from "shared/log";

import { startExampleService } from "../exampleService";
import type { ExampleEvents } from "../exampleEvents";

function start() {
	const bus = createEventBus<ExampleEvents>();
	const heard: ExampleEvents["ExamplePinged"][] = [];
	const log: Logger = {
		debug: () => {
			// Refusals are debug-only; the spec reads the handle's return, not the log.
		},
		info: () => {
			// Lifecycle line.
		},
		warn: () => {
			// The example service never warns on a refused ping.
		},
	};
	bus.on(
		"ExamplePinged",
		(payload) => {
			heard.push(payload);
		},
		log,
	);
	return { service: startExampleService({ events: bus }), heard };
}

describe("startExampleService", () => {
	it("defines the example ping remote", () => {
		expect(exampleRemotes.example.ping).never.toBe(undefined);
	});
	it("accepts a valid ping and announces it once with its payload", () => {
		const { service, heard } = start();
		expect(service.ping(42, "hello", 1)).toBe(true);
		expect(heard.size()).toBe(1);
		expect(heard[0]).toEqual({ userId: 42, message: "hello", count: 1 });
	});

	it("refuses invalid counts and over-long messages without announcing", () => {
		const { service, heard } = start();
		expect(service.ping(42, "hello", -1)).toBe(false);
		expect(service.ping(42, "hello", 1.5)).toBe(false);
		expect(service.ping(42, "hello", math.huge)).toBe(false);
		expect(service.ping(42, "x".rep(129), 1)).toBe(false);
		expect(heard.size()).toBe(0);
	});

	it("rate-limits a second immediate ping from the same player, but not another player", () => {
		const { service, heard } = start();
		expect(service.ping(42, "first", 1)).toBe(true);
		expect(service.ping(42, "second", 1)).toBe(false);
		expect(service.ping(43, "other player", 1)).toBe(true);
		expect(heard.size()).toBe(2);
	});
});
