--!strict
--[[
	lib/parallel.luau: the coroutine pool visits every item, and a failure
	stops new items from starting and is raised after the running ones
	finish.
]]

local task = require("@lune/task")

local parallel = require("../lib/parallel")

local function expectEqual(actual: any, expected: any, label: string)
	if actual ~= expected then
		error(`{label}: expected {tostring(expected)}, got {tostring(actual)}`, 2)
	end
end

local cases = {}

table.insert(cases, {
	name = "visits every item exactly once with two workers",
	run = function()
		local seen: { number } = {}
		local items: { number } = {}
		for index = 1, 10 do
			table.insert(items, index)
		end
		parallel.forEach(items, 2, function(item: number)
			task.wait(0)
			table.insert(seen, item)
		end)
		table.sort(seen)
		expectEqual(#seen, 10, "visited count")
		for index = 1, 10 do
			expectEqual(seen[index], index, `seen[{index}]`)
		end
	end,
})

table.insert(cases, {
	name = "an error propagates and items not started after the failure do not run",
	run = function()
		local done: { number } = {}
		local items: { number } = {}
		for index = 1, 20 do
			table.insert(items, index)
		end
		local function runParallel()
			parallel.forEach(items, 4, function(item: number)
				task.wait(0)
				if item == 1 then
					error("boom", 0)
				end
				table.insert(done, item)
			end)
		end
		local ok, message = pcall(runParallel)
		expectEqual(ok, false, "error propagates")
		expectEqual(tostring(message):find("boom", 1, true) ~= nil, true, "error message")
		-- The workers that started before the failure may finish; items
		-- taken only after it must not run, so not every item completes.
		expectEqual(#done < #items, true, "not every item ran")
		expectEqual(table.find(done, 1), nil, "the erroring item did not complete")
	end,
})

table.insert(cases, {
	name = "an empty list is a no-op",
	run = function()
		local ran = false
		parallel.forEach({}, 4, function(_item: number)
			ran = true
		end)
		expectEqual(ran, false, "fn not called")
	end,
})

return cases
