--!strict
--[[
	Files a GitHub issue in the board's standard shape, for agent runs (★
	decisions and follow-ups) and the developer. Sets the kind, source, and
	area labels, makes it a sub-issue of --parent, and puts it on the board
	with a Status. See "Work tracking" in AGENTS.md.

	A dry run by default: it prints the issue. Add --post to file it; the
	`Filed #N <url>` line is printed as soon as the issue exists, before
	the board step (which is skipped, with a warning, when the board
	variables are not set).

	Usage:
	  lune run issue-file decision --title "Question?" --default "choice" --option "other" [--option ...] [--why "..."]
	  lune run issue-file decision --title "..." --body-file <path>   (a decision list: `- [ ]` items, one per default)
	  lune run issue-file <kind> --title "..." (--body "..." | --body-file <path>)

	  kind          feature, bug, idea, ux, mobile, perf, decision, or tech-debt.
	  --title       For a decision, the question.
	  --default     Decision: the choice taken (★) until the developer decides.
	  --option      Decision: an alternative; repeat for each.
	  --why         Decision: why the default was taken.
	  --body        What and why; for a decision, extra context.
	  --body-file   The body from a file.
	  --source      agent (default) or dev.
	  --area        A free-form area name; becomes the `area: <value>` label.
	  --parent N    Make it a sub-issue of #N (a run's feature issue).
	  --report P    The report or brief it comes from, e.g. build/example-report.md.
	  --status S    Inbox (default), Next, "In progress", Playtest, or Shipped.
	  --priority P  High, Med, or Low.
	  --post        File it. Without this, nothing is changed.
]]

local fs = require("@lune/fs")
local process = require("@lune/process")

local github = require("./lib/github")
local issueFile = require("./lib/issueFile")
local openCloud = require("./lib/openCloud")

local USAGE = "Usage: lune run issue-file <kind> --title T (--body B | --default D --option O...) "
	.. "[--source S] [--area A] [--parent N] [--report P] [--status S] [--priority P] [--post]"

local function oneOf(list: { string }, raw: string, flag: string): string
	for _, item in list do
		if string.lower(item) == string.lower(raw) then
			return item
		end
	end
	return openCloud.fail(`{flag} must be one of {table.concat(list, ", ")}; got '{raw}'.`)
end

local args = process.args
local kindArg = args[1]
if kindArg == nil or string.sub(kindArg, 1, 2) == "--" then
	openCloud.fail(USAGE)
end
local request: issueFile.Request = {
	kind = oneOf(issueFile.KINDS, kindArg, "The kind"),
	title = "",
	source = "agent",
	options = {},
	status = "Inbox",
}
local post = false

local i = 2
local function value(flag: string): string
	i += 1
	local arg = args[i]
	if arg == nil then
		openCloud.fail(`{flag} needs a value. {USAGE}`)
	end
	return arg
end
while i <= #args do
	local arg = args[i]
	if arg == "--post" then
		post = true
	elseif arg == "--title" then
		request.title = value(arg)
	elseif arg == "--body" then
		request.body = value(arg)
	elseif arg == "--body-file" then
		local path = value(arg)
		if not fs.isFile(path) then
			openCloud.fail(`No file at {path}.`)
		end
		request.body = fs.readFile(path)
	elseif arg == "--default" then
		request.default = value(arg)
	elseif arg == "--option" then
		table.insert(request.options, value(arg))
	elseif arg == "--why" then
		request.why = value(arg)
	elseif arg == "--source" then
		request.source = oneOf(issueFile.SOURCES, value(arg), arg)
	elseif arg == "--area" then
		request.area = value(arg)
	elseif arg == "--parent" then
		local raw = value(arg)
		request.parent = tonumber((string.gsub(raw, "^#", "")))
			or openCloud.fail(`--parent takes an issue number; got '{raw}'.`)
	elseif arg == "--report" then
		request.report = value(arg)
	elseif arg == "--status" then
		request.status = oneOf(issueFile.STATUSES, value(arg), arg)
	elseif arg == "--priority" then
		request.priority = oneOf(issueFile.PRIORITIES, value(arg), arg)
	else
		openCloud.fail(`Unknown argument '{arg}'. {USAGE}`)
	end
	i += 1
end

local problem = issueFile.problem(request)
if problem then
	openCloud.fail(problem)
end

local labels = issueFile.labels(request)
local body = issueFile.body(request)
print(`New issue: {request.title}\nLabels: {table.concat(labels, ", ")}`)
print(
	`Board: Status {request.status}, Priority {request.priority or "(none)"}`
		.. (if request.parent then `; sub-issue of #{request.parent}` else "")
)
print(`\n{body}`)
if not post then
	print("Dry run: nothing filed. Add --post to file it.")
	return
end

local number, url = github.createIssue(request.title, body, labels)
if request.parent then
	github.addSubIssue(request.parent, number)
end
-- The issue exists now: print the recoverable URL before the board step, which
-- needs board configuration the caller may not have. Without a board config
-- the board step is skipped (with a warning) instead of failing the run.
print(`Filed #{number} {url}`)
if github.readBoardConfig() == nil then
	print(
		"Warning: GH_PROJECT_OWNER/GH_PROJECT_NUMBER are not set; the issue was filed but not put on the board. Set it by hand."
	)
else
	local item = github.boardItem(number)
	item.setOption("Status", request.status)
	if request.priority then
		item.setOption("Priority", request.priority)
	end
end
