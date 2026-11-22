import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import {
	type ProcessInfo,
	type Snapshot,
	type Step,
	STUDIO_TIMEOUT_MS,
	agentLayout,
	agentPaths,
	checkName,
	collectScripts,
	compilerWarning,
	createSyncServer,
	describeHealth,
	formatTable,
	isDirectory,
	launchStudioCommand,
	lockIsStale,
	matchAgentProcesses,
	matchStudios,
	outRoots,
	parseArgs,
	parseLockHolder,
	parseStudioProcesses,
	pullCode,
	readCommandLines,
	readState,
	saveState,
	studioExecutableFrom,
	windowsProgram,
} from "./agent-core.ts";

const ROOT = "/home/dev/ROBLOX";
const WORKTREE = "/home/dev/ROBLOX-worktrees/lap-timer";

function tempDir(): string {
	return fs.mkdtempSync(path.join(os.tmpdir(), "agent-core-"));
}

describe("parseArgs", () => {
	it("splits positional arguments from flags", () => {
		assert.deepEqual(parseArgs(["down", "lap-timer", "--force", "--delete-branch"]), {
			positional: ["down", "lap-timer"],
			flags: { force: true, deleteBranch: true },
		});
	});

	it("takes the ref after --from", () => {
		assert.deepEqual(parseArgs(["up", "--from", "main", "lap-timer"]), {
			positional: ["up", "lap-timer"],
			flags: { from: "main", force: false, deleteBranch: false },
		});
	});

	it("rejects an unknown option and a --from without a ref", () => {
		assert.throws(() => parseArgs(["up", "x", "--fast"]), /unknown option --fast/);
		assert.throws(() => parseArgs(["up", "x", "--from"]), /--from needs a git ref/);
		assert.throws(() => parseArgs(["up", "--from", "--force"]), /--from needs a git ref/);
	});
});

describe("checkName", () => {
	it("accepts lowercase names with digits and hyphens", () => {
		assert.equal(checkName("lap-timer"), "lap-timer");
		assert.equal(checkName("a1"), "a1");
		assert.equal(checkName("x".repeat(40)), "x".repeat(40));
	});

	it("rejects anything that is not safe as a folder, branch, and file name", () => {
		for (const name of [undefined, "", "Lap", "-x", "a/b", "a b", "a.b", "../x", "x".repeat(41)]) {
			assert.throws(() => checkName(name), /agent name must match/, String(name));
		}
	});
});

/** An `isDirectory` that knows only `dirs`. */
function directories(...dirs: string[]): (dir: string) => boolean {
	const known = new Set(dirs);
	return (dir) => known.has(dir);
}

describe("agentLayout", () => {
	it("puts a single checkout's agents beside it", () => {
		assert.deepEqual(agentLayout(ROOT, directories(ROOT)), {
			root: ROOT,
			worktrees: "/home/dev/ROBLOX-worktrees",
			lock: "/home/dev/ROBLOX-worktrees/.studio-launch.lock",
		});
	});

	it("maps a single checkout's agent worktree back to the checkout", () => {
		assert.equal(agentLayout(WORKTREE, directories(ROOT, WORKTREE)).root, ROOT);
	});

	it("does not treat a '-worktrees' folder without its checkout as an agent's", () => {
		assert.equal(agentLayout(WORKTREE, directories(WORKTREE)).root, WORKTREE);
	});

	const SHARED = "/home/dev/games/worktrees";
	const PROJECT = "/home/dev/games/toy-track";

	it("puts each project's agents in a shared worktrees folder beside the checkouts", () => {
		assert.deepEqual(agentLayout(PROJECT, directories(PROJECT, SHARED)), {
			root: PROJECT,
			worktrees: `${SHARED}/toy-track`,
			lock: `${SHARED}/.studio-launch.lock`,
			project: "toy-track",
		});
	});

	it("maps an agent worktree in the shared folder back to its project", () => {
		const agent = `${SHARED}/toy-track/lap-timer`;
		assert.equal(agentLayout(agent, directories(PROJECT, SHARED, agent)).root, PROJECT);
	});

	it("checks folders on disk with isDirectory", () => {
		const dir = tempDir();
		fs.writeFileSync(path.join(dir, "file"), "");
		assert.equal(isDirectory(dir), true);
		assert.equal(isDirectory(path.join(dir, "file")), false);
		assert.equal(isDirectory(path.join(dir, "missing")), false);
	});

	it("refuses a project folder name that cannot go into a branch name", () => {
		const project = "/home/dev/games/Toy Track";
		assert.throws(() => agentLayout(project, directories(project, SHARED)), /project folder name must match/);
	});
});

describe("agentPaths", () => {
	it("names a single checkout's agent after the agent", () => {
		const paths = agentPaths(agentLayout(ROOT, directories(ROOT)), "lap-timer");
		assert.equal(paths.root, ROOT);
		assert.equal(paths.dir, WORKTREE);
		assert.equal(paths.branch, "agent/lap-timer");
		assert.equal(paths.place, "game-lap-timer.rbxl");
		assert.equal(paths.placePath, `${WORKTREE}/build/game-lap-timer.rbxl`);
		assert.equal(paths.lock, "/home/dev/ROBLOX-worktrees/.studio-launch.lock");
		assert.equal(paths.state, `${WORKTREE}/build/agent.json`);
	});

	it("names a shared-layout agent after its project too, so projects never collide", () => {
		const shared = "/home/dev/games/worktrees";
		const project = "/home/dev/games/toy-track";
		const paths = agentPaths(agentLayout(project, directories(project, shared)), "lap-timer");
		assert.equal(paths.dir, `${shared}/toy-track/lap-timer`);
		assert.equal(paths.branch, "agent/toy-track/lap-timer");
		assert.equal(paths.place, "game-toy-track-lap-timer.rbxl");
		assert.equal(paths.placePath, `${shared}/toy-track/lap-timer/build/game-toy-track-lap-timer.rbxl`);
		assert.equal(paths.lock, `${shared}/.studio-launch.lock`);
	});

	it("refuses an invalid name", () => {
		assert.throws(() => agentPaths(agentLayout(ROOT, directories(ROOT)), "../escape"), /agent name must match/);
	});
});

describe("state file", () => {
	it("reads a missing or broken file as empty", () => {
		const dir = tempDir();
		assert.deepEqual(readState(path.join(dir, "missing.json")), {});
		fs.writeFileSync(path.join(dir, "broken.json"), "{ not json");
		assert.deepEqual(readState(path.join(dir, "broken.json")), {});
	});

	it("keeps only well-typed fields", () => {
		const file = path.join(tempDir(), "agent.json");
		fs.writeFileSync(file, JSON.stringify({ name: "x", syncPort: "4000", studioId: 7, ready: "yes", extra: 1 }));
		const state = readState(file);
		assert.equal(state.name, "x");
		assert.equal(state.syncPort, undefined);
		assert.equal(state.studioId, undefined);
		assert.equal(state.ready, undefined);
	});

	it("merges each step, and removes a field set to undefined", () => {
		const file = path.join(tempDir(), "agent.json");
		saveState(file, { name: "x", studioId: "old", ready: true });
		saveState(file, { syncPort: 4000 });
		saveState(file, { studioId: undefined, ready: undefined });
		assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { name: "x", syncPort: 4000 });
	});
});

describe("matchAgentProcesses", () => {
	const node = "/usr/bin/node";
	const processes: ProcessInfo[] = [
		// This agent's compiler and sync server (started from the main checkout's tool).
		{ pid: 10, args: [node, `${WORKTREE}/node_modules/.bin/rbxtsc`, "--watch"] },
		{ pid: 11, args: [node, `${ROOT}/tools/agent.ts`, "serve", WORKTREE, "lap-timer"] },
		// A sync server started from the agent's own copy of the tool.
		{ pid: 12, args: [node, `${WORKTREE}/tools/agent.ts`, "serve", WORKTREE, "lap-timer"] },
		// The user's own compiler in the main checkout.
		{ pid: 20, args: [node, `${ROOT}/node_modules/.bin/rbxtsc`, "--watch"] },
		// Another agent whose name starts the same way.
		{ pid: 30, args: [node, `${WORKTREE}-2/node_modules/.bin/rbxtsc`, "--watch"] },
		{ pid: 31, args: [node, `${ROOT}/tools/agent.ts`, "serve", `${WORKTREE}-2`, "lap-timer-2"] },
		// A one-shot compile, and other commands of the tool.
		{ pid: 40, args: [node, `${WORKTREE}/node_modules/.bin/rbxtsc`] },
		{ pid: 41, args: [node, `${ROOT}/tools/agent.ts`, "status", WORKTREE] },
		// The process asking.
		{ pid: 99, args: [node, `${ROOT}/tools/agent.ts`, "serve", WORKTREE, "lap-timer"] },
	];

	it("finds only this worktree's compiler and sync servers, and never itself", () => {
		assert.deepEqual(matchAgentProcesses(processes, WORKTREE, 99), { watch: [10], sync: [11, 12] });
	});

	it("finds nothing for an agent with no processes", () => {
		assert.deepEqual(matchAgentProcesses(processes, "/home/dev/ROBLOX-worktrees/other", 99), {
			watch: [],
			sync: [],
		});
	});

	it("reads this process's own command line from /proc", () => {
		const self = readCommandLines().find((entry) => entry.pid === process.pid);
		assert.ok(self);
		assert.equal(self.args[0], process.execPath);
	});
});

describe("Studio processes", () => {
	const exe = "C:\\Users\\dev\\AppData\\Local\\Roblox\\Versions\\version-1\\RobloxStudioBeta.exe";
	const agentPlace = "\\\\wsl.localhost\\Ubuntu\\home\\dev\\ROBLOX-worktrees\\lap-timer\\build\\game-lap-timer.rbxl";
	const studios = [
		// The user's own Studio, on the main checkout's place.
		{
			pid: 60720,
			commandLine: `"${exe}" --task EditFile --localPlaceFile "\\\\wsl.localhost\\Ubuntu\\home\\dev\\ROBLOX\\build\\game.rbxl"`,
		},
		// The agent's Studio; Windows may report a path in another case.
		{ pid: 43788, commandLine: `"${exe}" --task EditFile --localPlaceFile "${agentPlace.toUpperCase()}"` },
		// Another agent whose name starts the same way.
		{
			pid: 50000,
			commandLine: `"${exe}" --task EditFile --localPlaceFile "${agentPlace.replaceAll("lap-timer", "lap-timer-2")}"`,
		},
		// A Studio whose command line Windows does not show.
		{ pid: 51000, commandLine: undefined },
	];

	it("matches only the Studio on the agent's place file", () => {
		assert.deepEqual(matchStudios(studios, agentPlace), [43788]);
	});

	it("parses PowerShell's JSON for one Studio, several, or none", () => {
		assert.deepEqual(parseStudioProcesses(""), []);
		assert.deepEqual(parseStudioProcesses('{"ProcessId":5,"CommandLine":"x"}'), [{ pid: 5, commandLine: "x" }]);
		assert.deepEqual(
			parseStudioProcesses('[{"ProcessId":5,"CommandLine":null},{"ProcessId":6,"CommandLine":"y"}]'),
			[
				{ pid: 5, commandLine: undefined },
				{ pid: 6, commandLine: "y" },
			],
		);
	});

	it("finds the Studio executable from the registry", () => {
		const output = `
HKEY_CURRENT_USER\\Software\\Roblox\\RobloxStudio
    ContentFolder    REG_SZ    C:\\Users\\dev\\AppData\\Local\\Roblox\\Versions\\version-1\\content\\
`;
		assert.equal(studioExecutableFrom(output), exe);
		assert.equal(
			studioExecutableFrom("ERROR: The system was unable to find the specified registry key"),
			undefined,
		);
	});

	it("quotes paths with apostrophes for PowerShell", () => {
		const command = launchStudioCommand("C:\\O'Neil\\RobloxStudioBeta.exe", "C:\\O'Neil\\game.rbxl");
		assert.ok(command.includes("-FilePath 'C:\\O''Neil\\RobloxStudioBeta.exe'"), command);
		assert.ok(command.includes(`'"C:\\O''Neil\\game.rbxl"'`), command);
	});
});

describe("windowsProgram", () => {
	const files = new Set([
		"/mnt/c/Windows/System32/cmd.exe",
		"/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe",
	]);
	const exists = (file: string): boolean => files.has(file);

	it("runs a program by name when PATH has it", () => {
		assert.equal(windowsProgram("cmd.exe", "/usr/bin:/mnt/c/Windows/System32", exists), "cmd.exe");
	});

	it("finds a program in the Windows folders when PATH lacks them", () => {
		assert.equal(windowsProgram("cmd.exe", "/usr/bin", exists), "/mnt/c/Windows/System32/cmd.exe");
		assert.equal(
			windowsProgram("powershell.exe", undefined, exists),
			"/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe",
		);
	});

	it("keeps the bare name of a program that is nowhere", () => {
		assert.equal(windowsProgram("reg.exe", "/usr/bin", exists), "reg.exe");
	});
});

describe("launch lock", () => {
	const now = 1_000_000_000;
	const alive = (pid: number): boolean => pid === 1;

	it("is stale when unreadable, when its holder is gone, or when it is too old", () => {
		assert.equal(lockIsStale(undefined, now, alive), true);
		assert.equal(lockIsStale({ pid: 2, at: now }, now, alive), true);
		assert.equal(lockIsStale({ pid: 1, at: now - STUDIO_TIMEOUT_MS - 60_001 }, now, alive), true);
	});

	it("is held while its holder is alive and within the start time", () => {
		assert.equal(lockIsStale({ pid: 1, at: now - STUDIO_TIMEOUT_MS }, now, alive), false);
	});

	it("parses only a complete holder", () => {
		assert.deepEqual(parseLockHolder({ pid: 1, at: 2 }), { pid: 1, at: 2 });
		assert.equal(parseLockHolder({ pid: 1 }), undefined);
		assert.equal(parseLockHolder("1"), undefined);
	});
});

describe("outRoots", () => {
	it("lists the instance paths that out/ folders map to, nested ones included", () => {
		const project = {
			name: "game",
			tree: {
				$className: "DataModel",
				ServerScriptService: { $className: "ServerScriptService", TS: { $path: "out/server" } },
				ReplicatedStorage: {
					$className: "ReplicatedStorage",
					TS: { $path: "out/shared" },
					Models: { $path: "place/replicated-models" },
					rbxts_include: { $path: "include", node_modules: { $className: "Folder" } },
				},
				StarterPlayer: {
					$className: "StarterPlayer",
					StarterPlayerScripts: { $className: "StarterPlayerScripts", TS: { $path: "out/client" } },
				},
			},
		};
		assert.deepEqual(outRoots(project), [
			["ServerScriptService", "TS"],
			["ReplicatedStorage", "TS"],
			["StarterPlayer", "StarterPlayerScripts", "TS"],
		]);
		assert.deepEqual(outRoots(undefined), []);
	});
});

describe("collectScripts", () => {
	const sourcemap = {
		name: "game",
		className: "DataModel",
		children: [
			{
				name: "ServerScriptService",
				className: "ServerScriptService",
				children: [
					{
						name: "TS",
						className: "Folder",
						filePaths: ["out/server"],
						children: [{ name: "main", className: "Script", filePaths: ["out/server/main.server.luau"] }],
					},
				],
			},
			{
				name: "ReplicatedStorage",
				className: "ReplicatedStorage",
				children: [
					{ name: "Promise", className: "ModuleScript", filePaths: ["include/Promise.lua"] },
					{ name: "broken", children: [] },
				],
			},
		],
	};

	it("collects every script backed by an out/ file, below the data model, with LF line endings", () => {
		const read: string[] = [];
		const scripts = collectScripts(sourcemap, (file) => {
			read.push(file);
			return "print('a')\r\nprint('b')\r\n";
		});
		assert.deepEqual(read, ["out/server/main.server.luau"]);
		assert.deepEqual(scripts, [
			{
				path: [
					{ name: "ServerScriptService", className: "ServerScriptService" },
					{ name: "TS", className: "Folder" },
					{ name: "main", className: "Script" },
				],
				source: "print('a')\nprint('b')\n",
			},
		]);
	});
});

describe("sync server", () => {
	let worktree = "";

	before(() => {
		worktree = tempDir();
		const write = (file: string, content: string): void => {
			fs.mkdirSync(path.dirname(path.join(worktree, file)), { recursive: true });
			fs.writeFileSync(path.join(worktree, file), content);
		};
		write(
			"default.project.json",
			JSON.stringify({
				name: "fixture",
				tree: {
					$className: "DataModel",
					ServerScriptService: { $className: "ServerScriptService", TS: { $path: "out/server" } },
					ReplicatedStorage: {
						$className: "ReplicatedStorage",
						TS: { $path: "out/shared" },
						Packages: { $path: "packages" },
					},
				},
			}),
		);
		write("out/server/main.server.luau", "print('a')\r\nprint('b')\r\n");
		write("out/shared/util.luau", "return {}\n");
		write("out/shared/nested/init.luau", "return 1\n");
		write("packages/lib.luau", "return 2\n");
	});

	after(() => {
		fs.rmSync(worktree, { recursive: true, force: true });
	});

	async function fetchSnapshot(compilerRunning: boolean): Promise<unknown> {
		const server = createSyncServer(worktree, "fixture-agent", () => compilerRunning);
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		try {
			const address = server.address();
			assert.ok(address !== null && typeof address === "object");
			const response = await fetch(`http://127.0.0.1:${String(address.port)}/`);
			assert.equal(response.status, 200);
			const body: unknown = await response.json();
			return body;
		} finally {
			server.close();
		}
	}

	const step = (name: string, className: string): Step => ({ name, className });
	const shared = [step("ReplicatedStorage", "ReplicatedStorage"), step("TS", "Folder")];
	const expected: Snapshot = {
		name: "fixture-agent",
		roots: [
			["ServerScriptService", "TS"],
			["ReplicatedStorage", "TS"],
		],
		// In sourcemap order: Rojo sorts children by name.
		scripts: [
			{ path: [...shared, step("nested", "ModuleScript")], source: "return 1\n" },
			{ path: [...shared, step("util", "ModuleScript")], source: "return {}\n" },
			{
				path: [
					step("ServerScriptService", "ServerScriptService"),
					step("TS", "Folder"),
					step("main", "Script"),
				],
				source: "print('a')\nprint('b')\n",
			},
		],
	};

	it("answers with the compiled scripts from rojo sourcemap, and the folders out/ maps to", async () => {
		assert.deepEqual(await fetchSnapshot(true), expected);
	});

	it("warns when the compiler is not running", async () => {
		assert.deepEqual(await fetchSnapshot(false), { ...expected, warning: compilerWarning("fixture-agent") });
	});
});

describe("status", () => {
	const up = { watch: true, sync: true, studio: true };

	it("describes a healthy agent, and each kind of trouble", () => {
		const ready = { studioId: "s1", ready: true };
		assert.equal(describeHealth(up, ready, new Set(["s1"])), "watch, sync, studio");
		assert.equal(describeHealth(up, ready, undefined), "watch, sync, studio");
		assert.equal(describeHealth(up, ready, new Set(["s2"])), "watch, sync, studio (not in MCP)");
		assert.equal(
			describeHealth({ watch: false, sync: false, studio: false }, ready, undefined),
			"watch DOWN, sync DOWN, studio DOWN",
		);
		assert.equal(
			describeHealth(up, { studioId: "s1" }, new Set(["s1"])),
			"watch, sync, studio, NOT READY: run 'up' or 'reload' again",
		);
	});

	it("pads table columns to their widest cell", () => {
		assert.deepEqual(
			formatTable([
				["agent", "port"],
				["lap-timer", "4000"],
			]),
			["agent      port", "lap-timer  4000"],
		);
	});
});

describe("pullCode", () => {
	it("calls the pull with the port and name, or reports the sync code missing", () => {
		const code = pullCode(45651, "lap-timer");
		assert.ok(code.includes('return _G.AgentSync.pull(45651, "lap-timer")'), code);
		assert.ok(code.includes('return "AGENT_SYNC_MISSING"'), code);
		assert.throws(() => pullCode(1, 'x") os.exit() --'), /agent name must match/);
	});
});
