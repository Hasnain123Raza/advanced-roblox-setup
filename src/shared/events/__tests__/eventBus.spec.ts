import { describe, expect, it } from "@rbxts/jest-globals";

import type { Logger } from "shared/log";

import { createEventBus } from "../eventBus";
import type { EventListeners } from "../eventBus";
import { runProtectedHook } from "../protectedHook";

interface TestEvents {
	A: { readonly n: number };
	B: { readonly s: string };
}

function fakeLogger(): { log: Logger; warnings: { readonly message: string; readonly fields?: object }[] } {
	const warnings: { readonly message: string; readonly fields?: object }[] = [];
	const nothing = (): void => {
		// A logger line the spec does not read.
		return;
	};
	const log: Logger = {
		debug: nothing,
		info: nothing,
		warn: (message, fields) => {
			warnings.push({ message, fields });
		},
	};
	return { log, warnings };
}

describe("createEventBus", () => {
	it("exposes both halves of the bus", () => {
		const bus = createEventBus<TestEvents>();
		const listeners: EventListeners<TestEvents> = bus;
		expect(listeners.on).never.toBe(undefined);
		expect(bus.emit).never.toBe(undefined);
	});
	it("delivers a typed payload to every listener once", () => {
		const bus = createEventBus<TestEvents>();
		const { log } = fakeLogger();
		const heardFirst: number[] = [];
		const heardSecond: number[] = [];
		bus.on(
			"A",
			(payload) => {
				heardFirst.push(payload.n);
			},
			log,
		);
		bus.on(
			"A",
			(payload) => {
				heardSecond.push(payload.n);
			},
			log,
		);
		bus.emit("A", { n: 7 });
		expect(heardFirst.size()).toBe(1);
		expect(heardFirst[0]).toBe(7);
		expect(heardSecond.size()).toBe(1);
		expect(heardSecond[0]).toBe(7);
	});

	it("does not deliver an event to listeners of another event", () => {
		const bus = createEventBus<TestEvents>();
		const { log } = fakeLogger();
		let heard = 0;
		bus.on(
			"B",
			() => {
				heard += 1;
			},
			log,
		);
		bus.emit("A", { n: 1 });
		expect(heard).toBe(0);
	});

	it("catches a listener error, warns it once, and still runs the next listener", () => {
		const bus = createEventBus<TestEvents>();
		const { log, warnings } = fakeLogger();
		let ran = 0;
		bus.on(
			"A",
			() => {
				error("boom");
			},
			log,
		);
		bus.on(
			"A",
			() => {
				ran += 1;
			},
			log,
		);
		expect(() => {
			bus.emit("A", { n: 1 });
		}).never.toThrow();
		expect(ran).toBe(1);
		expect(warnings.size()).toBe(1);
		expect(warnings[0]?.message).toBe("hook failed: A");
	});

	it("stops delivering after unsubscribe, and a second unsubscribe does nothing", () => {
		const bus = createEventBus<TestEvents>();
		const { log } = fakeLogger();
		let heard = 0;
		const off = bus.on(
			"A",
			() => {
				heard += 1;
			},
			log,
		);
		bus.emit("A", { n: 1 });
		off();
		off();
		bus.emit("A", { n: 2 });
		expect(heard).toBe(1);
	});

	it("skips a listener unsubscribed during an emit before its turn", () => {
		const bus = createEventBus<TestEvents>();
		const { log } = fakeLogger();
		let secondHeard = 0;
		let offSecond: () => void = () => {
			return;
		};
		bus.on(
			"A",
			() => {
				offSecond();
			},
			log,
		);
		offSecond = bus.on(
			"A",
			() => {
				secondHeard += 1;
			},
			log,
		);
		bus.emit("A", { n: 1 });
		expect(secondHeard).toBe(0);
	});

	it("does not let a listener added during an emit hear that emit", () => {
		const bus = createEventBus<TestEvents>();
		const { log } = fakeLogger();
		let lateHeard = 0;
		let added = false;
		bus.on(
			"A",
			() => {
				if (!added) {
					added = true;
					bus.on(
						"A",
						() => {
							lateHeard += 1;
						},
						log,
					);
				}
			},
			log,
		);
		bus.emit("A", { n: 1 });
		expect(lateHeard).toBe(0);
		bus.emit("A", { n: 2 });
		expect(lateHeard).toBe(1);
	});

	it("runs the listeners of an event emitted inside a listener to completion first", () => {
		const bus = createEventBus<TestEvents>();
		const { log } = fakeLogger();
		const trace: string[] = [];
		bus.on(
			"A",
			() => {
				trace.push("A start");
				bus.emit("B", { s: "inner" });
				trace.push("A end");
			},
			log,
		);
		bus.on(
			"B",
			(payload) => {
				trace.push(`B ${payload.s}`);
			},
			log,
		);
		bus.emit("A", { n: 1 });
		expect(trace.join(",")).toBe("A start,B inner,A end");
	});

	it("is a no-op when nobody listens", () => {
		const bus = createEventBus<TestEvents>();
		expect(() => {
			bus.emit("A", { n: 1 });
		}).never.toThrow();
	});

	it("calls a listener subscribed twice twice", () => {
		const bus = createEventBus<TestEvents>();
		const { log } = fakeLogger();
		let heard = 0;
		const listener = (): void => {
			heard += 1;
		};
		bus.on("A", listener, log);
		bus.on("A", listener, log);
		bus.emit("A", { n: 1 });
		expect(heard).toBe(2);
	});

	it("warns a listener failure under that listener's own logger", () => {
		const first = fakeLogger();
		const second = fakeLogger();
		const bus = createEventBus<TestEvents>();
		bus.on(
			"A",
			() => {
				error("boom");
			},
			first.log,
		);
		bus.on("A", () => undefined, second.log);
		bus.emit("A", { n: 1 });
		expect(first.warnings.size()).toBe(1);
		expect(second.warnings.size()).toBe(0);
	});

	it("does not skip a later listener when an earlier one unsubscribes itself during the emit", () => {
		const bus = createEventBus<TestEvents>();
		const { log } = fakeLogger();
		let later = 0;
		let offFirst: () => void = () => undefined;
		offFirst = bus.on(
			"A",
			() => {
				offFirst();
			},
			log,
		);
		bus.on(
			"A",
			() => {
				later += 1;
			},
			log,
		);
		bus.emit("A", { n: 1 });
		bus.emit("A", { n: 2 });
		expect(later).toBe(2);
	});
});

describe("runProtectedHook", () => {
	it("runs a healthy callback without warning", () => {
		const { log, warnings } = fakeLogger();
		let ran = 0;
		runProtectedHook(log, "example", () => {
			ran += 1;
		});
		expect(ran).toBe(1);
		expect(warnings.size()).toBe(0);
	});

	it("warns once and does not propagate a throwing callback", () => {
		const { log, warnings } = fakeLogger();
		expect(() => {
			runProtectedHook(log, "example", () => {
				error("boom");
			});
		}).never.toThrow();
		expect(warnings.size()).toBe(1);
		expect(warnings[0]?.message).toBe("hook failed: example");
	});
});
