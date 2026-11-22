import { describe, expect, it } from "@rbxts/jest-globals";

import { classifyDeviceClass, type DeviceClassInputs, PHONE_MAX_SHORT_SIDE, TV_MIN_WIDTH } from "../deviceClass";

function inputs(overrides: Partial<DeviceClassInputs> = {}): DeviceClassInputs {
	return {
		tenFootInterface: false,
		preferredInput: "keyboard",
		viewportWidth: 1366,
		viewportHeight: 768,
		touchEnabled: false,
		...overrides,
	};
}

describe("threshold constants", () => {
	it("name the consensus thresholds", () => {
		expect(TV_MIN_WIDTH).toBe(1600);
		expect(PHONE_MAX_SHORT_SIDE).toBe(500);
	});
});

describe("classifyDeviceClass", () => {
	it("ten-foot overrides a small viewport", () => {
		expect(
			classifyDeviceClass(
				inputs({ tenFootInterface: true, preferredInput: "touch", viewportWidth: 320, viewportHeight: 240 }),
			),
		).toBe("tv");
	});

	it("gamepad at 1600 is tv, at 1599 is desktop", () => {
		expect(
			classifyDeviceClass(inputs({ preferredInput: "gamepad", viewportWidth: 1600, viewportHeight: 900 })),
		).toBe("tv");
		expect(
			classifyDeviceClass(inputs({ preferredInput: "gamepad", viewportWidth: 1599, viewportHeight: 900 })),
		).toBe("desktop");
	});

	it("touch short side 499 is phone, 500 is tablet", () => {
		expect(classifyDeviceClass(inputs({ preferredInput: "touch", viewportWidth: 499, viewportHeight: 900 }))).toBe(
			"phone",
		);
		expect(classifyDeviceClass(inputs({ preferredInput: "touch", viewportWidth: 500, viewportHeight: 900 }))).toBe(
			"tablet",
		);
	});

	it("keyboard at 1920x1080 is desktop", () => {
		expect(
			classifyDeviceClass(inputs({ preferredInput: "keyboard", viewportWidth: 1920, viewportHeight: 1080 })),
		).toBe("desktop");
	});

	it("touch flag alone (keyboard preference) uses the touch branch", () => {
		expect(
			classifyDeviceClass(
				inputs({ preferredInput: "keyboard", touchEnabled: true, viewportWidth: 400, viewportHeight: 800 }),
			),
		).toBe("phone");
		expect(
			classifyDeviceClass(
				inputs({ preferredInput: "keyboard", touchEnabled: true, viewportWidth: 1180, viewportHeight: 820 }),
			),
		).toBe("tablet");
	});
});
