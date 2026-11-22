import { describe, expect, it } from "@rbxts/jest-globals";

import { createLogger, formatLogLine, splitWarning, warnOnServerOnly } from "shared/log";

describe("formatLogLine", () => {
	it("prefixes the scope and leaves the message alone without fields", () => {
		expect(formatLogLine("Example", "started")).toBe("[Example] started");
	});

	it("appends fields sorted by key after the fixed message", () => {
		expect(formatLogLine("Example", "rejected", { userId: 42, reason: "overlap", snapped: false })).toBe(
			"[Example] rejected reason=overlap snapped=false userId=42",
		);
	});

	it("formats whole numbers plainly, fractions to two decimals, and omits undefined fields", () => {
		expect(formatLogLine("Example", "sample", { count: 3, ratio: 2.5, missing: undefined })).toBe(
			"[Example] sample count=3 ratio=2.50",
		);
		expect(formatLogLine("Example", "sample", { speed: 351.456, displacement: undefined })).toBe(
			"[Example] sample speed=351.46",
		);
	});
});

describe("splitWarning", () => {
	it("warns only the fixed text and keeps the full line as detail", () => {
		const result = splitWarning("Example", "write failed", { key: "Example_1", error: "boom" });
		expect(result.warning).toBe("[Example] write failed");
		expect(result.detail).toBe("[Example] write failed error=boom key=Example_1");
		expect(result.warning.find("Example_1", 1, true)[0]).toBe(undefined);
		expect(result.warning.find("boom", 1, true)[0]).toBe(undefined);
	});

	it("has no detail without fields", () => {
		expect(splitWarning("Example", "write failed").detail).toBe(undefined);
		expect(splitWarning("Example", "write failed", {}).detail).toBe(undefined);
	});

	it("has no detail when every field is undefined", () => {
		const result = splitWarning("Example", "write failed", { key: undefined });
		expect(result.warning).toBe("[Example] write failed");
		expect(result.detail).toBe(undefined);
	});
});

describe("createLogger", () => {
	it("returns debug, info, and warn functions", () => {
		const logger = createLogger("Example");
		expect(typeIs(logger.debug, "function")).toBe(true);
		expect(typeIs(logger.info, "function")).toBe(true);
		expect(typeIs(logger.warn, "function")).toBe(true);
	});

	it("warnOnServerOnly returns logger.warn on the server (Jest runs on the server)", () => {
		const logger = createLogger("Example");
		expect(warnOnServerOnly(logger)).toBe(logger.warn);
	});
});
