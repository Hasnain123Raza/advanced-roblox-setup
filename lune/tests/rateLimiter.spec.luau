--!strict
--[[
	lib/rateLimiter.luau: pacing, 429 pauses and bounded retries,
	passthrough of other answers, and the in-flight cap. The clock only
	moves when the limiter (or a request) waits, so no case takes real time.
]]

local rateLimiter = require("../lib/rateLimiter")

local function expectEqual(actual: any, expected: any, label: string)
	if actual ~= expected then
		error(`{label}: expected {tostring(expected)}, got {tostring(actual)}`, 2)
	end
end

local function expectContains(waits: { number }, wanted: number, label: string)
	for _, wait in waits do
		if math.abs(wait - wanted) < 1e-9 then
			return
		end
	end
	error(`{label}: expected a wait of {wanted} in {table.concat(waits, ",")}`, 2)
end

-- A clock that only moves when waited on, recording every wait.
local function recordingClock()
	local time = 0
	local waits: { number } = {}
	return {
		now = function()
			return time
		end,
		wait = function(seconds: number)
			table.insert(waits, seconds)
			time += seconds
		end,
		waits = waits,
	}
end

-- A virtual clock that runs coroutines in the order their waits end.
local function scheduler()
	local time = 0
	local sleeping: { { at: number, thread: thread } } = {}
	local function wait(seconds: number)
		table.insert(sleeping, { at = time + math.max(seconds, 0), thread = coroutine.running() })
		coroutine.yield()
	end
	local function run(jobs: { () -> () })
		for _, job in jobs do
			local ok, message = coroutine.resume(coroutine.create(job))
			assert(ok, message)
		end
		while #sleeping > 0 do
			table.sort(sleeping, function(a: { at: number, thread: thread }, b: { at: number, thread: thread }): boolean
				return a.at < b.at
			end)
			local nextUp = table.remove(sleeping, 1) :: any
			time = math.max(time, nextUp.at)
			local ok, message = coroutine.resume(nextUp.thread)
			assert(ok, message)
		end
	end
	return {
		now = function()
			return time
		end,
		wait = wait,
		run = run,
	}
end

local cases = {}

table.insert(cases, {
	name = "defaults are half the documented floor, eight in flight, six attempts, a 300 second pause cap",
	run = function()
		expectEqual(rateLimiter.PER_MINUTE, 150, "PER_MINUTE")
		expectEqual(rateLimiter.MAX_IN_FLIGHT, 8, "MAX_IN_FLIGHT")
		expectEqual(rateLimiter.MAX_ATTEMPTS, 6, "MAX_ATTEMPTS")
		expectEqual(rateLimiter.MAX_PAUSE_SECONDS, 300, "MAX_PAUSE_SECONDS")
	end,
})

table.insert(cases, {
	name = "paces a bucket at its interval",
	run = function()
		local clock = recordingClock()
		local limiter = rateLimiter.new({ now = clock.now, wait = clock.wait, perMinute = 60 })
		limiter.run("read", function()
			return { status = 200 }
		end)
		limiter.run("read", function()
			return { status = 200 }
		end)
		expectEqual(#clock.waits, 1, "one wait")
		expectEqual(clock.waits[1], 1, "one second at 60 a minute")
	end,
})

table.insert(cases, {
	name = "retries a 429 after its retry-after pause",
	run = function()
		local clock = recordingClock()
		local limiter = rateLimiter.new({ now = clock.now, wait = clock.wait, perMinute = 60000 })
		local calls = 0
		local result = limiter.run("read", function(): rateLimiter.Answer
			calls += 1
			return if calls == 1 then { status = 429, retryAfter = 30 } else { status = 200 }
		end)
		expectEqual(calls, 2, "retried once")
		expectEqual(result.status, 200, "eventual answer")
		expectContains(clock.waits, 30, "retry-after pause")
	end,
})

table.insert(cases, {
	name = "gives up after maxAttempts, backing off exponentially",
	run = function()
		local clock = recordingClock()
		local limiter = rateLimiter.new({ now = clock.now, wait = clock.wait, perMinute = 60000, maxAttempts = 3 })
		local calls = 0
		local result = limiter.run("write", function(): rateLimiter.Answer
			calls += 1
			return { status = 429 }
		end)
		expectEqual(calls, 3, "bounded attempts")
		expectEqual(result.status, 429, "handed back")
		expectContains(clock.waits, 2, "first backoff")
		expectContains(clock.waits, 4, "second backoff")
	end,
})

table.insert(cases, {
	name = "hands back a retry-after longer than the pause cap",
	run = function()
		local clock = recordingClock()
		local limiter = rateLimiter.new({ now = clock.now, wait = clock.wait, perMinute = 60000 })
		local calls = 0
		local result = limiter.run("read", function(): rateLimiter.Answer
			calls += 1
			return { status = 429, retryAfter = rateLimiter.MAX_PAUSE_SECONDS + 1 }
		end)
		expectEqual(calls, 1, "no retry")
		expectEqual(result.status, 429, "handed back")
	end,
})

table.insert(cases, {
	name = "passes non-429 answers through without retrying",
	run = function()
		local clock = recordingClock()
		local limiter = rateLimiter.new({ now = clock.now, wait = clock.wait, perMinute = 60000 })
		local calls = 0
		local result = limiter.run("list", function(): rateLimiter.Answer
			calls += 1
			return { status = 500 }
		end)
		expectEqual(calls, 1, "one call")
		expectEqual(result.status, 500, "answer")
		expectEqual(#clock.waits, 0, "no wait")
	end,
})

table.insert(cases, {
	name = "caps requests in flight and polls while full",
	run = function()
		local clock = scheduler()
		local limiter = rateLimiter.new({ now = clock.now, wait = clock.wait, perMinute = 60000, maxInFlight = 2 })
		local running, peak = 0, 0
		local finished = 0
		local jobs: { () -> () } = {}
		for _ = 1, 4 do
			table.insert(jobs, function()
				limiter.run("read", function()
					running += 1
					peak = math.max(peak, running)
					clock.wait(1)
					running -= 1
					finished += 1
					return { status = 200 }
				end)
			end)
		end
		clock.run(jobs)
		expectEqual(finished, 4, "all finished")
		expectEqual(peak, 2, "in flight")
	end,
})

return cases
