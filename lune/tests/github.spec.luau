--!strict
--[[
	lib/github.luau: only its pure part, `numberFromUrl`. The `gh` calls
	need the GitHub CLI and a board, so they are verified by a manual
	dry run, not here.
]]

local github = require("../lib/github")

local function expectEqual(actual: any, expected: any, label: string)
	if actual ~= expected then
		error(`{label}: expected {tostring(expected)}, got {tostring(actual)}`, 2)
	end
end

local cases = {}

table.insert(cases, {
	name = "boardConfig needs both board variables, non-empty",
	run = function()
		local config = github.boardConfig({ GH_PROJECT_OWNER = "owner", GH_PROJECT_NUMBER = "2" })
		if config == nil then
			error("both set: expected a config, got nil", 2)
		end
		expectEqual(config.owner, "owner", "owner")
		expectEqual(config.project, "2", "project")
		expectEqual(github.boardConfig({ GH_PROJECT_NUMBER = "2" }), nil, "owner missing")
		expectEqual(github.boardConfig({ GH_PROJECT_OWNER = "owner" }), nil, "project missing")
		expectEqual(github.boardConfig({}), nil, "both missing")
		expectEqual(github.boardConfig({ GH_PROJECT_OWNER = "", GH_PROJECT_NUMBER = "2" }), nil, "owner empty")
		expectEqual(github.boardConfig({ GH_PROJECT_OWNER = "owner", GH_PROJECT_NUMBER = "" }), nil, "project empty")
	end,
})

table.insert(cases, {
	name = "reads the issue number from a create URL",
	run = function()
		expectEqual(github.numberFromUrl("https://github.com/owner/repo/issues/42"), 42, "number")
		expectEqual(github.numberFromUrl("https://github.com/owner/repo/issues/42\n"), 42, "trailing newline")
		expectEqual(github.numberFromUrl("https://github.com/owner/repo/issues/abc"), nil, "no digits")
		expectEqual(github.numberFromUrl("https://github.com/owner/repo/pull/42"), nil, "pull request")
	end,
})

return cases
