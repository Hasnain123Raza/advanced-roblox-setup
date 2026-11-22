import React from "@rbxts/react";
import ReactRoblox from "@rbxts/react-roblox";
import { Choose, CreateReactStory } from "@rbxts/ui-labs";

import { useSafeAreaSize } from "../safeArea";
import { type DeviceClass } from "../theme";
import { UiScaleRoot, useUiScale } from "../uiScaleRoot";
import { Button } from "./button";
import { Stack } from "./stack";
import { Text } from "./text";

const controls = {
	deviceClass: Choose(["phone", "tablet", "desktop", "tv"], 3),
};

/**
 * The `UiScale` line, read inside `UiScaleRoot` so it reports the root's scale (1.5 on TV, 1 elsewhere).
 *
 * @param props - The line's props.
 * @param props.layoutOrder - The line's order in its parent stack.
 * @returns The `UiScale` caption element.
 */
function UiScaleLine(props: { readonly layoutOrder: number }): React.ReactElement {
	const uiScale = useUiScale();
	return (
		<Text key="UiScale" text={`UiScale ${tostring(uiScale)}`} variant="caption" layoutOrder={props.layoutOrder} />
	);
}

/**
 * A row and a column of children, with padding and gaps. The last line shows the safe-area size the probe reports.
 */
export = CreateReactStory({ react: React, reactRoblox: ReactRoblox, controls }, (props) => {
	const safeArea = useSafeAreaSize();
	const deviceClass: DeviceClass = props.controls.deviceClass;
	return (
		<UiScaleRoot deviceClass={deviceClass}>
			<Stack layout={{ direction: "column", gap: 16 }} padding={{ all: 16 }}>
				<Stack key="Row" layoutOrder={1} layout={{ direction: "row", gap: 8 }}>
					<Button key="One" label="One" role="primary" layoutOrder={1} />
					<Button key="Two" label="Two" role="secondary" layoutOrder={2} />
					<Button key="Three" label="Three" role="danger" layoutOrder={3} />
				</Stack>
				<Stack key="Column" layoutOrder={2} layout={{ direction: "column", gap: 4 }}>
					<Text key="First" text="First" variant="title" layoutOrder={1} />
					<Text key="Second" text="Second" variant="body" layoutOrder={2} />
					<Text key="Third" text="Third" variant="caption" layoutOrder={3} />
				</Stack>
				<Text
					key="SafeArea"
					text={`Safe area ${tostring(safeArea.X)} x ${tostring(safeArea.Y)}`}
					variant="caption"
					layoutOrder={3}
				/>
				<UiScaleLine key="UiScale" layoutOrder={4} />
			</Stack>
		</UiScaleRoot>
	);
});
