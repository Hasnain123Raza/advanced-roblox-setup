--!strict
--[[
	Pure logic behind issue-file: the labels and body of an issue filed by
	an agent run or the developer, so every decision and follow-up on the
	board has the same shape. See "Work tracking" in AGENTS.md.
]]

local issueFile = {}

-- Each kind and its label. A feature is the main issue of a piece of work, e.g. an agent run.
issueFile.KINDS = { "feature", "bug", "idea", "ux", "mobile", "perf", "decision", "tech-debt" }
issueFile.SOURCES = { "agent", "dev" }
issueFile.STATUSES = { "Inbox", "Next", "In progress", "Playtest", "Shipped" }
issueFile.PRIORITIES = { "High", "Med", "Low" }

export type Request = {
	kind: string,
	title: string,
	source: string,
	area: string?,
	-- Free text; for a decision it goes under "Context".
	body: string?,
	-- Decisions only.
	default: string?,
	options: { string },
	why: string?,
	-- A report or brief the issue comes from, e.g. `build/example-report.md`.
	report: string?,
	parent: number?,
	status: string,
	priority: string?,
}

--- The labels of `request`: its kind, its source, and its area if any.
function issueFile.labels(request: Request): { string }
	local labels = { request.kind, `source: {request.source}` }
	if request.area then
		table.insert(labels, `area: {request.area}`)
	end
	return labels
end

--- Whether `body` holds a task list (`- [ ]` items): a decision list to review, one item per default.
function issueFile.isDecisionList(body: string?): boolean
	return body ~= nil and string.find(body, "\n?%- %[ %] ") ~= nil
end

--[[
	Why `request` cannot be filed, or nil if it can: a decision needs the
	default it took (★) and at least one alternative, unless its body is a
	decision list (a task list of defaults to review, e.g. a past run's ★
	list); any other kind needs a body.
]]
function issueFile.problem(request: Request): string?
	if string.match(request.title, "^%s*$") then
		return "The title is empty."
	end
	if request.kind == "decision" and issueFile.isDecisionList(request.body) then
		if request.default or #request.options > 0 or request.why then
			return "A decision list holds its defaults in the body; leave out --default, --option, and --why."
		end
	elseif request.kind == "decision" then
		if request.default == nil or string.match(request.default, "^%s*$") then
			return "A decision needs --default: the choice taken (★) until the developer decides."
		end
		if #request.options == 0 then
			return "A decision needs at least one --option: an alternative to the default."
		end
	elseif request.body == nil or string.match(request.body, "^%s*$") then
		return "Give --body or --body-file: what and why, enough to act on without the report."
	elseif request.default or #request.options > 0 or request.why then
		return "--default, --option, and --why are for decisions only."
	end
	return nil
end

--- The issue body. A decision gets fixed sections, so decisions read the same on the board.
function issueFile.body(request: Request): string
	local parts: { string } = {}
	if request.kind == "decision" and not issueFile.isDecisionList(request.body) then
		table.insert(parts, `**Default taken (★):** {request.default}`)
		if request.why then
			table.insert(parts, `**Why:** {request.why}`)
		end
		local options = { "**Alternatives:**" }
		for _, option in request.options do
			table.insert(options, `- {option}`)
		end
		table.insert(parts, table.concat(options, "\n"))
		if request.body then
			table.insert(parts, `**Context:** {request.body}`)
		end
		table.insert(parts, "To decide: comment the choice, then close this issue (or change the code first).")
	else
		table.insert(parts, request.body :: string)
	end
	if request.report then
		table.insert(parts, `**Report:** \`{request.report}\``)
	end
	return table.concat(parts, "\n\n") .. "\n"
end

return issueFile
