import React from "@rbxts/react";
import { LocalizationService, Players, ReplicatedStorage, RunService } from "@rbxts/services";

import { createLogger } from "shared/log";
import { type StringKey } from "shared/strings";
import { type FormatArgs } from "shared/strings/template";
import { pseudoOf, translateLoose, type TranslatorLike } from "shared/strings/translate";

import { TEST_LOCALE_ATTRIBUTE } from "./useTestSettings";

const log = createLogger("Localization");

let translator: Translator | undefined;
let version = 0;
let started = false;
let loadStarted = false;
const listeners = new Set<() => void>();

function bump(): void {
	version += 1;
	for (const listener of [...listeners]) {
		listener();
	}
}

function asTranslatorLike(loaded: Translator): TranslatorLike {
	return {
		LocaleId: loaded.LocaleId,
		FormatByKey(key: string, args?: object): string {
			return loaded.FormatByKey(key, args ?? {});
		},
	};
}

function loadTranslator(): void {
	if (loadStarted) {
		return;
	}
	loadStarted = true;
	const forced = RunService.IsStudio() ? ReplicatedStorage.GetAttribute(TEST_LOCALE_ATTRIBUTE) : undefined;
	if (typeIs(forced, "string") && forced !== "") {
		if (forced === "pseudo") {
			return;
		}
		const [ok, loaded] = pcall(() => LocalizationService.GetTranslatorForLocaleAsync(forced));
		if (ok) {
			translator = loaded;
			bump();
			log.debug("translator loaded", { locale: loaded.LocaleId });
		} else {
			log.info("translator unavailable, showing English for this session");
		}
		return;
	}
	if (!RunService.IsRunning()) {
		// Edit mode: no player to translate for. Stories render English (or pseudo); a Play load re-runs this.
		loadStarted = false;
		return;
	}
	const localPlayer = Players.LocalPlayer;
	const [ok, loaded] = pcall(() => LocalizationService.GetTranslatorForPlayerAsync(localPlayer));
	if (ok) {
		translator = loaded;
		bump();
		log.debug("translator loaded", { locale: loaded.LocaleId });
	} else {
		log.info("translator unavailable, showing English for this session");
	}
}

function reloadTranslator(): void {
	loadStarted = false;
	task.spawn(loadTranslator);
}

/**
 * Starts localization for this client: loads the translator in the background (the UI paints in English at once
 * and re-renders when it arrives) and, in Studio, reloads it when `TestLocale` changes. Idempotent; call once, first
 * in the client entry point. A missing or unpublished translation table falls back to English with a debug line
 * only, never a warning.
 */
export function startLocalization(): void {
	if (started) {
		return;
	}
	started = true;
	if (RunService.IsStudio()) {
		ReplicatedStorage.GetAttributeChangedSignal(TEST_LOCALE_ATTRIBUTE).Connect(() => {
			reloadTranslator();
		});
	}
	reloadTranslator();
}

/**
 * A number that changes whenever the translator loads or changes; hooks key re-renders on it.
 *
 * @returns The current localization version.
 */
export function useLocaleVersion(): number {
	const [current, setCurrent] = React.useState<number>(() => version);
	React.useEffect(() => {
		const listener = (): void => {
			setCurrent(version);
		};
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	}, []);
	return current;
}

/**
 * The current translator, re-rendering subscribers when it loads or changes.
 *
 * @returns The translator as a `TranslatorLike`, or `undefined` when none has loaded.
 */
export function useTranslator(): TranslatorLike | undefined {
	useLocaleVersion();
	return translator === undefined ? undefined : asTranslatorLike(translator);
}

/**
 * Formats a key: pseudo-locale text when `TestLocale` is `pseudo` in Studio, otherwise the loaded translator's
 * text via `translateLoose`, falling back to English (with a debug line) when there is no translator or no row.
 * No invented translations: an unpublished place has no cloud table, so the fallback is the documented behavior.
 *
 * @param key - String key.
 * @param args - Values by parameter name.
 * @returns The text to show.
 */
export function translateKey(key: StringKey, args?: FormatArgs): string {
	if (RunService.IsStudio() && ReplicatedStorage.GetAttribute(TEST_LOCALE_ATTRIBUTE) === "pseudo") {
		return pseudoOf(key, args);
	}
	return translateLoose(translator === undefined ? undefined : asTranslatorLike(translator), key, args, (failed) => {
		const forced = ReplicatedStorage.GetAttribute(TEST_LOCALE_ATTRIBUTE);
		log.debug("no translation, showing English", {
			key: failed,
			locale: typeIs(forced, "string") ? forced : translator?.LocaleId,
		});
	});
}

// A module loaded fresh by a Studio story harness never calls `startLocalization`, so load here when a real test
// locale is already set, so a Play story in that locale re-renders when the translator arrives.
if (RunService.IsStudio() && typeIs(ReplicatedStorage.GetAttribute(TEST_LOCALE_ATTRIBUTE), "string")) {
	task.spawn(loadTranslator);
}
