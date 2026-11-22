// @ts-check
import eslint from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import prettierConfig from "eslint-config-prettier/flat";
import jsdoc from "eslint-plugin-jsdoc";
import reactHooks from "eslint-plugin-react-hooks";
import roblox from "eslint-plugin-roblox-ts";
import tseslint from "typescript-eslint";

const LETTER = "[value=/\\p{L}/u]";
const TEMPLATE_LETTER = "[value.cooked=/\\p{L}/u]";
// Props of our components that hold player-facing text (React props use these lower-case names).
const TEXT_PROPS =
	/^(text|label|title|caption|subtitle|status|statusText|hint|badge|heading|message|body|description|placeholder|tooltip|detail|armedLabel|displayName|value)$/
		.source;
// Text properties of Roblox instances (also the JSX props of lower-case elements such as `<textlabel Text=...>`).
const TEXT_PROPERTIES = /^(Text|PlaceholderText|ActionText|ObjectText|ToolTip)$/.source;
// Fields of object literals (tab, row, and banner definitions) that hold player-facing text.
const TEXT_FIELDS =
	/^(text|label|title|caption|subtitle|message|body|heading|tooltip|placeholder|actionText|objectText)$/.source;

/**
 * Selectors of the localization guard: where a literal with a letter may not appear.
 *
 * @returns Pairs of an ESLint selector and the place it guards.
 */
function localizationGuardSelectors() {
	const out = [];
	for (const [names, where] of [
		[TEXT_PROPS, "a text prop (text, label, title, value, ... )"],
		[TEXT_PROPERTIES, "a text property"],
	]) {
		const attribute = `JSXAttribute[name.name=/${names}/]`;
		const value = `${attribute} > JSXExpressionContainer`;
		const choice = ":matches(ConditionalExpression, LogicalExpression)";
		out.push(
			[`${attribute} > Literal${LETTER}`, where],
			[`${value} > Literal${LETTER}`, where],
			[`${value} > TemplateLiteral > TemplateElement${TEMPLATE_LETTER}`, where],
			[`${value} > BinaryExpression[operator='+'] > Literal${LETTER}`, where],
			[`${value} > ${choice} > Literal${LETTER}`, where],
			[`${value} > ${choice} > TemplateLiteral > TemplateElement${TEMPLATE_LETTER}`, where],
		);
	}
	const assignment = `AssignmentExpression[left.type='MemberExpression'][left.property.name=/${TEXT_PROPERTIES}/]`;
	out.push(
		[`${assignment} > Literal${LETTER}`, "a text property"],
		[`${assignment} > TemplateLiteral > TemplateElement${TEMPLATE_LETTER}`, "a text property"],
		[`${assignment} > BinaryExpression[operator='+'] > Literal${LETTER}`, "a text property"],
		[`${assignment} > :matches(ConditionalExpression, LogicalExpression) > Literal${LETTER}`, "a text property"],
	);
	const field = `Property[key.name=/${TEXT_FIELDS}/]`;
	out.push(
		[`${field} > Literal${LETTER}`, "a text field of an object"],
		[`${field} > TemplateLiteral > TemplateElement${TEMPLATE_LETTER}`, "a text field of an object"],
		[`${field} > BinaryExpression[operator='+'] > Literal${LETTER}`, "a text field of an object"],
		[`${field} > ConditionalExpression > Literal${LETTER}`, "a text field of an object"],
	);
	return out;
}

export default defineConfig([
	globalIgnores([
		"out/",
		"include/",
		"build/",
		"generated-docs/",
		"node_modules/",
		"src/shared/assets/",
		"roblox-creator-docs/",
	]),

	// Game code: type-aware rules plus the roblox-ts rules.
	{
		files: ["src/**/*.ts", "src/**/*.tsx"],
		extends: [
			eslint.configs.recommended,
			tseslint.configs.strictTypeChecked,
			tseslint.configs.stylisticTypeChecked,
			roblox.configs.recommended,
			jsdoc.configs["flat/recommended-typescript-error"],
		],
		languageOptions: {
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
			},
		},
		plugins: { "react-hooks": reactHooks },
		rules: {
			// Hooks run in a fixed order with complete dependency lists.
			"react-hooks/rules-of-hooks": "error",
			"react-hooks/exhaustive-deps": "error",
			// Allow `while (true)` game loops.
			"@typescript-eslint/no-unnecessary-condition": ["error", { allowConstantLoopConditions: true }],
			"@typescript-eslint/consistent-type-imports": "error",
			"@typescript-eslint/explicit-module-boundary-types": "error",
			"@typescript-eslint/switch-exhaustiveness-check": "error",
			// Only exported APIs need doc comments; tests and entry points do not.
			"jsdoc/require-jsdoc": ["error", { publicOnly: true }],
			// TSDoc style: one blank line between the description and the tags.
			"jsdoc/tag-lines": ["error", "any", { startLines: 1 }],
		},
	},

	// Localization guard: player-facing text goes through a string key (docs/localization.md). A string or template
	// literal with a letter may not go into a text prop, a text property, or a text field of an object literal.
	// Stories, specs, and src/shared/strings/ are exempt; verbatim text takes a disable comment with a reason.
	// The guard requires `-- <reason>` on every eslint-disable for no-restricted-syntax: a bare disable without
	// a reason is not acceptable. (Enforcement is by review for now — no comments-lint plugin is installed; do
	// not hand-roll a parser for it.)
	{
		files: ["src/**/*.ts", "src/**/*.tsx"],
		ignores: ["**/*.story.tsx", "**/__tests__/**", "src/shared/strings/**"],
		rules: {
			"no-restricted-syntax": [
				"error",
				...localizationGuardSelectors().map(([selector, where]) => ({
					selector,
					message: `Player-facing text goes through a key, not a literal in ${where}: use textKey/loc()/t() (see docs/localization.md).`,
				})),
			],
		},
	},

	// Test files describe behavior through test names, not doc comments.
	{
		files: ["src/**/__tests__/**", "src/**/jest.config.ts"],
		rules: {
			"jsdoc/require-jsdoc": "off",
			"@typescript-eslint/explicit-module-boundary-types": "off",
		},
	},

	// Node tooling in tools/: the same type-aware rules as the game code, checked
	// against tools/tsconfig.json.
	{
		files: ["tools/**/*.ts"],
		extends: [
			eslint.configs.recommended,
			tseslint.configs.strictTypeChecked,
			tseslint.configs.stylisticTypeChecked,
		],
		languageOptions: {
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
			},
		},
		rules: {
			"@typescript-eslint/consistent-type-imports": "error",
			"@typescript-eslint/explicit-module-boundary-types": "error",
			"@typescript-eslint/switch-exhaustiveness-check": "error",
		},
	},

	// node:test's describe and it return promises that the test runner awaits.
	{
		files: ["tools/**/*.test.ts"],
		rules: { "@typescript-eslint/no-floating-promises": "off" },
	},

	// Tooling config files run in Node.
	{
		files: ["*.mjs", "*.js"],
		extends: [eslint.configs.recommended],
	},

	prettierConfig,
]);
