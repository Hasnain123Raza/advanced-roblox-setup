// Roblox Studio from a shell, through its MCP server: the tools a Claude
// session's Studio MCP gives, for scripts, and for sessions without that
// connection. See AGENTS.md, "Roblox Studio MCP".
//
//   node tools/studio.ts list                                    open Studio windows
//   node tools/studio.ts tools                                   the MCP's tools and their arguments
//   node tools/studio.ts luau <file.luau | -> [Edit|Client|Server]   run Luau, print the result
//   node tools/studio.ts capture <out.png> [json]                screen_capture (capture_id filled in), saved to a file
//   node tools/studio.ts call <tool> [json] [image prefix]       any tool; images saved as <prefix>-N.<ext>
//
// Every command but `list` and `tools` talks to one window, and fills in its
// `studio_id`: `--studio <id>`, `--agent <name>` (that agent's window, from
// its build/agent.json), in an agent worktree that agent's window, and
// otherwise the only open window.
//
// WSL + Windows only, like tools/agent.ts.
import fs from "node:fs";
import path from "node:path";
import { agentLayout, agentPaths, errorMessage, isDirectory, readState } from "./agent-core.ts";
import {
	type StudioArgs,
	formatStudios,
	imageExtension,
	parseDataModel,
	parseStudioArgs,
	parseToolArguments,
	pickStudio,
} from "./studio-core.ts";
import { type StudioMcp, withMcp } from "./studio-mcp.ts";

const TOOL_ROOT = path.resolve(import.meta.dirname, "..");
// A fresh MCP connection lists no window for a moment; a window that is still
// starting takes longer.
const WINDOW_WAIT_MS = 60_000;
const LIST_WAIT_MS = 10_000;
const POLL_MS = 1500;

const USAGE = `usage: studio.ts <command> [arguments] [--studio <id> | --agent <name>]
  list                                     open Studio windows
  tools                                    the Studio MCP's tools and their arguments
  luau <file.luau | -> [Edit|Client|Server]  run Luau (- reads standard input)
  capture <out.png> [json]                 screen_capture, saved to a file
  call <tool> [json] [image prefix]        any tool; studio_id is filled in`;

function fail(message: string): never {
	console.error(`[studio] error: ${message}`);
	process.exit(1);
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The `studio_id` the command asked for, if any: by id, by agent, or this worktree's agent. */
function wantedStudio(args: StudioArgs): string | undefined {
	if (args.studio !== undefined) return args.studio;
	if (args.agent !== undefined) {
		const studioId = readState(agentPaths(agentLayout(TOOL_ROOT, isDirectory), args.agent).state).studioId;
		if (studioId === undefined) throw new Error(`agent '${args.agent}' has no Studio; see 'npm run agent:status'`);
		return studioId;
	}
	return readState(path.join(TOOL_ROOT, "build", "agent.json")).studioId;
}

/** Waits until the window the command talks to is in the MCP, and returns its id. */
async function resolveStudio(mcp: StudioMcp, wanted: string | undefined): Promise<string> {
	const deadline = Date.now() + WINDOW_WAIT_MS;
	for (;;) {
		const open = await mcp.studios();
		const id = pickStudio(open, wanted);
		if (id !== undefined) return id;
		if (Date.now() > deadline) {
			throw new Error(
				`${wanted === undefined ? "no Studio window" : `Studio ${wanted} is not`} in the Studio MCP after ${String(WINDOW_WAIT_MS / 1000)} s. Open windows:\n${formatStudios(open)}`,
			);
		}
		await sleep(POLL_MS);
	}
}

/** Writes base64 image data to a file and says so. */
function saveImage(file: string, data: string): void {
	fs.writeFileSync(file, Buffer.from(data, "base64"));
	console.log(`saved ${file}`);
}

async function list(mcp: StudioMcp): Promise<void> {
	const deadline = Date.now() + LIST_WAIT_MS;
	let open = await mcp.studios();
	while (open.length === 0 && Date.now() < deadline) {
		await sleep(POLL_MS);
		open = await mcp.studios();
	}
	console.log(formatStudios(open));
}

async function tools(mcp: StudioMcp): Promise<void> {
	for (const tool of await mcp.tools()) {
		const name = typeof tool.name === "string" ? tool.name : "?";
		const description = typeof tool.description === "string" ? tool.description : "";
		console.log(`## ${name}\n${description}\n${JSON.stringify(tool.inputSchema)}\n`);
	}
}

async function runCommand(mcp: StudioMcp, args: StudioArgs): Promise<void> {
	const [command, ...rest] = args.positional;
	switch (command ?? "") {
		case "list":
			await list(mcp);
			return;
		case "tools":
			await tools(mcp);
			return;
		case "luau": {
			const [file, dataModel] = rest;
			if (file === undefined) throw new Error("luau needs a .luau file, or - for standard input");
			const code = fs.readFileSync(file === "-" ? 0 : file, "utf8");
			const model = parseDataModel(dataModel);
			console.log(await mcp.luau(await resolveStudio(mcp, wantedStudio(args)), code, model));
			return;
		}
		case "capture": {
			const [out, json] = rest;
			if (out === undefined) throw new Error("capture needs an output file");
			const toolArgs = parseToolArguments(json);
			toolArgs.studio_id ??= await resolveStudio(mcp, wantedStudio(args));
			// Required by the tool; the image comes back inline either way.
			toolArgs.capture_id ??= `capture-${String(Date.now())}`;
			const { text, images } = await mcp.callContent("screen_capture", toolArgs);
			const [image] = images;
			if (image === undefined) throw new Error(`screen_capture returned no image${text ? `: ${text}` : ""}`);
			saveImage(out, image.data);
			if (text) console.log(text);
			return;
		}
		case "call": {
			const [tool, json, prefix = "studio-image"] = rest;
			if (tool === undefined) throw new Error("call needs a tool name; 'tools' lists them");
			const toolArgs = parseToolArguments(json);
			// Every tool but the window list works on one window.
			if (tool !== "list_roblox_studios") toolArgs.studio_id ??= await resolveStudio(mcp, wantedStudio(args));
			const { text, images } = await mcp.callContent(tool, toolArgs);
			if (text) console.log(text);
			images.forEach((image, index) => {
				saveImage(`${prefix}-${String(index)}.${imageExtension(image.mimeType)}`, image.data);
			});
			return;
		}
		default:
			throw new Error(USAGE);
	}
}

let args: StudioArgs;
try {
	args = parseStudioArgs(process.argv.slice(2));
} catch (error) {
	fail(`${errorMessage(error)}\n${USAGE}`);
}
try {
	await withMcp((mcp) => runCommand(mcp, args));
} catch (error) {
	fail(errorMessage(error));
}
process.exit(0);
