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

export type Generated = { service: string, child: string }

export type Config = {
	placeDir: string,
	-- Services saved whole, as `{placeDir}/{service}.rbxm`.
	services: { string },
	modelFolders: { ModelFolder },
	-- Children of a saved service that a generator writes to their own file; left out of the capture.
	generated: { Generated }?,
	log: (message: string) -> (),
}

local placeFetch = {}

-- Why a child's name cannot be its file name: it would leave its folder, or not
-- check out on Windows (`< > : " | ? *`, control characters, a trailing dot
-- or space).
local function fileNameProblem(name: string): string?
	if name == "" then
		return "is empty"
	end
	if string.find(name, "[/\\]") then
		return "contains a path separator"
	end
	if string.find(name, '[<>:"|?*%c]') then
		return "contains a character Windows does not allow in file names"
	end
	if string.find(name, "[%. ]$") then
		return "ends with a dot or a space"
	end
	return nil
end

--[[
	Lists the children of the `config.modelFolders` whose file would be lost
	or misplaced: two children with the same name, ignoring case (the second
	file would overwrite the first, on Windows and macOS also when only the
	case differs), and names that cannot be file names. Empty when every
	child can be saved.
]]
function placeFetch.nameProblems(game: roblox.DataModel, config: Config): { string }
	local problems: { string } = {}
	for _, entry in config.modelFolders do
		local folder = game:GetService(entry.service):FindFirstChild(entry.folder)
		if folder == nil then
			continue
		end
		local path = `{entry.service}.{entry.folder}`
		local seen: { [string]: string } = {}
		local reported: { [string]: boolean } = {}
		for _, child in folder:GetChildren() do
			local problem = fileNameProblem(child.Name)
			if problem ~= nil then
				table.insert(problems, `{path}: "{child.Name}" {problem}`)
				continue
			end
			local key = string.lower(child.Name)
			local first = seen[key]
			if first == nil then
				seen[key] = child.Name
			elseif not reported[key] then
				reported[key] = true
				table.insert(problems, `{path}: more than one child is named "{first}" (ignoring case)`)
			end
		end
	end
	return problems
end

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
	folder leaves its directory empty. Errors before writing anything when
	`placeFetch.nameProblems` finds a child that cannot be saved.
]]
function placeFetch.capture(game: roblox.DataModel, config: Config)
	local problems = placeFetch.nameProblems(game, config)
	if #problems > 0 then
		error(`Nothing was written. Rename these in Studio and save the place:\n  {table.concat(problems, "\n  ")}`, 0)
	end

	if not fs.isDir(config.placeDir) then
		fs.writeDir(config.placeDir)
	end

	for _, entry in config.generated or {} do
		local service = game:GetService(entry.service)
		for _, child in service:GetChildren() do
			if child.Name == entry.child then
				config.log(`Leaving out {entry.service}.{entry.child}: it is generated.`)
				child.Parent = nil
			end
		end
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
