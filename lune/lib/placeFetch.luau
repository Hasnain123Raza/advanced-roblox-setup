--!strict
--[[
	The capture step of `npm run place:fetch` (lune/fetch-place.luau): saves a
	place's onboarded services and the children of its `Models` folders as
	.rbxm files. Takes the place as an argument and writes only under
	`config.placeDir`, so lune/tests/fetch-place.spec.luau can run it on an
	in-memory place.
]]

local fs = require("@lune/fs")
local roblox = require("@lune/roblox")

export type ModelFolder = {
	-- The service holding the folder, e.g. "ReplicatedStorage".
	service: string,
	-- The folder's name in that service, e.g. "Models".
	folder: string,
	-- Where its children are saved, one .rbxm each; its old .rbxm files are deleted first.
	dir: string,
}

export type Config = {
	placeDir: string,
	-- Services saved whole, as `{placeDir}/{service}.rbxm`.
	services: { string },
	modelFolders: { ModelFolder },
	log: (message: string) -> (),
}

local placeFetch = {}

-- Creates `dir`, or deletes the .rbxm and .rbxmx files in it.
local function clearFolder(dir: string)
	if not fs.isDir(dir) then
		fs.writeDir(dir)
		return
	end
	for _, name in fs.readDir(dir) do
		if string.match(name, "%.rbxmx?$") then
			fs.removeFile(`{dir}/{name}`)
		end
	end
end

--[[
	Saves the services in `config.services` and the children of each folder
	in `config.modelFolders`. A child's file is named after it. A missing
	folder leaves its directory empty.
]]
function placeFetch.capture(game: roblox.DataModel, config: Config)
	if not fs.isDir(config.placeDir) then
		fs.writeDir(config.placeDir)
	end

	for _, serviceName in config.services do
		config.log(`Saving {serviceName}...`)
		local service = game:GetService(serviceName)
		fs.writeFile(`{config.placeDir}/{serviceName}.rbxm`, roblox.serializeModel({ service }))
	end

	for _, entry in config.modelFolders do
		clearFolder(entry.dir)
		local folder = game:GetService(entry.service):FindFirstChild(entry.folder)
		if folder == nil then
			config.log(`Skipping {entry.service}.{entry.folder}: not found in the place.`)
			continue
		end
		for _, child in folder:GetChildren() do
			config.log(`Saving {entry.service}.{entry.folder}.{child.Name}...`)
			fs.writeFile(`{entry.dir}/{child.Name}.rbxm`, roblox.serializeModel({ child }))
		end
	end
end

return placeFetch
