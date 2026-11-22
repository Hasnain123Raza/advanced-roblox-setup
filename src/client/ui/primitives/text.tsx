import React from "@rbxts/react";

import type { StringArgs, StringKey } from "shared/strings";
import { isLocArgs, type LocArgs, type LocText } from "shared/strings/localized";
import { type FormatArgs } from "shared/strings/template";
import { usesCyrillic } from "shared/strings/cyrillic";
import { pickFitSize } from "shared/ui/fitSize";

import { translateKey, useLocaleVersion, useTranslator } from "../../localization/translatorService";
import { useTestLocale, useUiTextScale } from "../../localization/useTestSettings";
import { ancestorScale } from "../ancestorScale";
import { DISPLAY_FONT_FAMILY, FONT_FAMILY, THEME, TYPE, type TypeVariant } from "../theme";

/**
 * Text a composite takes: a verbatim string (a player name, a number), or a {@link LocText} shown in English until
 * a translator service exists. Pass it on with {@link labelProps}.
 */
export type Label = string | LocText;

/**
 * Turns a {@link Label} into the `text` or `loc` props of a {@link Text}.
 *
 * @param label - A verbatim string or a `LocText`.
 * @returns The props to spread onto a `Text`.
 */
export function labelProps(
	label: Label,
): { readonly text: string; readonly loc?: undefined } | { readonly loc: LocText; readonly text?: undefined } {
	return typeIs(label, "string") ? { text: label } : { loc: label };
}

/** Values a key's template needs: nothing for a key without parameters, else `args`. */
type ArgsProps<K extends StringKey> =
	unknown extends StringArgs<K> ? { readonly args?: undefined } : { readonly args: StringArgs<K> };

/**
 * What a {@link Text} shows: exactly one of a verbatim `text` (names, numbers), a typed `textKey` with its `args`,
 * or a stored `loc`.
 */
type TextSource<K extends StringKey = StringKey> =
	| {
			/** The string to show, verbatim (not translated): a player name, a number. */
			readonly text: string;
			readonly textKey?: undefined;
			readonly loc?: undefined;
			readonly args?: undefined;
	  }
	| ({
			/** The key to show; resolved through the localization service (pseudo-locale, translator, or English). `args` must match its template. */
			readonly textKey: K;
			readonly text?: undefined;
			readonly loc?: undefined;
	  } & ArgsProps<K>)
	| {
			/** A stored key and values (from a store or view), resolved through the localization service. */
			readonly loc: LocText;
			readonly text?: undefined;
			readonly textKey?: undefined;
			readonly args?: undefined;
	  };

/** Props of a {@link Text}. */
export type TextProps<K extends StringKey = StringKey> = React.PropsWithChildren<
	TextSource<K> & {
		/** Role of the type ramp. */
		readonly variant: TypeVariant;
		/** The role's compact size, on the roles that have one (`hero`, `display`). */
		readonly compact?: boolean;
		/** Text color; defaults to `THEME.TEXT`. */
		readonly color?: Color3;
		/** Text transparency. */
		readonly transparency?: number;
		/**
		 * Widest the label may grow, in pixels; longer text is truncated, or wrapped with `wrap`. Cap stretchy
		 * text here rather than on its parent: a `UISizeConstraint` does not cap a parent that sizes automatically.
		 */
		readonly maxWidth?: number;
		/** Whether text wraps onto more lines; text that still overflows a fixed `size` is truncated. */
		readonly wrap?: boolean;
		/**
		 * Shrinks the text, in whole pixels, to fit `maxWidth` or a fixed `size` (down to the role's floor), so a
		 * longer translation of a short label stays whole. Never grows past the role's size. If the text still
		 * overflows at the floor it ends in `...` on one line, or, with `lines` of `2` and a fixed `size` at least
		 * 32 px tall (scale Y `0`), wraps at spaces first. A `maxWidth`-only label has no fixed height to wrap
		 * into, so it truncates instead. It never wraps inside a word. The first frame draws at the role size and
		 * shrinks once measured (a known seed limitation; the twin measurement reports at once).
		 */
		readonly fit?: boolean;
		/** With `fit`: how many lines the text may take once it reaches the floor (default `1`); `2` needs a fixed `size` at least 32 px tall. */
		readonly lines?: 1 | 2;
		/** With `fit`: the smallest size, under the role's own floor, for a slot too narrow for a long translation. */
		readonly floor?: number;
		/** Horizontal alignment inside the label. */
		readonly alignX?: Enum.TextXAlignment;
		/** Vertical alignment inside a fixed `size` (centred by default). */
		readonly alignY?: Enum.TextYAlignment;
		/** Fixed size; omit to fit the text. */
		readonly size?: UDim2;
		/** Position within the parent. */
		readonly position?: UDim2;
		/** Anchor point for `position`. */
		readonly anchorPoint?: Vector2;
		/** Order inside a parent's `StackLayout`. */
		readonly layoutOrder?: number;
		/** Stacking order among siblings. */
		readonly zIndex?: number;
		/** Called with the label's size on screen whenever it changes (measure-then-fit). */
		readonly onAbsoluteSize?: (size: Vector2) => void;
		/** Whether the label is shown. */
		readonly visible?: boolean;
	}
>;

function toFormatArgs(args: Readonly<Record<string, string | number | LocText>> | undefined): FormatArgs | undefined {
	if (args === undefined) {
		return undefined;
	}
	const out: Record<string, string | number> = {};
	for (const [name, value] of pairs(args)) {
		if (typeIs(value, "string") || typeIs(value, "number")) {
			out[name] = value;
		}
	}
	return out;
}

function plainLocArgs(args: LocArgs | undefined): FormatArgs | undefined {
	if (args === undefined) {
		return undefined;
	}
	const out: Record<string, string | number> = {};
	for (const [name, value] of pairs(args)) {
		if (typeIs(value, "string") || typeIs(value, "number")) {
			out[name] = value;
		} else {
			// Remaining values are nested LocTexts.
			out[name] = translateKey(value.key, plainLocArgs(value.args));
		}
	}
	return out;
}

function formatLoc(text: LocText): string {
	return translateKey(text.key, plainLocArgs(text.args));
}

function contentOf<K extends StringKey>(props: TextProps<K>): string {
	if (props.textKey !== undefined) {
		return translateKey(props.textKey, toFormatArgs(isLocArgs(props.args) ? props.args : undefined));
	}
	if (props.loc !== undefined) {
		return formatLoc(props.loc);
	}
	return props.text ?? "";
}

/**
 * A label set in a step of the type scale. It fits its text unless given a `size`.
 *
 * @param props - The text (verbatim `text`, typed `textKey` with `args`, or a stored `loc`), style, width cap, and placement.
 * @returns The text label element.
 */
export function Text<K extends StringKey = StringKey>(props: TextProps<K>): React.ReactElement {
	useTestLocale();
	const textScale = useUiTextScale();
	useLocaleVersion();
	useTranslator();
	const style = TYPE[props.variant];
	const content = contentOf(props);
	const baseSize = props.compact === true ? (style.compactSize ?? style.size) : style.size;
	const size = baseSize * textScale;
	const floor = math.min(props.floor ?? style.floor, baseSize) * textScale;
	// The display face has no Cyrillic: pseudo-locale and real Cyrillic content fall back to the body face, heavy.
	const face =
		style.display && usesCyrillic(content)
			? new Font(FONT_FAMILY, Enum.FontWeight.Heavy)
			: style.display
				? new Font(DISPLAY_FONT_FAMILY, Enum.FontWeight.Regular)
				: new Font(FONT_FAMILY, style.weight);
	const available = props.maxWidth ?? (props.size?.X.Scale === 0 ? props.size.X.Offset : undefined);
	const [naturalWidth, setNaturalWidth] = React.useState(0);
	const fitted =
		props.fit === true && available !== undefined && naturalWidth > 0
			? pickFitSize(naturalWidth, available, size, floor)
			: undefined;
	const drawnSize = fitted?.size ?? size;
	const wrapsAtFloor =
		fitted !== undefined &&
		fitted.overflows &&
		props.lines === 2 &&
		props.size?.Y.Scale === 0 &&
		props.size.Y.Offset >= 32;
	const onAbsoluteSize = props.onAbsoluteSize;
	const measure = (
		<textlabel
			key="FitMeasure"
			BackgroundTransparency={1}
			BorderSizePixel={0}
			Active={false}
			AutoLocalize={false}
			Visible={false}
			Text={content}
			FontFace={face}
			TextSize={size}
			TextTransparency={1}
			TextWrapped={false}
			Size={new UDim2()}
			AutomaticSize={Enum.AutomaticSize.XY}
			ZIndex={0}
			Change={{
				AbsoluteSize: (rbx) => {
					if (rbx.AbsoluteSize.X > 0) {
						setNaturalWidth(rbx.AbsoluteSize.X / ancestorScale(rbx));
					}
				},
			}}
		/>
	);
	return (
		<textlabel
			BackgroundTransparency={1}
			BorderSizePixel={0}
			AutoLocalize={false}
			Text={content}
			FontFace={face}
			TextSize={drawnSize}
			TextColor3={props.color ?? THEME.TEXT}
			TextTransparency={props.transparency ?? 0}
			TextXAlignment={props.alignX ?? Enum.TextXAlignment.Left}
			TextYAlignment={props.alignY ?? Enum.TextYAlignment.Center}
			TextWrapped={props.wrap === true || wrapsAtFloor}
			TextScaled={false}
			LineHeight={1}
			TextTruncate={Enum.TextTruncate.AtEnd}
			Change={
				onAbsoluteSize === undefined
					? undefined
					: {
							AbsoluteSize: (rbx: TextLabel) => {
								onAbsoluteSize(rbx.AbsoluteSize);
							},
						}
			}
			Size={props.size ?? new UDim2()}
			AutomaticSize={props.size === undefined ? Enum.AutomaticSize.XY : Enum.AutomaticSize.None}
			Position={props.position}
			AnchorPoint={props.anchorPoint}
			LayoutOrder={props.layoutOrder ?? 0}
			ZIndex={props.zIndex ?? 1}
			Visible={props.visible ?? true}
		>
			{props.fit === true && (
				<frame key="FitHolder" BackgroundTransparency={1} BorderSizePixel={0} Size={new UDim2()}>
					{measure}
				</frame>
			)}
			{props.maxWidth !== undefined && (
				<uisizeconstraint key="MaxWidth" MaxSize={new Vector2(math.max(props.maxWidth, 0), math.huge)} />
			)}
			{props.children}
		</textlabel>
	);
}
