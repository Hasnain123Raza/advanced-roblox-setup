import { describe, expect, it } from "@rbxts/jest-globals";

import type { ArgsTuple, NestedArgsTuple, PlainKey, StringArgs, StringKey } from "../index";
import type { LocText } from "../localized";
import { loc } from "../localized";
import { t } from "../translate";

// roblox-ts forbids `@ts-expect-error`, so the bad calls are proved at the type level: each entry of `PROOFS` must be
// `true`, or `npm run typecheck` fails on the assignment below.
type Accepts<K extends StringKey, V> = [V] extends [StringArgs<K>] ? true : false;
type Not<T extends boolean> = T extends true ? false : true;
type NestedAccepts<K extends StringKey, V> =
	NestedArgsTuple<K, LocText> extends [args: infer A] ? ([V] extends [A] ? true : false) : false;
type IsPlain<K extends StringKey> = K extends PlainKey ? true : false;
type IsKey<K extends string> = K extends StringKey ? true : false;
type Proofs = [
	Accepts<"Example_Count_Other", { count: number }>,
	Not<Accepts<"Example_Count_Other", { count: string }>>,
	Not<Accepts<"Example_Count_Other", { other: number }>>,
	Not<Accepts<"Example_Greeting", { name: number; coins: string }>>,
	Not<IsKey<"Example_Missing">>,
	IsKey<"Example_Probe">,
	ArgsTuple<"Example_Probe"> extends [] ? true : false,
	ArgsTuple<"Example_Count_Other"> extends [args: unknown] ? true : false,
	NestedArgsTuple<"Example_Greeting", LocText> extends [
		args: { readonly name: string | LocText; readonly coins: string | LocText },
	]
		? true
		: false,
	Not<NestedAccepts<"Example_Greeting", { name: LocText }>>,
	NestedAccepts<"Example_Greeting", { name: LocText; coins: string }>,
	Not<IsPlain<"Example_Count_Other">>,
	IsPlain<"Example_Probe">,
];
const PROOFS: Proofs = [true, true, true, true, true, true, true, true, true, true, true, true, true];

describe("typed keys", () => {
	it("is proved at compile time", () => {
		expect(PROOFS.size()).toBe(13);
	});

	it("accepts correct calls", () => {
		expect(t(undefined, "Example_Probe")).toBe("Localization probe");
		expect(t(undefined, "Example_Count_Other", { count: 2 })).toBe("2 items");
		expect(loc("Example_Greeting", { name: "Ann", coins: "4" }).key).toBe("Example_Greeting");
	});
});
