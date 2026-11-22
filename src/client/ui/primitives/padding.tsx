import React from "@rbxts/react";

/**
 * Inner spacing in pixels. A side overrides its axis (`x` / `y`), which overrides `all`.
 */
export interface PaddingSpec {
	/** Every side. */
	readonly all?: number;
	/** Left and right. */
	readonly x?: number;
	/** Top and bottom. */
	readonly y?: number;
	/** Top side. */
	readonly top?: number;
	/** Bottom side. */
	readonly bottom?: number;
	/** Left side. */
	readonly left?: number;
	/** Right side. */
	readonly right?: number;
}

/**
 * Renders a `UIPadding` for its parent.
 *
 * @param props - The spacing on each side.
 * @returns The `UIPadding` element.
 */
export function Padding(props: PaddingSpec): React.ReactElement {
	const x = props.x ?? props.all ?? 0;
	const y = props.y ?? props.all ?? 0;
	return (
		<uipadding
			PaddingTop={new UDim(0, props.top ?? y)}
			PaddingBottom={new UDim(0, props.bottom ?? y)}
			PaddingLeft={new UDim(0, props.left ?? x)}
			PaddingRight={new UDim(0, props.right ?? x)}
		/>
	);
}
