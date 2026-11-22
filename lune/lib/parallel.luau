--!strict
--[[
	Runs a function over a list on a few coroutines at once. The first error
	stops new items from starting, and is raised again once those already
	running have finished, so it is never lost in a spawned thread.
]]

local task = require("@lune/task")

local parallel = {}

local POLL_SECONDS = 0.005

function parallel.forEach<T>(items: { T }, workers: number, fn: (item: T) -> ())
	assert(workers > 0, "workers must be positive")
	local taken, running = 0, 0
	local failure: { any }? = nil
	local function worker()
		while failure == nil and taken < #items do
			taken += 1
			local ok, message = pcall(fn, items[taken])
			if not ok and failure == nil then
				failure = { message }
			end
		end
		running -= 1
	end
	for _ = 1, math.min(workers, #items) do
		running += 1
		task.spawn(worker)
	end
	while running > 0 do
		task.wait(POLL_SECONDS)
	end
	if failure ~= nil then
		error(failure[1], 0)
	end
end

return parallel
