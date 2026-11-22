--!strict
--[[
	Unit tests for the Luau tooling, run in Lune: the lune/ scripts' logic,
	and the tasks/ code that runs inside Roblox, against an in-memory place
	(see lib/robloxTask.luau). No Studio, network, or Open Cloud, so CI runs
	them in `npm run test:tools`. The game's own specs run in a real Roblox
	server instead (`npm test`).

	Each spec in tests/ returns a list of cases; a case fails by erroring.
	Register a new spec below.

	Usage:
	  lune run test
]]

local process = require("@lune/process")

type Case = { name: string, run: () -> () }

local specs: { { name: string, cases: { Case } } } = {
	{ name = "agent-sync", cases = require("./tests/agent-sync.spec") },
	{ name = "fetch-place", cases = require("./tests/fetch-place.spec") },
	{ name = "env", cases = require("./tests/env.spec") },
	{ name = "github", cases = require("./tests/github.spec") },
	{ name = "issueFile", cases = require("./tests/issueFile.spec") },
	{ name = "openCloud", cases = require("./tests/openCloud.spec") },
	{ name = "parallel", cases = require("./tests/parallel.spec") },
	{ name = "rateLimiter", cases = require("./tests/rateLimiter.spec") },
}

local failed = 0
local total = 0
for _, spec in specs do
	for _, case in spec.cases do
		total += 1
		local ok, message = pcall(case.run)
		if ok then
			print(`  ok    {spec.name}: {case.name}`)
		else
			failed += 1
			print(`  FAIL  {spec.name}: {case.name}\n        {message}`)
		end
	end
end

print(`{total - failed} of {total} Lune tests passed.`)
if failed > 0 then
	process.exit(1)
end
