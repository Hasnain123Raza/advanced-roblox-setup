import { describe, expect, it } from "@rbxts/jest-globals";

import type { Logger } from "shared/log";

import { createPlayerReadiness, READY_STAGES } from "../playerReadiness";
import type { ReadyStage } from "../playerReadiness";

function setup(): { readiness: ReturnType<typeof createPlayerReadiness<string>>; warnings: string[] } {
	const warnings: string[] = [];
	const nothing = (): void => {
		// A logger line the spec does not read.
		return;
	};
	const log: Logger = {
		debug: nothing,
		info: nothing,
		warn: (message) => {
			warnings.push(message);
		},
	};
	return { readiness: createPlayerReadiness<string>(log), warnings };
}

describe("playerReadiness", () => {
	it("lists the two example stages", () => {
		const joined: ReadyStage = "joined";
		expect(joined).toBe("joined");
		expect(READY_STAGES).toEqual(["joined", "playable"]);
	});
	it("waits for the stage, then fires once", () => {
		const { readiness } = setup();
		let calls = 0;
		readiness.observeReady("p1", "playable", () => {
			calls += 1;
		});
		expect(calls).toBe(0);
		readiness.reach("p1", "playable");
		expect(calls).toBe(1);
		readiness.reach("p1", "playable");
		expect(calls).toBe(1);
	});

	it("fires at once for a stage already reached", () => {
		const { readiness } = setup();
		readiness.reach("p1", "playable");
		let calls = 0;
		readiness.observeReady("p1", "playable", () => {
			calls += 1;
		});
		expect(calls).toBe(1);
		expect(readiness.has("p1", "playable")).toBe(true);
	});

	it("keeps stages and players independent", () => {
		const { readiness } = setup();
		let calls = 0;
		readiness.observeReady("p1", "playable", () => {
			calls += 1;
		});
		readiness.reach("p1", "joined");
		readiness.reach("p2", "playable");
		expect(calls).toBe(0);
		expect(readiness.has("p1", "playable")).toBe(false);
		expect(readiness.has("p1", "joined")).toBe(true);
		readiness.reach("p1", "playable");
		expect(calls).toBe(1);
	});

	it("logs a throwing callback and still runs the next", () => {
		const { readiness, warnings } = setup();
		let second = 0;
		readiness.observeReady("p1", "playable", () => {
			error("boom");
		});
		readiness.observeReady("p1", "playable", () => {
			second += 1;
		});
		readiness.reach("p1", "playable");
		expect(second).toBe(1);
		expect(warnings.size()).toBe(1);
		expect(warnings[0]).toBe("hook failed: ready: playable");
	});

	it("forget drops waiting callbacks and refuses a later reach", () => {
		const { readiness } = setup();
		let calls = 0;
		readiness.observeReady("p1", "playable", () => {
			calls += 1;
		});
		readiness.forget("p1");
		readiness.reach("p1", "playable");
		expect(calls).toBe(0);
		expect(readiness.has("p1", "playable")).toBe(false);
		readiness.observeReady("p1", "playable", () => {
			calls += 1;
		});
		expect(calls).toBe(0);
	});

	it("cancelPending drops waiters and refuses new ones but keeps has until forget", () => {
		const { readiness } = setup();
		let calls = 0;
		readiness.reach("p1", "joined");
		readiness.observeReady("p1", "playable", () => {
			calls += 1;
		});
		readiness.cancelPending("p1");
		readiness.cancelPending("p1");
		readiness.reach("p1", "playable");
		expect(calls).toBe(0);
		expect(readiness.has("p1", "joined")).toBe(true);
		expect(readiness.has("p1", "playable")).toBe(false);
		readiness.forget("p1");
		expect(readiness.has("p1", "joined")).toBe(false);
	});

	it("cancel stops a waiting callback, and a second cancel does nothing", () => {
		const { readiness } = setup();
		let calls = 0;
		const cancel = readiness.observeReady("p1", "playable", () => {
			calls += 1;
		});
		cancel();
		cancel();
		readiness.reach("p1", "playable");
		expect(calls).toBe(0);
	});

	it("runs a waiting callback after what the caller did before reach", () => {
		const { readiness } = setup();
		const trace: string[] = [];
		readiness.observeReady("p1", "playable", () => {
			trace.push("observer");
		});
		trace.push("state written");
		readiness.reach("p1", "playable");
		expect(trace).toEqual(["state written", "observer"]);
	});
});
