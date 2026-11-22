// A minimal MCP client for Roblox Studio's built-in MCP server, through the
// bridge Studio installs (%LOCALAPPDATA%\Roblox\mcp.bat), as a Claude
// session's own connection works. Windows (WSL) only.
import { spawn, type ChildProcessByStdio } from "node:child_process";
import fs from "node:fs";
import type { Readable, Writable } from "node:stream";
import { isRecord, unknownArray, windowsProgram, type JsonRecord } from "./agent-core.ts";
import { type DataModel, type StudioWindow, type ToolContent, parseStudios, toolContent } from "./studio-core.ts";

const CALL_TIMEOUT_MS = 120_000;

interface Waiter {
	resolve: (message: JsonRecord) => void;
	reject: (error: Error) => void;
}

export class StudioMcp {
	private readonly child: ChildProcessByStdio<Writable, Readable, null>;
	private buffer = "";
	private readonly pending = new Map<number, Waiter>();
	private nextId = 1;

	constructor() {
		this.child = spawn(
			windowsProgram("cmd.exe", process.env.PATH, fs.existsSync),
			["/c", "%LOCALAPPDATA%\\Roblox\\mcp.bat"],
			{
				cwd: "/mnt/c",
				stdio: ["pipe", "pipe", "ignore"],
			},
		);
		this.child.stdout.on("data", (chunk: Buffer) => {
			this.receive(chunk.toString());
		});
		this.child.on("exit", () => {
			for (const { reject } of this.pending.values()) reject(new Error("Studio MCP bridge exited"));
			this.pending.clear();
		});
	}

	private receive(text: string): void {
		this.buffer += text;
		for (let newline = this.buffer.indexOf("\n"); newline >= 0; newline = this.buffer.indexOf("\n")) {
			const line = this.buffer.slice(0, newline).trim();
			this.buffer = this.buffer.slice(newline + 1);
			let message: unknown;
			try {
				message = JSON.parse(line);
			} catch {
				continue;
			}
			if (!isRecord(message) || typeof message.id !== "number") continue;
			const waiter = this.pending.get(message.id);
			if (waiter) {
				this.pending.delete(message.id);
				waiter.resolve(message);
			}
		}
	}

	private send(message: JsonRecord): void {
		this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
	}

	private request(method: string, params: JsonRecord): Promise<JsonRecord> {
		const id = this.nextId++;
		this.send({ id, method, params });
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(new Error(`Studio MCP ${method} timed out`));
			}, CALL_TIMEOUT_MS);
			this.pending.set(id, {
				resolve: (message) => {
					clearTimeout(timer);
					resolve(message);
				},
				reject: (error) => {
					clearTimeout(timer);
					reject(error);
				},
			});
		});
	}

	async connect(): Promise<this> {
		await this.request("initialize", {
			protocolVersion: "2025-06-18",
			capabilities: {},
			clientInfo: { name: "agent-tool", version: "1.0.0" },
		});
		this.send({ method: "notifications/initialized" });
		return this;
	}

	/** Calls a tool and returns its text and images; throws with the tool's message on an error. */
	async callContent(name: string, args: JsonRecord): Promise<ToolContent> {
		const response = await this.request("tools/call", { name, arguments: args });
		if (isRecord(response.error)) {
			const message = response.error.message;
			throw new Error(`${name}: ${typeof message === "string" ? message : "unknown error"}`);
		}
		const result = isRecord(response.result) ? response.result : {};
		const content = toolContent(result);
		if (result.isError === true) throw new Error(`${name}: ${content.text}`);
		return content;
	}

	/** Calls a tool and returns its text; throws with the tool's message on an error. */
	async call(name: string, args: JsonRecord): Promise<string> {
		return (await this.callContent(name, args)).text;
	}

	/** Lists the tools the Studio MCP offers, with their descriptions and input schemas. */
	async tools(): Promise<JsonRecord[]> {
		const response = await this.request("tools/list", {});
		const result = isRecord(response.result) ? response.result : {};
		return unknownArray(result.tools).filter(isRecord);
	}

	async studios(): Promise<StudioWindow[]> {
		return parseStudios(await this.call("list_roblox_studios", {}));
	}

	/** Runs Luau in one of a Studio's data models (Edit by default) and returns what it printed and returned. */
	luau(studioId: string, code: string, dataModel: DataModel = "Edit"): Promise<string> {
		return this.call("execute_luau", { studio_id: studioId, datamodel_type: dataModel, code });
	}

	close(): void {
		this.child.kill();
	}
}

/** Opens a Studio MCP connection for `action` and closes it afterwards. */
export async function withMcp<T>(action: (mcp: StudioMcp) => Promise<T>): Promise<T> {
	const mcp = await new StudioMcp().connect();
	try {
		return await action(mcp);
	} finally {
		mcp.close();
	}
}
