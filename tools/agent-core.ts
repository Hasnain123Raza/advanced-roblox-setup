// The parts of the parallel agent tool that need neither Windows nor Studio, so
// they run, and are tested, anywhere: arguments, names and paths, the state
// file, finding an agent's processes, the Studio launch lock, and the sync
// server. tools/agent.ts adds the Windows and Studio side. See AGENTS.md,
// "Parallel agents".
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

/** Agent names: they become a folder, a branch, and part of a place file name. */
export const NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** How long a Studio may take to open its place and show up in the Studio MCP. */
export const STUDIO_TIMEOUT_MS = 180_000;

/** The machine-wide lock file, in the worktrees folder, held while one Studio starts. */
export const LAUNCH_LOCK = ".studio-launch.lock";

/** This tool's entry point, relative to a checkout: how its sync servers are recognized. */
const TOOL_SCRIPT = path.join("tools", "agent.ts");

// ---------------------------------------------------------------- JSON

export type JsonRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is JsonRecord {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function unknownArray(value: unknown): readonly unknown[] {
	return Array.isArray(value) ? value : [];
}

function stringArray(value: unknown): string[] {
	return unknownArray(value).filter((item) => typeof item === "string");
}

function optionalString(record: JsonRecord, key: string): string | undefined {
	const value = record[key];
	return typeof value === "string" ? value : undefined;
}

function optionalNumber(record: JsonRecord, key: string): number | undefined {
	const value = record[key];
	return typeof value === "number" ? value : undefined;
}

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** Parses a JSON file; `undefined` when it is missing or not JSON. */
export function readJson(file: string): unknown {
	try {
		const value: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
		return value;
	} catch {
		return undefined;
	}
}

export function writeJson(file: string, value: unknown): void {
	fs.writeFileSync(file, `${JSON.stringify(value, null, "\t")}\n`);
}

// ---------------------------------------------------------------- arguments and names

export interface Flags {
	from?: string;
	force: boolean;
	deleteBranch: boolean;
}

export interface Args {
	positional: string[];
	flags: Flags;
}

/** Splits the command line into positional arguments and the known flags. */
export function parseArgs(argv: readonly string[]): Args {
	const positional: string[] = [];
	const flags: Flags = { force: false, deleteBranch: false };
	const queue = [...argv];
	for (let arg = queue.shift(); arg !== undefined; arg = queue.shift()) {
		if (arg === "--from") {
			const ref = queue.shift();
			if (ref === undefined || ref.startsWith("--")) throw new Error("--from needs a git ref");
			flags.from = ref;
		} else if (arg === "--force") {
			flags.force = true;
		} else if (arg === "--delete-branch") {
			flags.deleteBranch = true;
		} else if (arg.startsWith("--")) {
			throw new Error(`unknown option ${arg}`);
		} else {
			positional.push(arg);
		}
	}
	return { positional, flags };
}

/** Returns `name` if it is a valid agent name; throws otherwise. */
export function checkName(name: string | undefined): string {
	if (name === undefined || !NAME_PATTERN.test(name)) {
		throw new Error(
			`agent name must match /${NAME_PATTERN.source}/ (lowercase letters, digits, hyphens), got '${name ?? ""}'`,
		);
	}
	return name;
}

// ---------------------------------------------------------------- paths

export interface AgentPaths {
	name: string;
	/** The main checkout. */
	root: string;
	/** The agent's worktree. */
	dir: string;
	branch: string;
	/** The place file name, which is also how the Studio MCP names its window. */
	place: string;
	placePath: string;
	state: string;
	syncState: string;
	watchLog: string;
	syncLog: string;
}

/** Agent worktrees live beside the repository, so its own checks never scan them. */
export function worktreesDir(root: string): string {
	return path.join(path.dirname(root), `${path.basename(root)}-worktrees`);
}

export function agentPaths(root: string, name: string): AgentPaths {
	checkName(name);
	const dir = path.join(worktreesDir(root), name);
	const build = path.join(dir, "build");
	return {
		name,
		root,
		dir,
		branch: `agent/${name}`,
		place: `game-${name}.rbxl`,
		placePath: path.join(build, `game-${name}.rbxl`),
		state: path.join(build, "agent.json"),
		syncState: path.join(build, "agent-sync.json"),
		watchLog: path.join(build, "agent-watch.log"),
		syncLog: path.join(build, "agent-sync.log"),
	};
}

export function launchLockPath(paths: AgentPaths): string {
	return path.join(path.dirname(paths.dir), LAUNCH_LOCK);
}

// ---------------------------------------------------------------- state

/** `build/agent.json`: what the agent's session reads, written after every step. */
export interface AgentState {
	name?: string;
	branch?: string;
	worktree?: string;
	place?: string;
	watchPid?: number;
	syncPort?: number;
	syncPid?: number;
	studioPid?: number;
	studioId?: string;
	/** Set when a start finished; anything less is leftovers of an interrupted one. */
	ready?: boolean;
	readyAt?: string;
}

/** Reads the state file, keeping only well-typed fields; `{}` when it is missing or broken. */
export function readState(file: string): AgentState {
	const value = readJson(file);
	if (!isRecord(value)) return {};
	return {
		name: optionalString(value, "name"),
		branch: optionalString(value, "branch"),
		worktree: optionalString(value, "worktree"),
		place: optionalString(value, "place"),
		watchPid: optionalNumber(value, "watchPid"),
		syncPort: optionalNumber(value, "syncPort"),
		syncPid: optionalNumber(value, "syncPid"),
		studioPid: optionalNumber(value, "studioPid"),
		studioId: optionalString(value, "studioId"),
		ready: value.ready === true ? true : undefined,
		readyAt: optionalString(value, "readyAt"),
	};
}

/** Merges `patch` into the state file. A field set to `undefined` is removed. */
export function saveState(file: string, patch: AgentState): AgentState {
	const state = { ...readState(file), ...patch };
	writeJson(file, state);
	return state;
}

// ---------------------------------------------------------------- processes

export interface ProcessInfo {
	pid: number;
	args: readonly string[];
}

export interface AgentProcesses {
	/** `rbxtsc --watch` from the worktree. */
	watch: number[];
	/** This tool's `serve` for the worktree, from any checkout's copy of the tool. */
	sync: number[];
}

/** Every process's command line, from /proc (Linux). */
export function readCommandLines(procDir = "/proc"): ProcessInfo[] {
	const lines: ProcessInfo[] = [];
	for (const entry of fs.readdirSync(procDir)) {
		if (!/^\d+$/.test(entry)) continue;
		try {
			const args = fs
				.readFileSync(path.join(procDir, entry, "cmdline"), "utf8")
				.split("\0")
				.filter(Boolean);
			lines.push({ pid: Number(entry), args });
		} catch {
			// The process exited while we looked.
		}
	}
	return lines;
}

/**
 * Picks the agent's compiler and sync server out of `processes` by their
 * command lines, which carry the worktree path. Leaves out `selfPid`.
 */
export function matchAgentProcesses(processes: Iterable<ProcessInfo>, dir: string, selfPid: number): AgentProcesses {
	const watch: number[] = [];
	const sync: number[] = [];
	const rbxtsc = path.join(dir, "node_modules", ".bin", "rbxtsc");
	for (const { pid, args } of processes) {
		if (pid === selfPid) continue;
		if (args.includes(rbxtsc) && args.includes("--watch")) watch.push(pid);
		const tool = args.findIndex((arg) => arg.endsWith(path.sep + TOOL_SCRIPT));
		if (tool >= 0 && args[tool + 1] === "serve" && args[tool + 2] === dir) sync.push(pid);
	}
	return { watch, sync };
}

export function processAlive(pid: number | undefined): boolean {
	if (pid === undefined || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

// ---------------------------------------------------------------- Windows commands

/** Quotes a value for a single-quoted PowerShell string. */
function powershellQuote(value: string): string {
	return `'${value.replaceAll("'", "''")}'`;
}

/** RobloxStudioBeta.exe, from `reg query ... /v ContentFolder` output; `undefined` when absent. */
export function studioExecutableFrom(registryOutput: string): string | undefined {
	const folder = /ContentFolder\s+REG_SZ\s+(.+)/.exec(registryOutput)?.[1]?.trim().replace(/\\$/, "");
	if (!folder) return undefined;
	return path.win32.join(path.win32.dirname(folder), "RobloxStudioBeta.exe");
}

/** The PowerShell command that starts Studio on a place file and prints its process id. */
export function launchStudioCommand(executable: string, windowsPlacePath: string): string {
	const place = powershellQuote(`"${windowsPlacePath}"`);
	return `(Start-Process -FilePath ${powershellQuote(executable)} -ArgumentList '--task','EditFile','--localPlaceFile',${place} -PassThru).Id`;
}

/** The PowerShell command that lists every running Studio as JSON (process id and command line). */
export const LIST_STUDIOS_COMMAND =
	"@(Get-CimInstance Win32_Process -Filter \"Name='RobloxStudioBeta.exe'\" | " +
	"Select-Object ProcessId, CommandLine) | ConvertTo-Json -Compress";

export interface StudioProcess {
	pid: number;
	commandLine: string | undefined;
}

/** Parses `LIST_STUDIOS_COMMAND` output: one object, an array, or nothing. */
export function parseStudioProcesses(output: string): StudioProcess[] {
	if (output.trim() === "") return [];
	const value: unknown = JSON.parse(output);
	const items = Array.isArray(value) ? unknownArray(value) : [value];
	const studios: StudioProcess[] = [];
	for (const item of items) {
		if (!isRecord(item)) continue;
		const pid = optionalNumber(item, "ProcessId");
		if (pid !== undefined) studios.push({ pid, commandLine: optionalString(item, "CommandLine") });
	}
	return studios;
}

/**
 * The Studios that have the agent's place file on their command line. Never
 * matches another agent's or the user's own Studio, even after Windows reuses a
 * recorded process id. Windows paths compare without case.
 */
export function matchStudios(studios: readonly StudioProcess[], windowsPlacePath: string): number[] {
	const place = windowsPlacePath.toLowerCase();
	return studios.filter((studio) => studio.commandLine?.toLowerCase().includes(place)).map((studio) => studio.pid);
}

// ---------------------------------------------------------------- launch lock

export interface LockHolder {
	pid: number;
	at: number;
}

export function parseLockHolder(value: unknown): LockHolder | undefined {
	if (!isRecord(value)) return undefined;
	const pid = optionalNumber(value, "pid");
	const at = optionalNumber(value, "at");
	return pid === undefined || at === undefined ? undefined : { pid, at };
}

/**
 * Whether a launch lock can be taken over: it is unreadable, its holder is
 * gone, or it is older than any Studio start can take.
 */
export function lockIsStale(holder: LockHolder | undefined, now: number, isAlive: (pid: number) => boolean): boolean {
	if (holder === undefined) return true;
	return !isAlive(holder.pid) || now - holder.at > STUDIO_TIMEOUT_MS + 60_000;
}

// ---------------------------------------------------------------- sync server

export interface Step {
	name: string;
	className: string;
}

export interface ScriptEntry {
	/** Instance path from the service down. */
	path: Step[];
	source: string;
}

/** What the sync server answers with; read by tasks/agent-sync.luau. */
export interface Snapshot {
	name: string;
	/** The instance paths `out/` maps to: the folders `pull` owns. */
	roots: string[][];
	scripts: ScriptEntry[];
	warning?: string;
}

/** Instance paths that the Rojo project maps `out/` folders to. */
export function outRoots(project: unknown): string[][] {
	const roots: string[][] = [];
	const walk = (node: unknown, names: string[]): void => {
		if (!isRecord(node)) return;
		for (const [key, child] of Object.entries(node)) {
			if (key.startsWith("$") || !isRecord(child)) continue;
			const here = [...names, key];
			const target = optionalString(child, "$path");
			if (target?.startsWith("out/")) roots.push(here);
			walk(child, here);
		}
	};
	walk(isRecord(project) ? project.tree : undefined, []);
	return roots;
}

/**
 * The compiled scripts in a `rojo sourcemap`: every node backed by a Luau file
 * under `out/`, with its path below the data model. Line endings become LF, so
 * a file written with CRLF is not a change.
 */
export function collectScripts(sourcemap: unknown, readSource: (file: string) => string): ScriptEntry[] {
	const scripts: ScriptEntry[] = [];
	const walk = (node: unknown, steps: Step[]): void => {
		if (!isRecord(node)) return;
		const name = optionalString(node, "name");
		const className = optionalString(node, "className");
		if (name === undefined || className === undefined) return;
		const here = [...steps, { name, className }];
		const file = stringArray(node.filePaths).find((filePath) => /^out\/.*\.luau?$/.test(filePath));
		if (file !== undefined) {
			scripts.push({ path: here.slice(1), source: readSource(file).replaceAll("\r\n", "\n") });
		}
		for (const child of unknownArray(node.children)) walk(child, here);
	};
	walk(sourcemap, []);
	return scripts;
}

/** The warning a pull shows when the agent's compiler is not running. */
export function compilerWarning(name: string): string {
	return (
		"the compiler (rbxtsc --watch) is not running, so this is the last compiled code, not your latest edits. " +
		`Run 'npm run agent:reload -- ${name}'.`
	);
}

/** The worktree's compiled scripts, from `rojo sourcemap` and `out/`. */
function snapshot(worktree: string, name: string, compilerRunning: boolean): Snapshot {
	const sourcemap: unknown = JSON.parse(
		execFileSync("rojo", ["sourcemap", "default.project.json"], {
			cwd: worktree,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "pipe"],
			maxBuffer: 64 * 1024 * 1024,
		}),
	);
	const scripts = collectScripts(sourcemap, (file) => fs.readFileSync(path.join(worktree, file), "utf8"));
	const roots = outRoots(readJson(path.join(worktree, "default.project.json")));
	return compilerRunning ? { name, roots, scripts } : { name, roots, scripts, warning: compilerWarning(name) };
}

/** The sync server: answers every request with a fresh snapshot of the worktree. */
export function createSyncServer(worktree: string, name: string, compilerRunning: () => boolean): http.Server {
	return http.createServer((_request, response) => {
		try {
			const body = JSON.stringify(snapshot(worktree, name, compilerRunning()));
			response.writeHead(200, { "content-type": "application/json" }).end(body);
		} catch (error) {
			response.writeHead(500, { "content-type": "text/plain" }).end(errorMessage(error));
		}
	});
}

/** The `execute_luau` code that pulls into a Studio, or reports that the sync code is not loaded. */
export function pullCode(port: number, name: string): string {
	return `if _G.AgentSync == nil then return "AGENT_SYNC_MISSING" end
return _G.AgentSync.pull(${String(port)}, "${checkName(name)}")`;
}

// ---------------------------------------------------------------- status

export interface Health {
	watch: boolean;
	sync: boolean;
	studio: boolean;
}

/**
 * The status column for one agent. `openStudioIds` are the windows in the
 * Studio MCP, or `undefined` when the MCP could not be asked.
 */
export function describeHealth(
	health: Health,
	state: AgentState,
	openStudioIds: ReadonlySet<string> | undefined,
): string {
	let studio = "studio";
	if (!health.studio) studio = "studio DOWN";
	else if (openStudioIds !== undefined && !openStudioIds.has(state.studioId ?? "")) studio = "studio (not in MCP)";
	const parts = [health.watch ? "watch" : "watch DOWN", health.sync ? "sync" : "sync DOWN", studio];
	if (state.ready !== true) parts.push("NOT READY: run 'up' or 'reload' again");
	return parts.join(", ");
}

/** Lines of a table with columns padded to their widest cell. */
export function formatTable(rows: readonly (readonly string[])[]): string[] {
	const widths: number[] = [];
	for (const row of rows) {
		row.forEach((cell, column) => {
			widths[column] = Math.max(widths[column] ?? 0, cell.length);
		});
	}
	return rows.map((row) =>
		row
			.map((cell, column) => cell.padEnd(widths[column] ?? 0))
			.join("  ")
			.trimEnd(),
	);
}
