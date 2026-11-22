import React from "@rbxts/react";
import ReactRoblox from "@rbxts/react-roblox";
import { Choose, CreateReactStory } from "@rbxts/ui-labs";

import { loc } from "shared/strings/localized";

import { DEVICE, type DeviceClass } from "../theme";
import { UiScaleRoot, useDeviceClass } from "../uiScaleRoot";
import { Stack } from "./stack";
import { Button, type ButtonRole } from "./button";

const ROLES: readonly ButtonRole[] = ["primary", "secondary", "danger"];

const controls = {
	role: Choose([...ROLES], 1),
	disabled: false,
	deviceClass: Choose(["phone", "tablet", "desktop", "tv"], 3),
};

/**
 * The chosen button, sized from the device class `UiScaleRoot` provides.
 *
 * @param props - The button's props.
 * @param props.role - The button's role.
 * @param props.disabled - Whether the button is disabled.
 * @returns The sized button element.
 */
function ChosenButton(props: { readonly role: ButtonRole; readonly disabled: boolean }): React.ReactElement {
	const deviceClass = useDeviceClass() ?? "desktop";
	return (
		<Button
			key="Chosen"
			label={loc("Example_Probe")}
			role={props.role}
			disabled={props.disabled}
			size={UDim2.fromOffset(400, DEVICE[deviceClass].controlSize)}
			layoutOrder={1}
		/>
	);
}

/**
 * The three button roles, one disabled. Labels come from a key or a `LocText`, never a literal in the component.
 */
export = CreateReactStory({ react: React, reactRoblox: ReactRoblox, controls }, (props) => {
	const role: ButtonRole = props.controls.role;
	const deviceClass: DeviceClass = props.controls.deviceClass;
	return (
		<UiScaleRoot deviceClass={deviceClass}>
			<Stack layout={{ direction: "column", gap: 8 }} padding={{ all: 16 }}>
				<ChosenButton key="Chosen" role={role} disabled={props.controls.disabled} />
				{ROLES.map((item, index) => (
					<Button
						key={item}
						label={loc("Example_Probe")}
						role={item}
						disabled={item === "danger" && props.controls.disabled}
						layoutOrder={index + 2}
					/>
				))}
			</Stack>
		</UiScaleRoot>
	);
});
