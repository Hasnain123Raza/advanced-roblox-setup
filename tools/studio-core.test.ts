import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	formatStudios,
	imageExtension,
	parseDataModel,
	parseStudioArgs,
	parseStudios,
	parseToolArguments,
	pickStudio,
	toolContent,
} from "./studio-core.ts";

const LAP = { id: "a1", name: "game-lap-timer.rbxl", file: "game-lap-timer.rbxl" };
const MINE = { id: "b2", name: "My Game" };

describe("parseStudioArgs", () => {
	it("splits positional arguments from the window options", () => {
		assert.deepEqual(parseStudioArgs(["luau", "x.luau", "Server", "--agent", "lap-timer"]), {
			positional: ["luau", "x.luau", "Server"],
			agent: "lap-timer",
		});
		assert.deepEqual(parseStudioArgs(["--studio", "b2", "capture", "out.png"]), {
			positional: ["capture", "out.png"],
			studio: "b2",
		});
	});

	it("rejects unknown options, missing values, and both window options at once", () => {
		assert.throws(() => parseStudioArgs(["list", "--verbose"]), /unknown option --verbose/);
		assert.throws(() => parseStudioArgs(["luau", "--agent"]), /--agent needs a value/);
		assert.throws(() => parseStudioArgs(["--studio", "--agent", "x"]), /--studio needs a value/);
		assert.throws(() => parseStudioArgs(["--studio", "b2", "--agent", "x"]), /not both/);
	});
});

describe("parseDataModel", () => {
	it("defaults to Edit and reads names in any case", () => {
		assert.equal(parseDataModel(undefined), "Edit");
		assert.equal(parseDataModel("server"), "Server");
		assert.equal(parseDataModel("Client"), "Client");
	});

	it("rejects anything else", () => {
		assert.throws(() => parseDataModel("Play"), /Edit, Client, or Server/);
	});
});

describe("parseToolArguments", () => {
	it("reads a JSON object, or nothing as {}", () => {
		assert.deepEqual(parseToolArguments(undefined), {});
		assert.deepEqual(parseToolArguments('{"capture_id":"c1"}'), { capture_id: "c1" });
	});

	it("rejects broken JSON and JSON that is not an object", () => {
		assert.throws(() => parseToolArguments("{"), /JSON object/);
		assert.throws(() => parseToolArguments("[1]"), /JSON object/);
	});
});

describe("Studio MCP replies", () => {
	it("parses the window list, skipping entries without an id", () => {
		const text = JSON.stringify({ studios: [LAP, { name: "no id" }, { id: "b2", name: "My Game", file: 3 }] });
		assert.deepEqual(parseStudios(text), [LAP, { id: "b2", name: "My Game", file: undefined }]);
		assert.deepEqual(parseStudios("{}"), []);
	});

	it("splits a tool result into its text lines and its images", () => {
		const content = toolContent({
			content: [
				{ type: "text", text: "captured" },
				{ type: "image", data: "aGk=", mimeType: "image/jpeg" },
				{ type: "image", data: "aGk=" },
				{ type: "text", text: "second" },
				"junk",
			],
		});
		assert.equal(content.text, "captured\nsecond");
		assert.deepEqual(content.images, [
			{ data: "aGk=", mimeType: "image/jpeg" },
			{ data: "aGk=", mimeType: "image/png" },
		]);
		assert.deepEqual(toolContent({}), { text: "", images: [] });
	});

	it("names image files after their type", () => {
		assert.equal(imageExtension("image/jpeg"), "jpg");
		assert.equal(imageExtension("image/webp"), "webp");
		assert.equal(imageExtension("image/png"), "png");
	});
});

describe("pickStudio", () => {
	it("waits for a wanted window that is not listed yet", () => {
		assert.equal(pickStudio([], "a1"), undefined);
		assert.equal(pickStudio([MINE], "a1"), undefined);
		assert.equal(pickStudio([MINE, LAP], "a1"), "a1");
	});

	it("takes the only open window when none is named, and waits while there is none", () => {
		assert.equal(pickStudio([MINE], undefined), "b2");
		assert.equal(pickStudio([], undefined), undefined);
	});

	it("refuses to guess between several windows", () => {
		assert.throws(() => pickStudio([MINE, LAP], undefined), /2 Studio windows are open[^]*a1 {2}game-lap-timer/);
	});

	it("lists windows one per line", () => {
		assert.equal(formatStudios([LAP, MINE]), "a1  game-lap-timer.rbxl  game-lap-timer.rbxl\nb2  My Game  -");
		assert.equal(formatStudios([]), "no Studio windows in the Studio MCP");
	});
});
