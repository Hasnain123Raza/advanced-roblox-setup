// The parts of the Studio command line (tools/studio.ts) and its MCP client
// (tools/studio-mcp.ts) that need neither Windows nor Studio, so they run, and
// are tested, anywhere: arguments, Studio MCP replies, and which window a
// command talks to. See AGENTS.md, "Roblox Studio MCP".
import { type JsonRecord, isRecord, unknownArray } from "./agent-core.ts";

/** The data models `execute_luau` runs in: Edit, and in Play the Client and the Server. */
export type DataModel = "Edit" | "Client" | "Server";

const DATA_MODELS: readonly DataModel[] = ["Edit", "Client", "Server"];

/** A Studio window, as `list_roblox_studios` reports it. */
export interface StudioWindow {
	id: string;
	name?: string;
	file?: string;
}

/** An image a tool returned inline, base64-encoded. */
interface ToolImage {
	data: string;
	mimeType: string;
}

/** What a tool call returned: its text parts, one per line, and its images. */
export interface ToolContent {
	text: string;
	images: ToolImage[];
}

/** Parses the text `list_roblox_studios` returns. */
export function parseStudios(text: string): StudioWindow[] {
	const value: unknown = JSON.parse(text);
	const studios: StudioWindow[] = [];
	for (const item of unknownArray(isRecord(value) ? value.studios : undefined)) {
		if (!isRecord(item) || typeof item.id !== "string") continue;
		studios.push({
			id: item.id,
			name: typeof item.name === "string" ? item.name : undefined,
			file: typeof item.file === "string" ? item.file : undefined,
		});
	}
	return studios;
}

/** Splits the result of a `tools/call` into its text and its inline images. */
export function toolContent(result: JsonRecord): ToolContent {
	const texts: string[] = [];
	const images: ToolImage[] = [];
	for (const part of unknownArray(result.content)) {
		if (!isRecord(part)) continue;
		if (typeof part.text === "string") texts.push(part.text);
		if (part.type === "image" && typeof part.data === "string") {
			images.push({ data: part.data, mimeType: typeof part.mimeType === "string" ? part.mimeType : "image/png" });
		}
	}
	return { text: texts.join("\n"), images };
}

/** The file extension for an image's MIME type. */
export function imageExtension(mimeType: string): string {
	if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "jpg";
	if (mimeType.includes("webp")) return "webp";
	return "png";
}

/** Reads a data model name, case-insensitively; Edit when omitted. */
export function parseDataModel(value: string | undefined): DataModel {
	if (value === undefined) return "Edit";
	const found = DATA_MODELS.find((model) => model.toLowerCase() === value.toLowerCase());
	if (found === undefined) throw new Error(`the data model must be Edit, Client, or Server, got '${value}'`);
	return found;
}

/** Parses a JSON object of tool arguments; `{}` when omitted. */
export function parseToolArguments(json: string | undefined): JsonRecord {
	if (json === undefined) return {};
	let value: unknown;
	try {
		value = JSON.parse(json);
	} catch {
		throw new Error(`tool arguments must be a JSON object, got '${json}'`);
	}
	if (!isRecord(value)) throw new Error(`tool arguments must be a JSON object, got '${json}'`);
	return value;
}

export interface StudioArgs {
	positional: string[];
	/** `--agent <name>`: the window of that parallel agent. */
	agent?: string;
	/** `--studio <id>`: a window by its `studio_id`. */
	studio?: string;
}

/** Splits the command line into positional arguments and the window to talk to. */
export function parseStudioArgs(argv: readonly string[]): StudioArgs {
	const args: StudioArgs = { positional: [] };
	const queue = [...argv];
	for (let arg = queue.shift(); arg !== undefined; arg = queue.shift()) {
		if (arg === "--agent" || arg === "--studio") {
			const value = queue.shift();
			if (value === undefined || value.startsWith("--")) throw new Error(`${arg} needs a value`);
			if (arg === "--agent") args.agent = value;
			else args.studio = value;
		} else if (arg.startsWith("--")) {
			throw new Error(`unknown option ${arg}`);
		} else {
			args.positional.push(arg);
		}
	}
	if (args.agent !== undefined && args.studio !== undefined) throw new Error("pass --agent or --studio, not both");
	return args;
}

/** One line per window: its id, then its name and place file when known. */
export function formatStudios(open: readonly StudioWindow[]): string {
	if (open.length === 0) return "no Studio windows in the Studio MCP";
	return open.map((window) => [window.id, window.name ?? "-", window.file ?? "-"].join("  ")).join("\n");
}

/**
 * Picks the window a command talks to from the open ones: `wanted` (an id),
 * or with no `wanted` the only open window. `undefined` while that window is
 * not in the list yet: a fresh MCP connection lists no window for a moment, so
 * the caller asks again. Throws when there is no telling which window is meant.
 */
export function pickStudio(open: readonly StudioWindow[], wanted: string | undefined): string | undefined {
	if (wanted !== undefined) return open.some((window) => window.id === wanted) ? wanted : undefined;
	const [only, ...others] = open;
	if (only !== undefined && others.length === 0) return only.id;
	if (only !== undefined) {
		throw new Error(
			`${String(open.length)} Studio windows are open; pick one with --studio <id> or --agent <name>:\n${formatStudios(open)}`,
		);
	}
	return undefined;
}
