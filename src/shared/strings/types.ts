/**
 * The named arguments a template needs, read from its text at compile time:
 * `"Hello {name}, you have {coins} coins"` becomes `{ name: string } & { coins: string }`. A parameter with a numeric
 * specifier (`int`, `fixed` or `num`) takes a number, any other a string. A template with no parameter becomes
 * `unknown`.
 */
export type ParamsOf<T extends string> = T extends `${string}{${infer Body}}${infer Rest}`
	? (Body extends `${infer Name}:${infer Spec}`
			? Record<Name, Spec extends "int" | "fixed" | "num" ? number : string>
			: Record<Body, string>) &
			ParamsOf<Rest>
	: unknown;
