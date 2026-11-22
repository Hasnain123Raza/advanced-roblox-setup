--!strict
--[[
	Loads a tasks/ file, written to run inside Roblox, into Lune with a fresh
	in-memory place as `game` and its own `_G`, so its logic can be tested
	without Studio. Lune's roblox library models instances (create, parent,
	find, destroy, properties), not the engine: no HTTP, physics, or scripts
	running.
]]

local fs = require("@lune/fs")
local luau = require("@lune/luau")
local roblox = require("@lune/roblox")

export type Loaded = {
	-- The place the file sees as `game`.
	game: any,
	-- The file's `_G`.
	globals: { [string]: any },
	-- What the file returned.
	returned: any,
}

local function load(file: string): Loaded
	local game = roblox.Instance.new("DataModel")
	local globals: { [string]: any } = {}
	local chunk = luau.load(fs.readFile(file), {
		debugName = file,
		environment = { game = game, Instance = roblox.Instance, _G = globals },
	})
	return { game = game, globals = globals, returned = chunk() }
end

return { load = load }
