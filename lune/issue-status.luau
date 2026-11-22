--!strict
--[[
	Sets an issue's Status on the board, e.g. a run's feature issue to
	Playtest when the run finishes. Adds the issue to the board if it is not
	there. See "Work tracking" in AGENTS.md.

	Usage:
	  lune run issue-status <N> <status>

	  status   Inbox, Next, "In progress", Playtest, or Shipped (any case).
]]

local process = require("@lune/process")

local github = require("./lib/github")
local issueFile = require("./lib/issueFile")
local openCloud = require("./lib/openCloud")

local USAGE = 'Usage: lune run issue-status <N> <Inbox|Next|"In progress"|Playtest|Shipped>'

local rawNumber, rawStatus = process.args[1], process.args[2]
if rawNumber == nil or rawStatus == nil or process.args[3] ~= nil then
	openCloud.fail(USAGE)
end
local number = tonumber((string.gsub(rawNumber, "^#", ""))) or openCloud.fail(`Not an issue number: '{rawNumber}'.`)
local status: string? = nil
for _, candidate in issueFile.STATUSES do
	if string.lower(candidate) == string.lower(rawStatus) then
		status = candidate
	end
end
if status == nil then
	openCloud.fail(`Unknown status '{rawStatus}'. {USAGE}`)
	return
end

github.boardItem(number).setOption("Status", status)
print(`#{number}: Status {status}`)
