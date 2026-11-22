--!strict
--[[
	tasks/agent-sync.luau: how a pull changes the place. Runs the real file
	against an in-memory place; only the HTTP fetch is left out.
]]

local roblox = require("@lune/roblox")

local robloxTask = require("../lib/robloxTask")

local Instance = roblox.Instance

local TASK = "tasks/agent-sync.luau"
local NAME = "lap-timer"
local ROOTS = { { "ServerScriptService", "TS" }, { "ReplicatedStorage", "TS" } }

type Entry = { path: { { name: string, className: string } }, source: string }

-- An entry from "Name:Class/Name:Class/..." and its source.
local function entry(spec: string, source: string): Entry
	local path = {}
	for step in string.gmatch(spec, "[^/]+") do
		local name, className = string.match(step, "^(.-):(.+)$")
		assert(name ~= nil and className ~= nil, `bad step '{step}'`)
		table.insert(path, { name = name, className = className })
	end
	return { path = path, source = source }
end

local function snapshot(entries: { Entry }, overrides: { [string]: any }?): { [string]: any }
	local value: { [string]: any } = { name = NAME, roots = ROOTS, scripts = entries }
	for key, override in overrides or {} do
		value[key] = override
	end
	return value
end

local MAIN = "ServerScriptService:ServerScriptService/TS:Folder/main:Script"
local MATH = "ReplicatedStorage:ReplicatedStorage/TS:Folder/util:Folder/math:ModuleScript"

local function load(): (any, any)
	local loaded = robloxTask.load(TASK)
	assert(loaded.returned == "AgentSync loaded into the Edit data model.", "unexpected load result")
	return loaded.game, loaded.globals.AgentSync
end

-- The instance at "Service/Child/...", or nil.
local function find(game: any, path: string): any
	local node: any = nil
	for name in string.gmatch(path, "[^/]+") do
		node = if node == nil then game:FindService(name) else node:FindFirstChild(name)
		if node == nil then
			return nil
		end
	end
	return node
end

local function expectEqual(actual: any, expected: any, label: string)
	if actual ~= expected then
		error(`{label}: expected {tostring(expected)}, got {tostring(actual)}`, 2)
	end
end

local function expectCounts(result: any, expected: { [string]: number })
	for _, key in { "changed", "created", "replaced", "deleted", "unchanged" } do
		expectEqual(result.counts[key], expected[key] or 0, key)
	end
end

local cases = {}

table.insert(cases, {
	name = "creates new scripts and the folders above them",
	run = function()
		local game, AgentSync = load()
		local result = AgentSync.apply(snapshot({ entry(MAIN, "print(1)"), entry(MATH, "return 1") }), NAME)
		expectCounts(result, { created = 5, changed = 2 })
		expectEqual(find(game, "ServerScriptService/TS/main").ClassName, "Script", "main class")
		expectEqual(find(game, "ServerScriptService/TS/main").Source, "print(1)", "main source")
		expectEqual(find(game, "ReplicatedStorage/TS/util").ClassName, "Folder", "util class")
		expectEqual(find(game, "ReplicatedStorage/TS/util/math").Source, "return 1", "math source")
		expectEqual(result.listed[1], "ServerScriptService.TS.main", "first listed")
		expectEqual(result.listed[2], "ReplicatedStorage.TS.util.math", "second listed")
	end,
})

table.insert(cases, {
	name = "changes nothing when the place already matches",
	run = function()
		local _, AgentSync = load()
		local entries = { entry(MAIN, "print(1)"), entry(MATH, "return 1") }
		AgentSync.apply(snapshot(entries), NAME)
		local result = AgentSync.apply(snapshot(entries), NAME)
		expectCounts(result, { unchanged = 2 })
		expectEqual(#result.listed, 0, "listed")
	end,
})

table.insert(cases, {
	name = "writes only the scripts whose code changed",
	run = function()
		local game, AgentSync = load()
		AgentSync.apply(snapshot({ entry(MAIN, "print(1)"), entry(MATH, "return 1") }), NAME)
		local main = find(game, "ServerScriptService/TS/main")
		local result = AgentSync.apply(snapshot({ entry(MAIN, "print(2)"), entry(MATH, "return 1") }), NAME)
		expectCounts(result, { changed = 1, unchanged = 1 })
		expectEqual(find(game, "ServerScriptService/TS/main"), main, "same instance")
		expectEqual(main.Source, "print(2)", "main source")
		expectEqual(result.listed[1], "ServerScriptService.TS.main", "listed")
	end,
})

table.insert(cases, {
	name = "replaces a script whose class changed, keeping its children",
	run = function()
		local game, AgentSync = load()
		local parent = "ReplicatedStorage:ReplicatedStorage/TS:Folder/thing:"
		AgentSync.apply(
			snapshot({
				entry(`{parent}ModuleScript`, "return 1"),
				entry(`{parent}ModuleScript/child:ModuleScript`, "return 2"),
			}),
			NAME
		)
		local child = find(game, "ReplicatedStorage/TS/thing/child")
		local result = AgentSync.apply(
			snapshot({
				entry(`{parent}LocalScript`, "print(1)"),
				entry(`{parent}LocalScript/child:ModuleScript`, "return 2"),
			}),
			NAME
		)
		expectCounts(result, { replaced = 1, changed = 1, unchanged = 1 })
		expectEqual(find(game, "ReplicatedStorage/TS/thing").ClassName, "LocalScript", "thing class")
		expectEqual(find(game, "ReplicatedStorage/TS/thing").Source, "print(1)", "thing source")
		expectEqual(find(game, "ReplicatedStorage/TS/thing/child"), child, "child kept")
	end,
})

table.insert(cases, {
	name = "deletes scripts whose files are gone, and folders left empty",
	run = function()
		local game, AgentSync = load()
		AgentSync.apply(snapshot({ entry(MAIN, "print(1)"), entry(MATH, "return 1") }), NAME)
		local result = AgentSync.apply(snapshot({ entry(MAIN, "print(1)") }), NAME)
		expectCounts(result, { deleted = 1, unchanged = 1 })
		expectEqual(find(game, "ReplicatedStorage/TS/util"), nil, "empty folder")
		expectEqual(find(game, "ReplicatedStorage/TS/util/math"), nil, "deleted script")
		expectEqual(find(game, "ReplicatedStorage/TS") ~= nil, true, "root folder kept")
	end,
})

table.insert(cases, {
	name = "leaves everything else alone: other scripts, and non-script content in the folders",
	run = function()
		local game, AgentSync = load()
		AgentSync.apply(snapshot({ entry(MAIN, "print(1)") }), NAME)
		local manual = Instance.new("Script")
		manual.Name = "Manual"
		manual.Parent = game:GetService("ServerScriptService")
		local assets = Instance.new("Folder")
		assets.Name = "Assets"
		assets.Parent = find(game, "ServerScriptService/TS")
		local part = Instance.new("Part")
		part.Parent = assets

		local result = AgentSync.apply(snapshot({ entry(MAIN, "print(1)") }), NAME)
		expectCounts(result, { unchanged = 1 })
		expectEqual(find(game, "ServerScriptService/Manual"), manual, "script outside the roots")
		expectEqual(find(game, "ServerScriptService/TS/Assets/Part"), part, "non-script content")
	end,
})

table.insert(cases, {
	name = "refuses another agent's snapshot and changes nothing",
	run = function()
		local game, AgentSync = load()
		local ok, message = pcall(AgentSync.apply, snapshot({ entry(MAIN, "print(1)") }, { name = "other" }), NAME)
		expectEqual(ok, false, "refused")
		assert(string.find(tostring(message), "serves agent 'other', not 'lap-timer'", 1, true), tostring(message))
		expectEqual(find(game, "ServerScriptService/TS"), nil, "nothing created")
	end,
})

table.insert(cases, {
	name = "summarizes a pull: the warning first, then the counts, then at most 20 changed scripts",
	run = function()
		local _, AgentSync = load()
		local entries = {}
		for index = 1, 25 do
			table.insert(
				entries,
				entry(`ServerScriptService:ServerScriptService/TS:Folder/s{index}:Script`, "print(1)")
			)
		end
		local stale = snapshot(entries, { warning = "the compiler is not running" })
		local summary = AgentSync.summarize(stale, AgentSync.apply(stale, NAME), 0.1, 0.25)
		local lines = string.split(summary, "\n")
		expectEqual(lines[1], "WARNING: the compiler is not running", "warning line")
		expectEqual(
			lines[2],
			"Synced lap-timer: 25 changed, 26 created, 0 replaced, 0 deleted, 0 unchanged (fetch 0.10 s, total 0.25 s).",
			"counts line"
		)
		expectEqual(lines[3], "ServerScriptService.TS.s1", "first listed")
		expectEqual(#lines, 2 + 20 + 1, "line count")
		expectEqual(lines[#lines], "... and 5 more", "last line")

		local _, fresh = load()
		local quiet = snapshot({ entry(MAIN, "print(1)") })
		local unchanged = fresh.summarize(
			quiet,
			{ counts = { changed = 0, created = 0, replaced = 0, deleted = 0, unchanged = 1 }, listed = {} },
			0,
			0
		)
		expectEqual(string.sub(unchanged, 1, 7), "Synced ", "no warning without one")
	end,
})

return cases
