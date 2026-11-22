// Parallel agent workspaces: one git worktree, compiler, sync server and Roblox
// Studio window per agent. See AGENTS.md, "Parallel agents".
//
//   node tools/agent.ts up <name> [--from <ref>]
//   node tools/agent.ts down <name> [--force] [--delete-branch]
//   node tools/agent.ts reload <name>
//   node tools/agent.ts pull <name>
//   node tools/agent.ts status
//
// WSL + Windows only: Studio is a Windows program, reached through the Studio
// MCP bridge and launched with PowerShell. The logic that needs neither is in
// agent-core.ts, with its tests.
//
// Crash safety: an agent's processes are found by their command lines, never
// only by recorded process ids. The compiler and the sync server carry the
// worktree path, and its Studio carries the place file path, so leftovers from a
// killed run are always found, and a reused process id never matches.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
	type AgentLayout,
	type AgentPaths,
	type AgentProcesses,
	type AgentState,
	type Flags,
	type Health,
	LAUNCH_LOCK,
	LIST_STUDIOS_COMMAND,
	NAME_PATTERN,
	STUDIO_TIMEOUT_MS,
	agentLayout,
	agentPaths,
	checkName,
	createSyncServer,
	describeHealth,
	errorMessage,
	formatTable,
	isDirectory,
	isRecord,
	launchStudioCommand,
	lockIsStale,
	matchAgentProcesses,
	matchStudios,
	parseArgs,
	parseLockHolder,
	parseStudioProcesses,
	processAlive,
	pullCode,
	readCommandLines,
	readJson,
	readState,
	saveState,
	studioExecutableFrom,
	windowsProgram,
	writeJson,
} from "./agent-core.ts";
import { type StudioMcp, withMcp } from "./studio-mcp.ts";

const TOOL_FILE = import.meta.filename;
const TOOL_ROOT = path.resolve(import.meta.dirname, "..");
const SYNC_LUAU = path.join(TOOL_ROOT, "tasks", "agent-sync.luau");
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

// ---------------------------------------------------------------- helpers

function log(message: string): void {
	console.log(`[agent] ${message}`);
}

function fail(message: string): never {
	console.error(`[agent] error: ${message}`);
	process.exit(1);
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Runs a program and returns its trimmed stdout; throws with stderr on failure. */
function capture(program: string, args: readonly string[], cwd?: string): string {
	return execFileSync(program, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

/** Runs a program with its output shown. */
function run(program: string, args: readonly string[], cwd: string): void {
	execFileSync(program, args, { cwd, stdio: "inherit" });
}

/** Where this checkout's agents live: the checkout these tools run from, or the project of the agent worktree they run in. */
function layout(): AgentLayout {
	try {
		return agentLayout(TOOL_ROOT, isDirectory);
	} catch (error) {
		fail(errorMessage(error));
	}
}

function pathsFor(name: string | undefined): AgentPaths {
	try {
		return agentPaths(layout(), checkName(name));
	} catch (error) {
		fail(errorMessage(error));
	}
}

/** Starts a long-running process in its own process group, logging to a file. */
function spawnDetached(cwd: string, program: string, args: readonly string[], logFile: string): number {
	const out = fs.openSync(logFile, "a");
	const child = spawn(program, args, { cwd, detached: true, stdio: ["ignore", out, out] });
	child.unref();
	fs.closeSync(out);
	if (child.pid === undefined) throw new Error(`could not start ${program}`);
	return child.pid;
}

function agentProcesses(paths: AgentPaths): AgentProcesses {
	return matchAgentProcesses(readCommandLines(), paths.dir, process.pid);
}

function stopProcesses(pids: readonly number[]): void {
	for (const pid of pids) {
		for (const target of [-pid, pid]) {
			try {
				process.kill(target, "SIGTERM");
			} catch {
				// Not a group leader, or already gone.
			}
		}
	}
}

// ---------------------------------------------------------------- Windows side

/** A Windows program to run, found even when PATH lacks the Windows folders. */
function windows(program: string): string {
	return windowsProgram(program, process.env.PATH, fs.existsSync);
}

function windowsPath(linuxPath: string): string {
	return capture("wslpath", ["-w", linuxPath]);
}

function powershell(command: string): string {
	return capture(windows("powershell.exe"), ["-NoProfile", "-NonInteractive", "-Command", command], "/mnt/c");
}

function launchStudio(placePath: string): number {
	const output = capture(
		windows("reg.exe"),
		["query", "HKCU\\Software\\Roblox\\RobloxStudio", "/v", "ContentFolder"],
		"/mnt/c",
	);
	const executable = studioExecutableFrom(output);
	if (executable === undefined) throw new Error("Roblox Studio is not installed (no ContentFolder in the registry)");
	return Number(powershell(launchStudioCommand(executable, windowsPath(placePath))));
}

/** Process ids of the Studio windows on this agent's place file. */
function agentStudios(paths: AgentPaths): number[] {
	return matchStudios(parseStudioProcesses(powershell(LIST_STUDIOS_COMMAND)), windowsPath(paths.placePath));
}

/** Closes the agent's Studio windows without saving. Returns how many were open. */
function closeStudios(paths: AgentPaths): number {
	const pids = agentStudios(paths);
	for (const pid of pids) {
		try {
			capture(windows("taskkill.exe"), ["/PID", String(pid), "/F"], "/mnt/c");
		} catch {
			// Exited meanwhile.
		}
	}
	return pids.length;
}

interface Stopped {
	studios: number;
	watch: number;
	sync: number;
}

/** Stops everything the agent runs: Studio, compiler, sync server. */
function stopAgent(paths: AgentPaths): Stopped {
	const studios = closeStudios(paths);
	const { watch, sync } = agentProcesses(paths);
	stopProcesses([...watch, ...sync]);
	return { studios, watch: watch.length, sync: sync.length };
}

/** Which of the agent's processes are running, found by command line. */
function health(paths: AgentPaths): Health {
	const { watch, sync } = agentProcesses(paths);
	return { watch: watch.length > 0, sync: sync.length > 0, studio: agentStudios(paths).length > 0 };
}

// ---------------------------------------------------------------- Studio MCP

/** Waits until the place file shows up as a Studio in the MCP, and returns its id. */
async function waitForStudio(mcp: StudioMcp, place: string): Promise<string> {
	const deadline = Date.now() + STUDIO_TIMEOUT_MS;
	while (Date.now() < deadline) {
		const studio = (await mcp.studios()).find((entry) => entry.file === place || entry.name === place);
		if (studio) return studio.id;
		await sleep(2000);
	}
	throw new Error(`Studio did not open ${place} within ${String(STUDIO_TIMEOUT_MS / 1000)} s`);
}

function loadSync(mcp: StudioMcp, studioId: string): Promise<string> {
	return mcp.luau(studioId, fs.readFileSync(SYNC_LUAU, "utf8"));
}

/** Pulls the agent's code into its Studio, loading the sync code first if the window lost it. */
async function pullInto(mcp: StudioMcp, studioId: string, syncPort: number, name: string): Promise<string> {
	const code = pullCode(syncPort, name);
	const result = await mcp.luau(studioId, code);
	if (result.trim() !== "AGENT_SYNC_MISSING") return result;
	await loadSync(mcp, studioId);
	return mcp.luau(studioId, code);
}

/** Removes the launch lock if this process holds it. */
function releaseLaunchLock(paths: AgentPaths): void {
	const lock = paths.lock;
	if (parseLockHolder(readJson(lock))?.pid === process.pid) fs.rmSync(lock, { force: true });
}

/**
 * Holds a machine-wide lock while one Studio starts. Two Studios starting in the
 * same second race over the stored Roblox login: one discards it and sits on the
 * login page (measured December 2026). The lock is released once the window is
 * in the Studio MCP, which is after login.
 */
async function withLaunchLock<T>(paths: AgentPaths, action: () => Promise<T>): Promise<T> {
	const lock = paths.lock;
	const deadline = Date.now() + STUDIO_TIMEOUT_MS * 2;
	let waited = false;
	for (;;) {
		try {
			fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, at: Date.now() }), { flag: "wx" });
			break;
		} catch (error) {
			if (!isRecord(error) || error.code !== "EEXIST") throw error;
			const holder = parseLockHolder(readJson(lock));
			if (lockIsStale(holder, Date.now(), processAlive)) {
				fs.rmSync(lock, { force: true });
				continue;
			}
			const holderPid = String(holder?.pid);
			if (Date.now() > deadline) {
				throw new Error(`another agent (pid ${holderPid}) has been starting Studio too long`, { cause: error });
			}
			if (!waited) log(`waiting for another agent's Studio to finish starting (pid ${holderPid})`);
			waited = true;
			await sleep(1000);
		}
	}
	try {
		return await action();
	} finally {
		releaseLaunchLock(paths);
	}
}

// ---------------------------------------------------------------- processes the agent runs

interface SyncServer {
	pid: number;
	port: number;
}

async function startSyncServer(paths: AgentPaths): Promise<SyncServer> {
	fs.rmSync(paths.syncState, { force: true });
	const pid = spawnDetached(paths.dir, process.execPath, [TOOL_FILE, "serve", paths.dir, paths.name], paths.syncLog);
	for (let attempt = 0; attempt < 50; attempt++) {
		const syncState = readJson(paths.syncState);
		if (isRecord(syncState) && syncState.pid === pid && typeof syncState.port === "number") {
			return { pid, port: syncState.port };
		}
		await sleep(200);
	}
	stopProcesses([pid]);
	throw new Error("the sync server did not start; see build/agent-sync.log");
}

function startWatch(paths: AgentPaths): number {
	return spawnDetached(
		paths.dir,
		path.join(paths.dir, "node_modules", ".bin", "rbxtsc"),
		["--watch"],
		paths.watchLog,
	);
}

/** Builds the place, opens it in a new Studio, and loads the sync code. */
async function openStudio(paths: AgentPaths, syncPort: number): Promise<void> {
	log(`building ${path.relative(paths.dir, paths.placePath)}`);
	run("rojo", ["build", "default.project.json", "--output", paths.placePath], paths.dir);
	await withMcp(async (mcp) => {
		const studioId = await withLaunchLock(paths, async () => {
			const pid = launchStudio(paths.placePath);
			saveState(paths.state, { studioPid: pid, studioId: undefined });
			log(`launched Studio (pid ${String(pid)}); waiting for it in the Studio MCP`);
			return waitForStudio(mcp, paths.place);
		});
		saveState(paths.state, { studioId });
		// The window is open, so nothing from here on may close it: a user who
		// presses Play in a fresh window makes Luau in the Edit data model fail
		// ("Edit datamodel is not available in Play mode"). The place was just
		// built from the compiled code, so it is current without this pull.
		try {
			await loadSync(mcp, studioId);
			const pulled = await pullInto(mcp, studioId, syncPort, paths.name);
			log(pulled.split("\n")[0] ?? "");
		} catch (error) {
			log(
				`warning: could not load the sync code (${errorMessage(error)}). The place is current as built; before the next pull, stop Play and run 'npm run agent:pull -- ${paths.name}'`,
			);
		}
	});
}

/**
 * Starts whatever of the agent is not running: compiler, sync server, and (or,
 * with `freshStudio`, always) its Studio. Records each step in `agent.json` as
 * it happens. On an error or an interrupt, stops everything the agent runs.
 */
async function bringUp(paths: AgentPaths, freshStudio: boolean): Promise<AgentState> {
	const interrupted = (signal: NodeJS.Signals): void => {
		releaseLaunchLock(paths);
		stopAgent(paths);
		console.error(`[agent] interrupted (${signal}); stopped the agent's processes. Run 'up' or 'reload' again.`);
		process.exit(130);
	};
	for (const signal of SIGNALS) process.on(signal, interrupted);

	try {
		// Only a start that finishes marks the agent ready; anything less is leftovers.
		saveState(paths.state, { ready: undefined });
		const running = agentProcesses(paths);
		if (running.watch.length === 0) {
			// Compile once first, so the place is never built from a half-written out/.
			log("compiling");
			run(path.join(paths.dir, "node_modules", ".bin", "rbxtsc"), [], paths.dir);
			saveState(paths.state, { watchPid: startWatch(paths) });
			log("started the compiler (rbxtsc --watch)");
		}
		let syncPort = readState(paths.state).syncPort;
		if (running.sync.length === 0 || syncPort === undefined) {
			stopProcesses(running.sync);
			const sync = await startSyncServer(paths);
			saveState(paths.state, { syncPort: sync.port, syncPid: sync.pid });
			syncPort = sync.port;
			log(`started the sync server on port ${String(sync.port)}`);
		}
		if (freshStudio || agentStudios(paths).length === 0) {
			if (closeStudios(paths) > 0) log("closed the agent's Studio without saving");
			await openStudio(paths, syncPort);
		}
		saveState(paths.state, { ready: true, readyAt: new Date().toISOString() });
	} catch (error) {
		stopAgent(paths);
		fail(`${errorMessage(error)}. Stopped the agent's processes; run the command again to retry.`);
	} finally {
		for (const signal of SIGNALS) process.off(signal, interrupted);
	}
	return readState(paths.state);
}

function printSummary(paths: AgentPaths, state: AgentState): void {
	console.log(`
  worktree   ${paths.dir}
  branch     ${paths.branch}
  studio     ${paths.place} (studio_id ${state.studioId ?? "-"})
  sync       return _G.AgentSync.pull(${String(state.syncPort)}, "${paths.name}")
  state      build/agent.json
`);
}

// ---------------------------------------------------------------- commands

async function up(name: string | undefined, flags: Flags): Promise<void> {
	const paths = pathsFor(name);

	if (fs.existsSync(paths.dir)) {
		const now = health(paths);
		if (readState(paths.state).ready === true && now.watch && now.sync && now.studio) {
			fail(
				`agent '${paths.name}' is already up. Use 'npm run agent:status', or 'npm run agent:down -- ${paths.name}'.`,
			);
		}
		log(`reusing the existing worktree ${paths.dir}`);
		const leftovers = stopAgent(paths);
		if (leftovers.studios + leftovers.watch + leftovers.sync > 0) {
			log(`stopped leftovers of an earlier run: ${JSON.stringify(leftovers)}`);
		}
	} else {
		const from = flags.from ?? capture("git", ["rev-parse", "HEAD"], paths.root);
		fs.mkdirSync(path.dirname(paths.dir), { recursive: true });
		const branchExists = capture("git", ["branch", "--list", paths.branch], paths.root).length > 0;
		log(`creating worktree ${paths.dir} on ${paths.branch}`);
		run(
			"git",
			branchExists
				? ["worktree", "add", paths.dir, paths.branch]
				: ["worktree", "add", "-b", paths.branch, paths.dir, from],
			paths.root,
		);
	}

	capture("mise", ["trust", paths.dir], paths.dir);
	// Local files the project checkout has and git does not: secrets, the docs
	// clone, and local Claude Code settings (where the project's memory is).
	for (const shared of [".env", "roblox-creator-docs", path.join(".claude", "settings.local.json")]) {
		const source = path.join(paths.root, shared);
		const target = path.join(paths.dir, shared);
		if (!fs.existsSync(source) || fs.existsSync(target)) continue;
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.symlinkSync(source, target);
	}
	if (!fs.existsSync(path.join(paths.dir, "node_modules", ".bin", "rbxtsc"))) {
		log("installing packages");
		run("npm", ["ci", "--no-audit", "--no-fund"], paths.dir);
	}
	fs.mkdirSync(path.join(paths.dir, "build"), { recursive: true });
	writeJson(paths.state, { name: paths.name, branch: paths.branch, worktree: paths.dir, place: paths.place });

	const state = await bringUp(paths, true);
	log(`agent '${paths.name}' is up`);
	printSummary(paths, state);
}

function down(name: string | undefined, flags: Flags): void {
	const paths = pathsFor(name);
	const isWorktree = fs.existsSync(path.join(paths.dir, ".git"));

	if (isWorktree && !flags.force) {
		const dirty = capture("git", ["status", "--porcelain"], paths.dir);
		if (dirty) {
			fail(`'${paths.name}' has uncommitted changes:\n${dirty}\nCommit them, or pass --force to discard them.`);
		}
	}

	if (fs.existsSync(paths.dir)) {
		const stopped = stopAgent(paths);
		log(
			`stopped ${String(stopped.studios)} Studio window(s) without saving, ${String(stopped.watch)} compiler(s), ${String(stopped.sync)} sync server(s)`,
		);
	}

	if (isWorktree) {
		run("git", ["worktree", "remove", ...(flags.force ? ["--force"] : []), paths.dir], paths.root);
		log(`removed worktree ${paths.dir}${flags.deleteBranch ? "" : `; branch ${paths.branch} is kept`}`);
	} else if (fs.existsSync(paths.dir)) {
		fail(`${paths.dir} exists but is not a git worktree; remove it by hand.`);
	}

	if (flags.deleteBranch) {
		run("git", ["branch", flags.force ? "-D" : "-d", paths.branch], paths.root);
	}
	const parent = path.dirname(paths.dir);
	if (fs.existsSync(parent) && fs.readdirSync(parent).every((entry) => entry === LAUNCH_LOCK)) {
		fs.rmSync(parent, { recursive: true, force: true });
	}
}

async function reload(name: string | undefined): Promise<void> {
	const paths = pathsFor(name);
	if (!fs.existsSync(path.join(paths.dir, ".git"))) fail(`agent '${paths.name}' has no worktree; use 'up'.`);
	const state = await bringUp(paths, true);
	log(
		`reloaded; read build/agent.json again (studio_id ${state.studioId ?? "-"}, sync port ${String(state.syncPort)})`,
	);
}

async function pull(name: string | undefined): Promise<void> {
	const paths = pathsFor(name);
	const { studioId, syncPort } = readState(paths.state);
	if (studioId === undefined || syncPort === undefined) fail(`agent '${paths.name}' is not up.`);
	try {
		console.log(await withMcp((mcp) => pullInto(mcp, studioId, syncPort, paths.name)));
	} catch (error) {
		fail(
			`${errorMessage(error)}\nIs the agent's Studio or sync server down? Check 'npm run agent:status'; 'npm run agent:reload -- ${paths.name}' restarts what is down.`,
		);
	}
}

async function status(): Promise<void> {
	const agents = layout();
	const dir = agents.worktrees;
	const names = fs.existsSync(dir)
		? fs
				.readdirSync(dir)
				.filter((entry) => NAME_PATTERN.test(entry))
				.sort()
		: [];
	if (names.length === 0) {
		log("no agents");
		return;
	}
	let open: Set<string> | undefined;
	try {
		open = new Set((await withMcp((mcp) => mcp.studios())).map((studio) => studio.id));
	} catch {
		// Studio MCP unavailable: report processes only.
	}
	const rows = names.map((name) => {
		const paths = agentPaths(agents, name);
		const state = readState(paths.state);
		return [
			name,
			paths.branch,
			state.syncPort === undefined ? "-" : String(state.syncPort),
			state.studioId ?? "-",
			describeHealth(health(paths), state, open),
		];
	});
	for (const line of formatTable([["agent", "branch", "port", "studio_id", "processes"], ...rows])) {
		console.log(line);
	}
}

/** `serve` (started by `up` and `reload`): the sync server for one worktree. */
function serve(worktree: string | undefined, name: string | undefined): void {
	if (worktree === undefined) fail("serve needs a worktree and an agent name");
	const agent = checkName(name);
	const server = createSyncServer(
		worktree,
		agent,
		() => matchAgentProcesses(readCommandLines(), worktree, process.pid).watch.length > 0,
	);
	// Port 0: the operating system picks a free port.
	server.listen(0, "127.0.0.1", () => {
		const address = server.address();
		if (address === null || typeof address === "string") fail("the sync server has no TCP port");
		writeJson(path.join(worktree, "build", "agent-sync.json"), {
			name: agent,
			port: address.port,
			pid: process.pid,
		});
		console.log(`sync server for ${agent} on 127.0.0.1:${String(address.port)}`);
	});
}

// ---------------------------------------------------------------- main

const USAGE = 'usage: agent.ts <up|down|reload|pull|status> [name] (see AGENTS.md, "Parallel agents")';

let args: ReturnType<typeof parseArgs>;
try {
	args = parseArgs(process.argv.slice(2));
} catch (error) {
	fail(`${errorMessage(error)}\n${USAGE}`);
}
const { positional, flags } = args;
const [command, name, extra] = positional;

switch (command ?? "") {
	case "up":
		await up(name, flags);
		break;
	case "down":
		down(name, flags);
		break;
	case "reload":
		await reload(name);
		break;
	case "pull":
		await pull(name);
		break;
	case "status":
		await status();
		break;
	case "serve":
		// Keeps running: the server holds the process open.
		serve(name, extra);
		break;
	default:
		fail(USAGE);
}
if (command !== "serve") process.exit(0);
