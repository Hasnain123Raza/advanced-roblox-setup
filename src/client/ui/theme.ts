import type { DeviceClass } from "shared/ui/deviceClass";

export type { DeviceClass };

/**
 * Shared client color and opacity tokens. A component takes a token by name; a raw `Color3` in a component is a
 * defect. These neutral values are a seed: a game re-themes them here, not in components.
 */
export const THEME = {
	/** Primary text and glyphs. */
	TEXT: Color3.fromRGB(255, 255, 255),
	/** Secondary lines; never on a light surface. */
	TEXT_MUTED: Color3.fromRGB(170, 180, 195),
	/** Panels, windows, banners, strips. */
	SURFACE: Color3.fromRGB(36, 40, 48),
	/** Wells and tracks sunk into a surface. */
	SURFACE_DEEP: Color3.fromRGB(24, 27, 34),
	/** Idle tabs and rails, and chips on a surface. */
	SURFACE_RAISED: Color3.fromRGB(58, 66, 80),
	/** Selected, earned, the primary action. */
	HIGHLIGHT: Color3.fromRGB(64, 160, 255),
	/** Success state. */
	SUCCESS: Color3.fromRGB(52, 190, 110),
	/** Warning state. */
	WARN: Color3.fromRGB(255, 170, 30),
	/** Error and destructive state. */
	ERROR: Color3.fromRGB(240, 84, 84),
	/** Informational state. */
	INFO: Color3.fromRGB(70, 160, 255),
	/** Modal backdrop color, drawn at {@link THEME.BACKDROP_TRANSPARENCY}. */
	BACKDROP: Color3.fromRGB(10, 14, 40),
	/** Transparency of the modal backdrop. */
	BACKDROP_TRANSPARENCY: 0.42,
	/** Transparency of disabled text. */
	DISABLED_TEXT_TRANSPARENCY: 0.45,
} as const;

/** Body face of every label (Gotham SSm, a built-in Roblox font). */
export const FONT_FAMILY = "rbxasset://fonts/families/GothamSSm.json";

/** Display face of the `hero`, `display`, and `heading` roles (Fredoka One, a built-in Roblox font). */
export const DISPLAY_FONT_FAMILY = "rbxasset://fonts/families/FredokaOne.json";

/** Name of one role of {@link TYPE}. */
export type TypeVariant = "hero" | "display" | "heading" | "title" | "button" | "body" | "caption";

/** One step of the type ramp. */
export interface TypeStyle {
	/** `TextSize` in pixels. */
	readonly size: number;
	/** Size on compact screens, for the roles that shrink there; defaults to `size`. */
	readonly compactSize?: number;
	/** Smallest size `fit` shrinks the role to: past it the label truncates or wraps. */
	readonly floor: number;
	/** Weight of the face (the display face has only `Regular`). */
	readonly weight: Enum.FontWeight;
	/** Whether the role is set in the display face. */
	readonly display: boolean;
}

/**
 * The type ramp: seven roles over two faces, no size under `12`. A role is a job (a countdown, a button label),
 * not a size: pick the role that names what the text is. See docs/ui-design.md, "Type ramp".
 */
export const TYPE: Record<TypeVariant, TypeStyle> = {
	/** The countdown and result word, read from the corner of the eye. */
	hero: { size: 64, compactSize: 44, floor: 44, weight: Enum.FontWeight.Regular, display: true },
	/** Numbers that are the event: timers, counts. */
	display: { size: 28, compactSize: 22, floor: 22, weight: Enum.FontWeight.Regular, display: true },
	/** Window and card titles. */
	heading: { size: 20, floor: 20, weight: Enum.FontWeight.Regular, display: true },
	/** Banner title, row title, item name. */
	title: { size: 16, floor: 16, weight: Enum.FontWeight.Heavy, display: false },
	/** Button labels. */
	button: { size: 16, floor: 14, weight: Enum.FontWeight.Bold, display: false },
	/** Messages, status lines, row details. */
	body: { size: 14, floor: 14, weight: Enum.FontWeight.Bold, display: false },
	/** Counts, units, badges, eyebrows. */
	caption: { size: 12, floor: 12, weight: Enum.FontWeight.Bold, display: false },
};

/** The 4 px spacing scale: every gap, padding, and margin is one of these. */
export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, huge: 48 } as const;

/** Size tokens of one device class, in logical pixels. */
export interface DeviceTokens {
	/** Height of a button, and the side of a square control. */
	readonly controlSize: number;
	/** Smallest interactive target. */
	readonly touchTargetMin: number;
	/** Margin between interactive items and the screen edge (left and right). */
	readonly edgeX: number;
	/** Margin between interactive items and the screen edge (top and bottom). */
	readonly edgeY: number;
	/** Single `UIScale` applied at the UI root for this class (1.5 on TV, 1 elsewhere). */
	readonly uiScale: number;
}

/** Size tokens per device class (docs/ui-design.md, "Spacing, size, and edge"). */
export const DEVICE: Record<DeviceClass, DeviceTokens> = {
	phone: { controlSize: 48, touchTargetMin: 44, edgeX: 12, edgeY: 12, uiScale: 1 },
	tablet: { controlSize: 48, touchTargetMin: 44, edgeX: 16, edgeY: 16, uiScale: 1 },
	desktop: { controlSize: 40, touchTargetMin: 0, edgeX: 16, edgeY: 16, uiScale: 1 },
	// TV (ten-foot): 56 px targets and wider edges, scaled 1.5x at the root.
	// Re-measure against the Xbox One preset safe area in Play.
	tv: { controlSize: 56, touchTargetMin: 56, edgeX: 64, edgeY: 48, uiScale: 1.5 },
};

/** Name of a timed {@link MOTION} token. */
export type MotionToken = "press" | "fast" | "quick" | "show" | "pop";

/** One motion token: a duration in seconds with its easing. */
export interface MotionSpec {
	/** Duration in seconds. */
	readonly time: number;
	/** Easing style. */
	readonly style: Enum.EasingStyle;
	/** Easing direction. */
	readonly direction: Enum.EasingDirection;
}

/** Motion tokens: durations in seconds, with the easing of each (docs/ui-design.md, "Motion"). */
export const MOTION: Record<MotionToken, MotionSpec> = {
	/** Press and release of a button. */
	press: { time: 0.08, style: Enum.EasingStyle.Quad, direction: Enum.EasingDirection.Out },
	/** A hover tint. */
	fast: { time: 0.12, style: Enum.EasingStyle.Quad, direction: Enum.EasingDirection.Out },
	/** A small indicator in and out. */
	quick: { time: 0.06, style: Enum.EasingStyle.Linear, direction: Enum.EasingDirection.Out },
	/** A window or banner sliding in. */
	show: { time: 0.2, style: Enum.EasingStyle.Quad, direction: Enum.EasingDirection.Out },
	/** The only spring: a countdown digit, a result card, an earned chip. */
	pop: { time: 0.35, style: Enum.EasingStyle.Back, direction: Enum.EasingDirection.Out },
};
