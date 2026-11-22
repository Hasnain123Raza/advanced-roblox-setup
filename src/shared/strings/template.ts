/**
 * The values a template's parameters take: strings and numbers only (they are what the cloud table accepts).
 */
export type FormatArgs = Readonly<Record<string, string | number>>;

/**
 * A parameter of a template: `{name}` or `{name:spec}`.
 */
export interface TemplateParam {
	/** Parameter name, `[A-Za-z][A-Za-z0-9_]*`. */
	readonly name: string;
	/** Format specifier after the colon, or `""` for none. */
	readonly spec: string;
}

/**
 * A piece of a parsed template: literal text, or a parameter.
 */
export type TemplatePart = string | TemplateParam;

/** Specifiers the cloud table's `Translator:FormatByKey` understands and this project allows. */
const ALLOWED_SPECS: ReadonlySet<string> = new Set(["", "int", "fixed", "num"]);

/** Specifiers whose argument is a number. */
const NUMBER_SPECS: ReadonlySet<string> = new Set(["int", "fixed", "num"]);

function isNameStart(char: string): boolean {
	return string.match(char, "^[A-Za-z]$")[0] !== undefined;
}

function isNameBody(body: string): boolean {
	return string.match(body, "^[A-Za-z][A-Za-z0-9_]*$")[0] !== undefined;
}

/**
 * Whether a specifier is one this project allows in templates (none, `int`, `fixed`, `num`).
 *
 * @param spec - The text after the colon, or `""`.
 * @returns True when allowed.
 */
function isAllowedSpec(spec: string): boolean {
	return ALLOWED_SPECS.has(spec);
}

/**
 * Whether a specifier takes a number argument rather than a string.
 *
 * @param spec - The text after the colon, or `""`.
 * @returns True for `int`, `fixed` and `num`.
 */
function isNumberSpec(spec: string): boolean {
	return NUMBER_SPECS.has(spec);
}

/**
 * Splits a template into literal text and parameters in a single pass (no replacement strings, so a `%` in English
 * text such as `100%` is left alone). Text that is not a well-formed `{name}` / `{name:spec}` is kept literally.
 *
 * @param template - English template, e.g. `"Lap {lap:int}/{laps:int}"`.
 * @returns The parts in order; adjacent literals are merged.
 */
export function parseTemplate(template: string): readonly TemplatePart[] {
	const parts: TemplatePart[] = [];
	let literal = "";
	let index = 1;
	const length = template.size();
	while (index <= length) {
		const char = template.sub(index, index);
		if (char === "{") {
			const close = template.find("}", index + 1, true)[0];
			if (close !== undefined) {
				const body = template.sub(index + 1, close - 1);
				const colon = body.find(":", 1, true)[0];
				const name = colon === undefined ? body : body.sub(1, colon - 1);
				const spec = colon === undefined ? "" : body.sub(colon + 1);
				if (isNameBody(name) && isNameStart(name.sub(1, 1))) {
					if (literal !== "") {
						parts.push(literal);
						literal = "";
					}
					parts.push({ name, spec });
					index = close + 1;
					continue;
				}
			}
		}
		literal += char;
		index += 1;
	}
	if (literal !== "") {
		parts.push(literal);
	}
	return parts;
}

/**
 * Lists the parameters of a template, in order of first appearance.
 *
 * @param template - English template.
 * @returns One entry per use of a parameter (a name used twice appears twice).
 */
export function paramsOfTemplate(template: string): readonly TemplateParam[] {
	const params: TemplateParam[] = [];
	for (const part of parseTemplate(template)) {
		if (!typeIs(part, "string")) {
			params.push(part);
		}
	}
	return params;
}

/**
 * Reports problems with a template: unbalanced or malformed braces, bad names, unknown specifiers, or one name used
 * with two different specifiers.
 *
 * @param template - English template.
 * @returns Human-readable problems; empty when the template is valid.
 */
export function validateTemplate(template: string): readonly string[] {
	const problems: string[] = [];
	// After parsing, any brace left in literal text is a malformed or unbalanced parameter.
	for (const part of parseTemplate(template)) {
		if (typeIs(part, "string")) {
			if (part.find("{", 1, true)[0] !== undefined || part.find("}", 1, true)[0] !== undefined) {
				problems.push(`stray brace in "${part}"`);
			}
		} else if (!isAllowedSpec(part.spec)) {
			problems.push(`unknown specifier "${part.spec}" for {${part.name}}`);
		}
	}
	const specOf = new Map<string, string>();
	for (const param of paramsOfTemplate(template)) {
		const seen = specOf.get(param.name);
		if (seen !== undefined && seen !== param.spec) {
			problems.push(`{${param.name}} is used with two specifiers`);
		}
		specOf.set(param.name, param.spec);
	}
	// Roblox: an entry with several parameters takes all strings or all numbers (translate-dynamic-content.md).
	const kinds = new Set<boolean>();
	for (const [, spec] of specOf) {
		kinds.add(isNumberSpec(spec));
	}
	if (specOf.size() > 1 && kinds.size() > 1) {
		problems.push("mixes text and number parameters (use all text or all numeric specifiers)");
	}
	return problems;
}

function groupThousands(digits: string): string {
	let out = "";
	const length = digits.size();
	for (let index = 1; index <= length; index++) {
		out += digits.sub(index, index);
		const remaining = length - index;
		if (remaining > 0 && remaining % 3 === 0) {
			out += ",";
		}
	}
	return out;
}

function toNumber(value: string | number): number | undefined {
	return typeIs(value, "number") ? value : tonumber(value);
}

/**
 * Formats one value the way the cloud table would for a specifier: `int` rounds and has no separators, `fixed` has two
 * decimals, `num` has two decimals and thousands separators, and no specifier inserts the value as is.
 *
 * @param value - The argument.
 * @param spec - The specifier, or `""`.
 * @returns The text to insert.
 */
export function formatValue(value: string | number, spec: string): string {
	if (spec === "int") {
		const amount = toNumber(value);
		if (amount === undefined) {
			return tostring(value);
		}
		const rounded = math.floor(math.abs(amount) + 0.5);
		return (amount < 0 && rounded !== 0 ? "-" : "") + string.format("%d", rounded);
	}
	if (spec === "fixed" || spec === "num") {
		const amount = toNumber(value);
		if (amount === undefined) {
			return tostring(value);
		}
		const text = string.format("%.2f", math.abs(amount));
		const sign = amount < 0 ? "-" : "";
		if (spec === "fixed") {
			return sign + text;
		}
		const dot = text.find(".", 1, true)[0] ?? text.size() + 1;
		return sign + groupThousands(text.sub(1, dot - 1)) + text.sub(dot);
	}
	return tostring(value);
}

/**
 * The English fallback formatter: fills a template's parameters with the values. A missing value renders as the empty
 * string (the types and tests prevent it; text must never come up as `{lap}`).
 *
 * @param template - English template.
 * @param args - Values by parameter name.
 * @returns The finished English text.
 */
export function formatTemplate(template: string, args?: FormatArgs): string {
	let out = "";
	for (const part of parseTemplate(template)) {
		if (typeIs(part, "string")) {
			out += part;
		} else {
			const value = args?.[part.name];
			out += value === undefined ? "" : formatValue(value, part.spec);
		}
	}
	return out;
}

const PSEUDO_LOWER = [
	0x430, 0x431, 0x441, 0x434, 0x435, 0x444, 0x433, 0x445, 0x438, 0x439, 0x43a, 0x43b, 0x43c, 0x43d, 0x43e, 0x440,
	0x447, 0x44f, 0x437, 0x442, 0x446, 0x432, 0x448, 0x445, 0x443, 0x436,
];
const PSEUDO_FILLER = 0x44b;
const CODE_A = 97;
const CODE_UPPER_A = 65;
const CODE_Z = 122;
const CODE_UPPER_Z = 90;
const UPPER_OFFSET = 0x20;

/**
 * Turns English literal text into pseudo-locale text: Latin letters become Cyrillic look-alike letters, and a filler
 * letter is added after every 2nd or 3rd letter of a word so the text grows about 40% (a stress test, not a
 * translation). Digits, punctuation, whitespace, and non-ASCII bytes pass through unchanged, and the result contains
 * no Latin letters, so applying it twice is a fixed point.
 *
 * @param text - English text without parameters.
 * @returns Pseudo-locale text.
 */
export function pseudoText(text: string): string {
	let out = "";
	let run = 0;
	let threshold = 2;
	const length = text.size();
	for (let index = 1; index <= length; index++) {
		const code = text.byte(index)[0];
		const lower = code !== undefined && code >= CODE_A && code <= CODE_Z;
		const upper = code !== undefined && code >= CODE_UPPER_A && code <= CODE_UPPER_Z;
		if (code !== undefined && (lower || upper)) {
			const mapped = PSEUDO_LOWER[(lower ? code - CODE_A : code - CODE_UPPER_A) + 0] ?? PSEUDO_FILLER;
			out += utf8.char(upper ? mapped - UPPER_OFFSET : mapped);
			run += 1;
			if (run === threshold) {
				out += utf8.char(PSEUDO_FILLER);
				run = 0;
				threshold = threshold === 2 ? 3 : 2;
			}
		} else {
			out += text.sub(index, index);
			run = 0;
		}
	}
	return out;
}

/**
 * The pseudo-locale version of {@link formatTemplate}: literal text is pseudo-transformed, parameter values are
 * inserted unchanged, so numbers, punctuation, and `{param}` values keep their form.
 *
 * @param template - English template.
 * @param args - Values by parameter name.
 * @returns The pseudo-locale text.
 */
export function formatPseudo(template: string, args?: FormatArgs): string {
	let out = "";
	for (const part of parseTemplate(template)) {
		if (typeIs(part, "string")) {
			out += pseudoText(part);
		} else {
			const value = args?.[part.name];
			out += value === undefined ? "" : formatValue(value, part.spec);
		}
	}
	return out;
}

/**
 * Builds the table `Translator:FormatByKey` takes from the English template's parameter list: numeric specifiers pass
 * numbers, every other parameter a string. Passing only the English parameters is right because translations keep the
 * same parameter set.
 *
 * @param template - English template.
 * @param args - Values by parameter name.
 * @returns The argument table for `FormatByKey`.
 */
export function toTranslatorArgs(template: string, args?: FormatArgs): Record<string, string | number> {
	const out: Record<string, string | number> = {};
	for (const param of paramsOfTemplate(template)) {
		const value = args?.[param.name];
		if (value !== undefined) {
			if (isNumberSpec(param.spec)) {
				out[param.name] = toNumber(value) ?? 0;
			} else {
				out[param.name] = tostring(value);
			}
		}
	}
	return out;
}
