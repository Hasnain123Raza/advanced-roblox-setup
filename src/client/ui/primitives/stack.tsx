import React from "@rbxts/react";

import { Padding, type PaddingSpec } from "./padding";

/** How a {@link StackLayout} arranges its siblings, in `LayoutOrder`. */
interface StackLayoutProps {
	/** `row` places children left to right, `column` top to bottom. */
	readonly direction: "row" | "column";
	/** Space between children in pixels. */
	readonly gap?: number;
	/** Horizontal alignment of the children. */
	readonly alignX?: Enum.HorizontalAlignment;
	/** Vertical alignment of the children. */
	readonly alignY?: Enum.VerticalAlignment;
	/** Whether children wrap onto a new line when they run out of room. */
	readonly wraps?: boolean;
}

/**
 * Renders a `UIListLayout` that arranges its parent's children in a row or column, ordered by `LayoutOrder`.
 *
 * @param props - The direction, gap, and alignment.
 * @returns The `UIListLayout` element.
 */
function StackLayout(props: StackLayoutProps): React.ReactElement {
	return (
		<uilistlayout
			FillDirection={props.direction === "row" ? Enum.FillDirection.Horizontal : Enum.FillDirection.Vertical}
			Padding={new UDim(0, props.gap ?? 0)}
			HorizontalAlignment={props.alignX ?? Enum.HorizontalAlignment.Left}
			VerticalAlignment={props.alignY ?? Enum.VerticalAlignment.Top}
			Wraps={props.wraps ?? false}
			SortOrder={Enum.SortOrder.LayoutOrder}
		/>
	);
}

/** Placement and sizing shared by the container primitives. Without a `size`, a container grows to fit its children. */
interface BoxProps {
	/** Fixed size; omit to size automatically on both axes. */
	readonly size?: UDim2;
	/** Axes that grow to fit the children; defaults to both without a `size` and to none with one. */
	readonly automaticSize?: Enum.AutomaticSize;
	/** Position within the parent. */
	readonly position?: UDim2;
	/** Anchor point for `position`. */
	readonly anchorPoint?: Vector2;
	/** Order inside a parent's {@link StackLayout}. */
	readonly layoutOrder?: number;
	/** Whether the container is shown. */
	readonly visible?: boolean;
	/** Stacking order among siblings. */
	readonly zIndex?: number;
	/** Whether the container sinks clicks and touches instead of passing them to the world. */
	readonly active?: boolean;
	/** Whether children are clipped to the container. */
	readonly clipsDescendants?: boolean;
	/** Called with the container's pixel size whenever it changes (measure-then-fit). */
	readonly onAbsoluteSize?: (size: Vector2) => void;
	/** Arranges the children in a row or column. */
	readonly layout?: StackLayoutProps;
	/** Inner spacing. */
	readonly padding?: PaddingSpec;
}

/** Props of a {@link Stack}. */
export type StackProps = React.PropsWithChildren<
	BoxProps & {
		/** Called with the frame when it mounts, and with `undefined` when it unmounts. */
		readonly frameRef?: (instance: Frame | undefined) => void;
	}
>;

/**
 * Resolves the size properties shared by the container primitives.
 *
 * @param props - The container's props.
 * @returns The `Size` and `AutomaticSize` to apply.
 */
function boxSize(props: BoxProps): {
	readonly Size: UDim2;
	readonly AutomaticSize: Enum.AutomaticSize;
} {
	if (props.size === undefined) {
		return { Size: new UDim2(), AutomaticSize: props.automaticSize ?? Enum.AutomaticSize.XY };
	}
	return { Size: props.size, AutomaticSize: props.automaticSize ?? Enum.AutomaticSize.None };
}

/**
 * Resolves the `Change` table that reports a container's pixel size, if it asked for it.
 *
 * @param props - The container's props.
 * @returns The `Change` handlers, or `undefined`.
 */
function boxChange(props: BoxProps): { readonly AbsoluteSize: (rbx: GuiObject) => void } | undefined {
	const onAbsoluteSize = props.onAbsoluteSize;
	if (onAbsoluteSize === undefined) {
		return undefined;
	}
	return {
		AbsoluteSize: (rbx) => {
			onAbsoluteSize(rbx.AbsoluteSize);
		},
	};
}

/**
 * Renders a container's optional layout and padding before its children.
 *
 * @param props - The container's props.
 * @returns The layout, padding, and children.
 */
function BoxContent(props: React.PropsWithChildren<BoxProps>): React.ReactElement {
	return (
		<>
			{props.layout !== undefined && <StackLayout key="Layout" {...props.layout} />}
			{props.padding !== undefined && <Padding key="Padding" {...props.padding} />}
			{props.children}
		</>
	);
}

/**
 * An invisible frame that arranges its children in a row or column, or holds positioned children without a `layout`.
 *
 * @param props - The layout, spacing, placement, and children.
 * @returns The frame element.
 */
export function Stack(props: StackProps): React.ReactElement {
	const { Size, AutomaticSize } = boxSize(props);
	return (
		<frame
			BackgroundTransparency={1}
			BorderSizePixel={0}
			Size={Size}
			AutomaticSize={AutomaticSize}
			Position={props.position}
			AnchorPoint={props.anchorPoint}
			LayoutOrder={props.layoutOrder ?? 0}
			ZIndex={props.zIndex ?? 1}
			Active={props.active ?? false}
			ClipsDescendants={props.clipsDescendants ?? false}
			Visible={props.visible ?? true}
			Change={boxChange(props)}
			ref={props.frameRef}
		>
			<BoxContent layout={props.layout} padding={props.padding}>
				{props.children}
			</BoxContent>
		</frame>
	);
}
