--!strict
--[[
	Reads configuration from the process environment, falling back to a
	`.env` file in the working directory. Real environment variables win, so
	CI can set values without a `.env` file.
]]

local fs = require("@lune/fs")
local process = require("@lune/process")

local cache: { [string]: string }? = nil

local env = {}

--[[
	Parses the text of a `.env` file: `KEY=value` lines, with blank lines and
	`#` comments skipped and one pair of matching quotes removed from a value.
]]
function env.parse(text: string): { [string]: string }
	local values: { [string]: string } = {}
	for line in string.gmatch(text, "[^\r\n]+") do
		if string.match(line, "^%s*#") or string.match(line, "^%s*$") then
			continue
		end
		local key, value = string.match(line, "^%s*([%w_]+)%s*=%s*(.-)%s*$")
		if key and value then
			values[key] = string.match(value, '^"(.*)"$') or string.match(value, "^'(.*)'$") or value
		end
	end
	return values
end

--[[
	The value of `name`: from the process environment if it is set and not
	empty, otherwise from the `.env` values, otherwise nil.
]]
function env.resolve(name: string, environment: { [string]: string? }, fromFile: { [string]: string }): string?
	local value = environment[name]
	if value ~= nil and value ~= "" then
		return value
	end
	local fileValue = fromFile[name]
	if fileValue ~= nil and fileValue ~= "" then
		return fileValue
	end
	return nil
end

local function loadDotEnv(): { [string]: string }
	return if fs.isFile(".env") then env.parse(fs.readFile(".env")) else {}
end

--- Returns the value of `name`, or nil when it is unset or empty.
function env.get(name: string): string?
	if cache == nil then
		cache = loadDotEnv()
	end
	return env.resolve(name, process.env, cache :: { [string]: string })
end

--- Returns the value of `name`, or exits with an error explaining how to set it.
function env.require(name: string): string
	local value = env.get(name)
	if value == nil then
		print(`[error] {name} is not set. Add it to .env or export it in your shell.`)
		process.exit(1)
	end
	return value :: string
end

return env
