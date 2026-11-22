import React from "@rbxts/react";

import { DEVICE, type DeviceClass } from "./theme";

/** Context a {@link UiScaleRoot} provides to its children. */
interface UiScaleContextValue {
	/** Device class of the root. */
	readonly deviceClass: DeviceClass;
	/** `UIScale` applied at the root. */
	readonly uiScale: number;
}

const UiScaleContext = React.createContext<UiScaleContextValue | undefined>(undefined);

/** Props of a {@link UiScaleRoot}. */
interface UiScaleRootProps extends React.PropsWithChildren {
	/** Device class to scale for and to provide to children. */
	readonly deviceClass: DeviceClass;
}

/**
 * The root of a screen's UI: a frame that fills its parent at `1 / scale` and applies exactly one `UIScale` of the
 * device class's `uiScale` (1.5 on TV, 1 elsewhere), so every size below it stays in logical pixels. Screen-pixel
 * reads below the root divide by {@link ancestorScale} first. Non-TV classes render scale 1 and are behaviorally
 * unchanged.
 *
 * @param props - The device class and children.
 * @returns The scaled root frame.
 */
export function UiScaleRoot(props: UiScaleRootProps): React.ReactElement {
	const uiScale = DEVICE[props.deviceClass].uiScale;
	return (
		<frame BackgroundTransparency={1} BorderSizePixel={0} Size={UDim2.fromScale(1 / uiScale, 1 / uiScale)}>
			<uiscale key="Scale" Scale={uiScale} />
			<UiScaleContext.Provider value={{ deviceClass: props.deviceClass, uiScale }}>
				{props.children}
			</UiScaleContext.Provider>
		</frame>
	);
}

/**
 * The device class provided by the nearest {@link UiScaleRoot}, if any.
 *
 * @returns The device class, or `undefined` outside a root.
 */
export function useDeviceClass(): DeviceClass | undefined {
	return React.useContext(UiScaleContext)?.deviceClass;
}

/**
 * The `UIScale` provided by the nearest {@link UiScaleRoot}, if any.
 *
 * @returns The scale, or `1` outside a root.
 */
export function useUiScale(): number {
	return React.useContext(UiScaleContext)?.uiScale ?? 1;
}
