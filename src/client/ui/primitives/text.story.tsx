import React from "@rbxts/react";
import ReactRoblox from "@rbxts/react-roblox";
import { Choose, CreateReactStory } from "@rbxts/ui-labs";

import { loc } from "shared/strings/localized";

import { MOTION, type DeviceClass, type MotionToken, type TypeVariant } from "../theme";
import { UiScaleRoot } from "../uiScaleRoot";
import { Stack } from "./stack";
import { Text } from "./text";

const VARIANTS: readonly TypeVariant[] = ["hero", "display", "heading", "title", "button", "body", "caption"];

const controls = {
	variant: Choose([...VARIANTS], 4),
	compact: false,
	fit: true,
	wrap: false,
	maxWidth: 320,
	deviceClass: Choose(["phone", "tablet", "desktop", "tv"], 3),
};

/**
 * Every role of the type ramp, plus a `fit` label and a `loc` label. `fit` shrinks to the role floor and then
 * truncates (or wraps at spaces with `lines = 2`).
 */
export = CreateReactStory({ react: React, reactRoblox: ReactRoblox, controls }, (props) => {
	const variant: TypeVariant = props.controls.variant;
	const deviceClass: DeviceClass = props.controls.deviceClass;
	return (
		<UiScaleRoot deviceClass={deviceClass}>
			<Stack layout={{ direction: "column", gap: 8 }} padding={{ all: 16 }}>
				<Text
					key="Sample"
					textKey="Example_Greeting"
					args={{ name: "Ann", coins: "4" }}
					variant={variant}
					compact={props.controls.compact}
					layoutOrder={1}
				/>
				<Text
					key="Fit"
					loc={loc("Example_Count_Other", { count: 1234567 })}
					variant={variant}
					compact={props.controls.compact}
					fit={props.controls.fit}
					maxWidth={props.controls.maxWidth}
					wrap={props.controls.wrap}
					layoutOrder={2}
				/>
				{(["press", "fast", "quick", "show", "pop"] as readonly MotionToken[]).map((token, index) => (
					<Text
						key={`Motion${token}`}
						text={`${token} ${tostring(MOTION[token].time)}`}
						variant="caption"
						layoutOrder={100 + index}
					/>
				))}
			</Stack>
		</UiScaleRoot>
	);
});
