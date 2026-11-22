--!strict
--[[
	lib/issueFile.luau: labels, what a request needs, and the decision body.
]]

local issueFile = require("../lib/issueFile")

local function expectEqual(actual: any, expected: any, label: string)
	if actual ~= expected then
		error(`{label}: expected {tostring(expected)}, got {tostring(actual)}`, 2)
	end
end

local function request(overrides: { [string]: any }): issueFile.Request
	local base: any = { kind = "bug", title = "Example flips", source = "agent", options = {}, status = "Inbox" }
	for key, value in overrides do
		base[key] = value
	end
	return base
end

local cases = {}

table.insert(cases, {
	name = "labels an issue with its kind, source, and area",
	run = function()
		local labels = issueFile.labels(request({ area = "example" }))
		expectEqual(table.concat(labels, ","), "bug,source: agent,area: example", "with area")
		expectEqual(table.concat(issueFile.labels(request({ source = "dev" })), ","), "bug,source: dev", "no area")
	end,
})

table.insert(cases, {
	name = "needs a default and an alternative for a decision, and a body otherwise",
	run = function()
		expectEqual(issueFile.problem(request({ body = "It flips." })), nil, "bug with body")
		assert(issueFile.problem(request({})), "bug without body")
		assert(issueFile.problem(request({ body = "x", title = " " })), "empty title")
		assert(issueFile.problem(request({ body = "x", default = "y" })), "--default on a bug")
		local decision = request({ kind = "decision", title = "10 or 12 studs?" })
		assert(issueFile.problem(decision), "no default")
		decision.default = "10"
		assert(issueFile.problem(decision), "no alternative")
		decision.options = { "12" }
		expectEqual(issueFile.problem(decision), nil, "complete decision")
	end,
})

table.insert(cases, {
	name = "writes a decision in fixed sections, with the report last",
	run = function()
		local body = issueFile.body(request({
			kind = "decision",
			default = "10 studs",
			why = "Matches the example cap.",
			options = { "12 studs", "No cap" },
			body = "Example height.",
			report = "build/example-report.md",
		}))
		expectEqual(
			body,
			"**Default taken (★):** 10 studs\n\n**Why:** Matches the example cap.\n\n"
				.. "**Alternatives:**\n- 12 studs\n- No cap\n\n**Context:** Example height.\n\n"
				.. "To decide: comment the choice, then close this issue (or change the code first).\n\n"
				.. "**Report:** `build/example-report.md`\n",
			"decision body"
		)
		expectEqual(issueFile.body(request({ body = "It flips." })), "It flips.\n", "plain body")
	end,
})

table.insert(cases, {
	name = "takes a decision list: a task list of defaults in the body",
	run = function()
		local list =
			request({ kind = "decision", title = "example: 12 decisions", body = "Intro\n\n- [ ] One\n- [ ] Two" })
		expectEqual(issueFile.problem(list), nil, "list accepted")
		expectEqual(issueFile.body(list), "Intro\n\n- [ ] One\n- [ ] Two\n", "body kept as written")
		list.default = "x"
		assert(issueFile.problem(list), "no --default with a list")
		assert(
			issueFile.problem(request({ kind = "decision", title = "Q?", body = "no list" })),
			"plain body is not a list"
		)
	end,
})

return cases
