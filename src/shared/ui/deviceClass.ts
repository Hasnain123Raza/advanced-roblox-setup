/**
 * Device class of the UI: how big controls are and how far from the screen edge they sit.
 */
export type DeviceClass = "phone" | "tablet" | "desktop" | "tv";

/**
 * Inputs to {@link classifyDeviceClass}: the ten-foot (console) flag first, then the preferred input, viewport
 * size, and touch presence.
 */
export interface DeviceClassInputs {
	/** Whether the device is a ten-foot interface (a console, `GuiService:IsTenFootInterface()`). */
	readonly tenFootInterface: boolean;
	/** The preferred input, mapped to the three-way union. */
	readonly preferredInput: "gamepad" | "touch" | "keyboard";
	/** Viewport width in pixels. */
	readonly viewportWidth: number;
	/** Viewport height in pixels. */
	readonly viewportHeight: number;
	/** Whether touch is enabled. */
	readonly touchEnabled: boolean;
}

/**
 * Minimum viewport width for a gamepad-driven device to count as TV. A consensus threshold, not an engine fact;
 * see docs/ui-design.md, "Device-class thresholds".
 */
export const TV_MIN_WIDTH = 1600;

/**
 * Touch devices whose short side is below this are phones; at or above it, tablets. A consensus threshold, not an
 * engine fact; see docs/ui-design.md, "Device-class thresholds".
 */
export const PHONE_MAX_SHORT_SIDE = 500;

/**
 * Classifies a device into a {@link DeviceClass}, first match wins: a ten-foot interface is `tv`; a gamepad at
 * least {@link TV_MIN_WIDTH} wide is `tv`; a touch device splits phone/tablet on its short side below
 * {@link PHONE_MAX_SHORT_SIDE}; anything else is `desktop`. The thresholds are consensus values tuned in Studio,
 * not engine facts.
 *
 * @param inputs - Ten-foot flag, preferred input, viewport size, and touch presence.
 * @returns The device class.
 */
export function classifyDeviceClass(inputs: DeviceClassInputs): DeviceClass {
	if (inputs.tenFootInterface) {
		return "tv";
	}
	if (inputs.preferredInput === "gamepad" && inputs.viewportWidth >= TV_MIN_WIDTH) {
		return "tv";
	}
	if (inputs.preferredInput === "touch" || inputs.touchEnabled) {
		const shortSide = math.min(inputs.viewportWidth, inputs.viewportHeight);
		return shortSide < PHONE_MAX_SHORT_SIDE ? "phone" : "tablet";
	}
	return "desktop";
}
