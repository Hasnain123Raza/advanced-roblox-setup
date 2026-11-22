--!strict
--[[
	GitHub calls for the issue commands (issue-file, issue-status), through
	the GitHub CLI `gh` in this repository. Board fields and options are
	looked up by name, so no ids are stored here. The board is described in
	"Work tracking" in AGENTS.md; `gh project` needs the token's `project`
	scope. The board itself is not assumed: `boardItem` reads
	`GH_PROJECT_OWNER` and `GH_PROJECT_NUMBER` from the environment (see
	`lib/env`) when it is called, so filing an issue and dry runs work
	without any board configuration.
]]

local process = require("@lune/process")
local serde = require("@lune/serde")

local env = require("./env")
local openCloud = require("./openCloud")

local github = {}

--- Runs `gh` with `args` (and `stdin`), and returns its output; stops the script if it fails.
function github.gh(args: { string }, stdin: string?): string
	local result = process.exec("gh", args, if stdin then { stdio = { stdin = stdin } } else nil)
	if not result.ok then
		return openCloud.fail(`gh {table.concat(args, " ")} failed:\n{result.stderr}`)
	end
	return result.stdout
end

--- Runs `gh` and decodes its JSON output.
function github.json(args: { string }): any
	return serde.decode("json", github.gh(args))
end

--- The issue number in a `gh issue create` URL, or nil.
function github.numberFromUrl(url: string): number?
	local digits = string.match(url, "/issues/(%d+)%s*$")
	return if digits then tonumber(digits) else nil
end

--[[
	Opens an issue with `body` and `labels`; returns its number and URL. The
	body goes through stdin, so it never appears in a process list.
]]
function github.createIssue(title: string, body: string, labels: { string }): (number, string)
	local args = { "issue", "create", "--title", title, "--body-file", "-" }
	for _, label in labels do
		table.insert(args, "--label")
		table.insert(args, label)
	end
	local url = string.gsub(github.gh(args, body), "%s+$", "")
	local number = github.numberFromUrl(url) or openCloud.fail(`Could not read the issue number from: {url}`)
	return number, url
end

--- Makes issue `child` a sub-issue of `parent`.
function github.addSubIssue(parent: number, child: number)
	-- The REST call wants the child's database id, not its number. gh fills {owner}/{repo} from this checkout.
	local childId = github.gh({ "api", `repos/\{owner}/\{repo}/issues/{child}`, "--jq", ".id" })
	github.gh({
		"api",
		"--method",
		"POST",
		`repos/\{owner}/\{repo}/issues/{parent}/sub_issues`,
		"-F",
		`sub_issue_id={(string.gsub(childId, "%s+$", ""))}`,
	})
end

export type BoardItem = {
	-- Sets a single-select field (Status, Priority) to the option with this name.
	setOption: (fieldName: string, optionName: string) -> (),
	-- Sets a number field.
	setNumber: (fieldName: string, value: number) -> (),
}

export type BoardConfig = { owner: string, project: string }

--- The board named by `values`, or nil when either board variable is missing or empty.
function github.boardConfig(values: { [string]: string? }): BoardConfig?
	local owner = values.GH_PROJECT_OWNER
	local project = values.GH_PROJECT_NUMBER
	if owner == nil or owner == "" or project == nil or project == "" then
		return nil
	end
	return { owner = owner, project = project }
end

--- The board named by the process environment (or `.env`), or nil when its variables are not set.
function github.readBoardConfig(): BoardConfig?
	return github.boardConfig({
		GH_PROJECT_OWNER = env.get("GH_PROJECT_OWNER"),
		GH_PROJECT_NUMBER = env.get("GH_PROJECT_NUMBER"),
	})
end

--[[
	Puts issue `number` on the board (or finds it there: adding twice is
	harmless) and returns a handle to set its fields. The board is read
	from `GH_PROJECT_OWNER` and `GH_PROJECT_NUMBER` at call time, so a
	project built from this template sets those to its own board. A field
	or option the board does not have only prints a warning. Fails when the
	board variables are not set: callers that can file without a board must check
	`readBoardConfig` first (see lune/issue-file.luau).
]]
function github.boardItem(number: number): BoardItem
	local config = github.readBoardConfig()
	if config == nil then
		return openCloud.fail(
			"GH_PROJECT_OWNER and GH_PROJECT_NUMBER must both be set: name the GitHub Project of the board (see AGENTS.md, Work tracking)."
		)
	end
	local owner, project = config.owner, config.project
	local projectId = github.json({ "project", "view", project, "--owner", owner, "--format", "json" }).id
	local url =
		string.gsub(github.gh({ "issue", "view", tostring(number), "--json", "url", "--jq", ".url" }), "%s+$", "")
	local item = github.json({ "project", "item-add", project, "--owner", owner, "--url", url, "--format", "json" })
	local fields = github.json({ "project", "field-list", project, "--owner", owner, "--format", "json" }).fields

	local function field(name: string): any?
		for _, candidate in fields do
			if candidate.name == name then
				return candidate
			end
		end
		print(`Warning: the board has no field '{name}'; set it by hand.`)
		return nil
	end
	local function edit(fieldId: string, valueArgs: { string })
		local args = { "project", "item-edit", "--id", item.id, "--project-id", projectId, "--field-id", fieldId }
		for _, arg in valueArgs do
			table.insert(args, arg)
		end
		github.gh(args)
	end

	return {
		setOption = function(fieldName: string, optionName: string)
			local found = field(fieldName)
			if found == nil then
				return
			end
			for _, option in found.options or {} do
				if option.name == optionName then
					edit(found.id, { "--single-select-option-id", option.id })
					return
				end
			end
			print(`Warning: the board's {fieldName} has no option '{optionName}'; set it by hand.`)
		end,
		setNumber = function(fieldName: string, value: number)
			local found = field(fieldName)
			if found then
				edit(found.id, { "--number", tostring(value) })
			end
		end,
	}
end

return github
