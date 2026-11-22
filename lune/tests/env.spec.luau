--!strict
--[[
	lib/env.luau: reading `.env` text, and which value wins.
]]

local env = require("../lib/env")

local function expectEqual(actual: any, expected: any, label: string)
	if actual ~= expected then
		error(`{label}: expected {tostring(expected)}, got {tostring(actual)}`, 2)
	end
end

local function count(values: { [string]: string }): number
	local total = 0
	for _ in values do
		total += 1
	end
	return total
end

local cases = {}

table.insert(cases, {
	name = "parses KEY=value lines, skipping blank lines and comments",
	run = function()
		local values = env.parse("# Roblox\n\nROBLOX_PLACE_ID=123\n  # indented comment\n   \nROBLOX_UNIVERSE_ID=456\n")
		expectEqual(values.ROBLOX_PLACE_ID, "123", "first key")
		expectEqual(values.ROBLOX_UNIVERSE_ID, "456", "second key")
		expectEqual(count(values), 2, "key count")
	end,
})

table.insert(cases, {
	name = "trims spaces around keys and values, and reads CRLF files",
	run = function()
		local values = env.parse("  A_KEY  =  some value  \r\nB=2\r\n")
		expectEqual(values.A_KEY, "some value", "spaced value")
		expectEqual(values.B, "2", "CRLF line")
	end,
})

table.insert(cases, {
	name = "removes one pair of matching quotes, and keeps = inside a value",
	run = function()
		local values = env.parse('D="double quoted"\nS=\'single quoted\'\nM="mismatched\'\nE=a=b=c\nN=""\n')
		expectEqual(values.D, "double quoted", "double quotes")
		expectEqual(values.S, "single quoted", "single quotes")
		expectEqual(values.M, "\"mismatched'", "mismatched quotes kept")
		expectEqual(values.E, "a=b=c", "equals signs")
		expectEqual(values.N, "", "empty quoted value")
	end,
})

table.insert(cases, {
	name = "ignores lines that are not assignments",
	run = function()
		local values = env.parse("export\nnot a line\n=value\nGOOD=1\n")
		expectEqual(values.GOOD, "1", "valid line")
		expectEqual(count(values), 1, "key count")
	end,
})

table.insert(cases, {
	name = "prefers the process environment, then the file, and treats empty as unset",
	run = function()
		local fromFile = { KEY = "file", ONLY_FILE = "file", EMPTY_BOTH = "" }
		expectEqual(env.resolve("KEY", { KEY = "shell" }, fromFile), "shell", "shell wins")
		expectEqual(env.resolve("KEY", { KEY = "" }, fromFile), "file", "empty shell value falls back")
		expectEqual(env.resolve("ONLY_FILE", {}, fromFile), "file", "file only")
		expectEqual(env.resolve("EMPTY_BOTH", { EMPTY_BOTH = "" }, fromFile), nil, "empty everywhere")
		expectEqual(env.resolve("MISSING", {}, fromFile), nil, "missing")
	end,
})

return cases
