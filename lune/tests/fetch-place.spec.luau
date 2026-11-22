--!strict
--[[
	lib/placeFetch.luau, the capture step of `npm run place:fetch`: which
	files it writes and deletes under place/. Runs on an in-memory place and
	writes into a scratch folder under .cache/; the download is left out.
]]

local fs = require("@lune/fs")
local roblox = require("@lune/roblox")

local placeFetch = require("../lib/placeFetch")

local Instance = roblox.Instance

local SCRATCH_ROOT = ".cache/lune-tests"

local function expectEqual(actual: any, expected: any, label: string)
	if actual ~= expected then
		error(`{label}: expected {tostring(expected)}, got {tostring(actual)}`, 2)
	end
end

local function sorted(names: { string }): string
	table.sort(names)
	return table.concat(names, ",")
end

-- Runs `body` with a fresh scratch folder, and removes the folder afterwards.
local function withScratch(body: (dir: string) -> ())
	local dir = `{SCRATCH_ROOT}/fetch-place-{os.time()}-{math.random(1, 1e9)}`
	fs.writeDir(dir)
	local ok, message = pcall(body, dir)
	fs.removeDir(dir)
	if not ok then
		error(message, 0)
	end
end

local function config(dir: string): placeFetch.Config
	return {
		placeDir = dir,
		services = { "Workspace", "Lighting" },
		modelFolders = {
			{ service = "ReplicatedStorage", folder = "Models", dir = `{dir}/replicated-models` },
			{ service = "ServerStorage", folder = "Models", dir = `{dir}/server-models` },
		},
		log = function() end,
	}
end

local function add(className: string, name: string, parent: roblox.Instance): roblox.Instance
	local instance = Instance.new(className)
	instance.Name = name
	instance.Parent = parent
	return instance
end

-- A place like a game's: content in Workspace and Lighting, and models in both Models folders.
local function samplePlace(withServerModels: boolean): roblox.DataModel
	local game = Instance.new("DataModel") :: any
	add("Part", "Floor", game:GetService("Workspace"))
	add("Folder", "Props", game:GetService("Workspace"))
	add("Sky", "Sky", game:GetService("Lighting"))
	local replicated = add("Folder", "Models", game:GetService("ReplicatedStorage"))
	local crate = add("Model", "Crate", replicated)
	add("Part", "Body", crate)
	add("Model", "Lamp", replicated)
	if withServerModels then
		local server = add("Folder", "Models", game:GetService("ServerStorage"))
		add("Model", "Spawner", server)
	end
	return game
end

local function load(file: string): roblox.Instance
	local instances = roblox.deserializeModel(fs.readFile(file))
	expectEqual(#instances, 1, `instances in {file}`)
	return instances[1]
end

local cases = {}

table.insert(cases, {
	name = "saves each onboarded service whole, and each Models child as its own file",
	run = function()
		withScratch(function(dir)
			placeFetch.capture(samplePlace(true), config(dir))
			expectEqual(
				sorted(fs.readDir(dir)),
				"Lighting.rbxm,Workspace.rbxm,replicated-models,server-models",
				"place/"
			)
			expectEqual(sorted(fs.readDir(`{dir}/replicated-models`)), "Crate.rbxm,Lamp.rbxm", "replicated-models/")
			expectEqual(sorted(fs.readDir(`{dir}/server-models`)), "Spawner.rbxm", "server-models/")
		end)
	end,
})

table.insert(cases, {
	name = "writes files that load back with the same instances",
	run = function()
		withScratch(function(dir)
			placeFetch.capture(samplePlace(true), config(dir))
			local workspace = load(`{dir}/Workspace.rbxm`)
			expectEqual(workspace.ClassName, "Workspace", "Workspace class")
			expectEqual(workspace:FindFirstChild("Floor") ~= nil, true, "Workspace.Floor")
			expectEqual(workspace:FindFirstChild("Props") ~= nil, true, "Workspace.Props")
			expectEqual(load(`{dir}/Lighting.rbxm`):FindFirstChild("Sky") ~= nil, true, "Lighting.Sky")
			local crate = load(`{dir}/replicated-models/Crate.rbxm`)
			expectEqual(crate.ClassName, "Model", "Crate class")
			expectEqual(crate:FindFirstChild("Body") ~= nil, true, "Crate.Body")
		end)
	end,
})

table.insert(cases, {
	name = "deletes model files that are no longer in the place, and keeps other files",
	run = function()
		withScratch(function(dir)
			fs.writeDir(`{dir}/replicated-models`)
			fs.writeFile(`{dir}/replicated-models/Removed.rbxm`, "old")
			fs.writeFile(`{dir}/replicated-models/Removed.rbxmx`, "old")
			fs.writeFile(`{dir}/replicated-models/notes.md`, "keep")
			fs.writeFile(`{dir}/Teams.rbxm`, "not onboarded")
			placeFetch.capture(samplePlace(true), config(dir))
			expectEqual(
				sorted(fs.readDir(`{dir}/replicated-models`)),
				"Crate.rbxm,Lamp.rbxm,notes.md",
				"replicated-models/"
			)
			expectEqual(fs.isFile(`{dir}/Teams.rbxm`), true, "a file outside the model folders")
		end)
	end,
})

table.insert(cases, {
	name = "leaves the directory of a Models folder the place lacks empty",
	run = function()
		withScratch(function(dir)
			fs.writeDir(`{dir}/server-models`)
			fs.writeFile(`{dir}/server-models/Spawner.rbxm`, "old")
			local skipped: { string } = {}
			local options = config(dir)
			options.log = function(message)
				if string.find(message, "^Skipping") then
					table.insert(skipped, message)
				end
			end
			placeFetch.capture(samplePlace(false), options)
			expectEqual(#fs.readDir(`{dir}/server-models`), 0, "server-models/ emptied")
			expectEqual(skipped[1], "Skipping ServerStorage.Models: not found in the place.", "skip message")
		end)
	end,
})

table.insert(cases, {
	name = "refuses children whose files would collide, ignoring case, and writes nothing",
	run = function()
		withScratch(function(dir)
			fs.writeDir(`{dir}/replicated-models`)
			fs.writeFile(`{dir}/replicated-models/Crate.rbxm`, "old")
			local game = samplePlace(true)
			local replicated = game:GetService("ReplicatedStorage"):FindFirstChild("Models") :: roblox.Instance
			add("Model", "Crate", replicated)
			add("Model", "lamp", replicated)
			add("Model", "LAMP", replicated)
			local problems = placeFetch.nameProblems(game, config(dir))
			expectEqual(
				sorted(problems),
				'ReplicatedStorage.Models: more than one child is named "Crate" (ignoring case),'
					.. 'ReplicatedStorage.Models: more than one child is named "Lamp" (ignoring case)',
				"problems"
			)
			local ok, message = pcall(placeFetch.capture, game, config(dir))
			expectEqual(ok, false, "capture fails")
			expectEqual(string.find(tostring(message), "Nothing was written", 1, true) ~= nil, true, "message")
			expectEqual(sorted(fs.readDir(dir)), "replicated-models", "place/ untouched")
			expectEqual(fs.readFile(`{dir}/replicated-models/Crate.rbxm`), "old", "old file kept")
		end)
	end,
})

table.insert(cases, {
	name = "refuses names that cannot be file names",
	run = function()
		local game = samplePlace(true)
		local server = game:GetService("ServerStorage"):FindFirstChild("Models") :: roblox.Instance
		for _, name in { "", "a/b", "a\\b", "What?", "Tab\t", "Trailing.", "Trailing " } do
			add("Model", name, server)
		end
		local problems = placeFetch.nameProblems(game, config(SCRATCH_ROOT))
		expectEqual(#problems, 7, "problems")
		expectEqual(problems[1], 'ServerStorage.Models: "" is empty', "empty name")
		expectEqual(problems[2], 'ServerStorage.Models: "a/b" contains a path separator', "separator")
	end,
})

table.insert(cases, {
	name = "finds no problems in a place whose children can all be saved",
	run = function()
		expectEqual(#placeFetch.nameProblems(samplePlace(true), config(SCRATCH_ROOT)), 0, "problems")
	end,
})

table.insert(cases, {
	name = "leaves a generated child out of its service's file and logs it",
	run = function()
		withScratch(function(dir)
			local game = samplePlace(true)
			local world = game:GetService("Workspace")
			add("Model", "Room", world)
			local logged: { string } = {}
			local settings = config(dir)
			settings.generated = { { service = "Workspace", child = "Room" } }
			settings.log = function(message)
				table.insert(logged, message)
			end
			placeFetch.capture(game, settings)
			local saved = load(`{dir}/Workspace.rbxm`)
			local names: { string } = {}
			for _, child in saved:GetChildren() do
				table.insert(names, child.Name)
			end
			expectEqual(table.find(names, "Room"), nil, "Room")
			expectEqual(table.find(names, "Floor") ~= nil, true, "Floor")
			expectEqual(table.find(logged, "Leaving out Workspace.Room: it is generated."), 1, "generated log")
		end)
	end,
})

return cases
