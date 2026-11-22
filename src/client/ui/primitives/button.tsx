import React from "@rbxts/react";

import { SPACE, THEME } from "../theme";
import { Text, type Label, labelProps } from "./text";

/** Role of a {@link Button}: its job, never a color. */
export type ButtonRole = "primary" | "secondary" | "danger";

/** Props of a {@link Button}. */
export interface ButtonProps {
	/** The label: a verbatim string (a name, a number) or a stored `LocText`. */
	readonly label: Label;
	/** The button's job: the one commit (`primary`), a neutral choice (`secondary`), or an irreversible action (`danger`). */
	readonly role: ButtonRole;
	/** Whether the button is disabled: faded, and `onActivate` never fires. */
	readonly disabled?: boolean;
	/** Called when the button is clicked or tapped. */
	readonly onActivate?: () => void;
	/** Fixed size; omit to size automatically around the label. */
	readonly size?: UDim2;
	/** Position within the parent. */
	readonly position?: UDim2;
	/** Anchor point for `position`. */
	readonly anchorPoint?: Vector2;
	/** Order inside a parent's `StackLayout`. */
	readonly layoutOrder?: number;
	/** Stacking order among siblings. */
	readonly zIndex?: number;
	/** Whether the button is shown. */
	readonly visible?: boolean;
}

const ROLE_COLORS: Record<ButtonRole, { readonly background: Color3; readonly text: Color3 }> = {
	primary: { background: THEME.HIGHLIGHT, text: THEME.SURFACE_DEEP },
	secondary: { background: THEME.SURFACE_RAISED, text: THEME.TEXT },
	danger: { background: THEME.ERROR, text: THEME.TEXT },
};

/**
 * A plain `TextButton` seed: a themed surface with a corner and a stroke, and a `Text` label. No sprites and no
 * input-action binding yet; a game adds those when it has a theme and an input system.
 *
 * @param props - The label, role, disabled state, and handlers.
 * @returns The text button element.
 */
export function Button(props: ButtonProps): React.ReactElement {
	const colors = ROLE_COLORS[props.role];
	const disabled = props.disabled === true;
	return (
		<textbutton
			AutoLocalize={false}
			BackgroundColor3={colors.background}
			BackgroundTransparency={disabled ? THEME.DISABLED_TEXT_TRANSPARENCY : 0}
			BorderSizePixel={0}
			AutoButtonColor={false}
			Text=""
			TextTransparency={1}
			Size={props.size ?? UDim2.fromOffset(0, 44)}
			AutomaticSize={props.size === undefined ? Enum.AutomaticSize.X : Enum.AutomaticSize.None}
			Position={props.position}
			AnchorPoint={props.anchorPoint}
			LayoutOrder={props.layoutOrder ?? 0}
			ZIndex={props.zIndex ?? 1}
			Visible={props.visible ?? true}
			Event={{
				Activated: () => {
					if (!disabled) {
						props.onActivate?.();
					}
				},
			}}
		>
			<uicorner CornerRadius={new UDim(0, 8)} />
			<uistroke Color={THEME.SURFACE_DEEP} Thickness={1} Transparency={disabled ? 0.45 : 0} />
			<uipadding
				PaddingTop={new UDim(0, SPACE.sm)}
				PaddingBottom={new UDim(0, SPACE.sm)}
				PaddingLeft={new UDim(0, SPACE.md)}
				PaddingRight={new UDim(0, SPACE.md)}
			/>
			<Text
				key="Label"
				{...labelProps(props.label)}
				variant="button"
				color={colors.text}
				transparency={disabled ? THEME.DISABLED_TEXT_TRANSPARENCY : 0}
				alignX={Enum.TextXAlignment.Center}
				alignY={Enum.TextYAlignment.Center}
			/>
		</textbutton>
	);
}
