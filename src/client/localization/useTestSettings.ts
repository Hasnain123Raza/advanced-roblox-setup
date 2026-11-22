import React from "@rbxts/react";
import { ReplicatedStorage, RunService } from "@rbxts/services";

/** ReplicatedStorage attribute (Studio only) naming the test locale; `pseudo` enables the pseudo-locale. */
export const TEST_LOCALE_ATTRIBUTE = "TestLocale";

/** ReplicatedStorage attribute (Studio only) scaling UI text size and fit floors. */
const TEXT_SCALE_ATTRIBUTE = "UiTextScale";

function readTestLocale(): string | undefined {
	if (!RunService.IsStudio()) {
		return undefined;
	}
	const value = ReplicatedStorage.GetAttribute(TEST_LOCALE_ATTRIBUTE);
	return typeIs(value, "string") && value !== "" ? value : undefined;
}

function readUiTextScale(): number {
	if (!RunService.IsStudio()) {
		return 1;
	}
	const value = ReplicatedStorage.GetAttribute(TEXT_SCALE_ATTRIBUTE);
	return typeIs(value, "number") && value > 0 ? value : 1;
}

/**
 * The current Studio-only test locale (`ReplicatedStorage` `TestLocale`), re-read on attribute change so a harness
 * that sets it before loading a story sees it on the first render and changing it re-renders subscribers. Outside
 * Studio, or when unset or empty, `undefined`.
 *
 * @returns The test locale id, or `undefined` when none is set.
 */
export function useTestLocale(): string | undefined {
	const [locale, setLocale] = React.useState<string | undefined>(readTestLocale);
	React.useEffect(() => {
		if (!RunService.IsStudio()) {
			return undefined;
		}
		const connection = ReplicatedStorage.GetAttributeChangedSignal(TEST_LOCALE_ATTRIBUTE).Connect(() => {
			setLocale(readTestLocale());
		});
		return () => {
			connection.Disconnect();
		};
	}, []);
	return locale;
}

/**
 * The current Studio-only UI text scale (`ReplicatedStorage` `UiTextScale`), re-read on attribute change so a
 * harness that sets it before loading a story sees it on the first render. Outside Studio, or when unset or not a
 * positive number, `1`.
 *
 * @returns The UI text scale.
 */
export function useUiTextScale(): number {
	const [scale, setScale] = React.useState<number>(readUiTextScale);
	React.useEffect(() => {
		if (!RunService.IsStudio()) {
			return undefined;
		}
		const connection = ReplicatedStorage.GetAttributeChangedSignal(TEXT_SCALE_ATTRIBUTE).Connect(() => {
			setScale(readUiTextScale());
		});
		return () => {
			connection.Disconnect();
		};
	}, []);
	return scale;
}
