/**
 * English text for the one example area. Import-free on purpose: a key added here is the seed a game copies when it
 * adds its own area.
 */
export const EXAMPLE_STRINGS = {
	Example_Probe: "Localization probe",
	Example_Greeting: "Hello {name}, you have {coins} coins",
	Example_Count_One: "One item",
	Example_Count_Other: "{count:int} items",
	Example_Verbatim: "{text}",
} as const;

/** Where each text appears (the CSV `Example` column). One short line per key. */
export const EXAMPLE_WHERE = {
	Example_Probe: "Developer check of the localization system; never shown to players",
	Example_Greeting:
		"Developer check of the localization system; never shown to players. Values: {name} = player name; {coins} = coin count",
	Example_Count_One: "Count wording for exactly one item, shown beside Example_Count_Other",
	Example_Count_Other: "Count wording for any count other than one. Values: {count} = item count",
	Example_Verbatim:
		"Text with no translation of its own, shown as is: a player name or an id. Leave it untranslated. Values: {text} = the text",
} as const satisfies Record<keyof typeof EXAMPLE_STRINGS, string>;
