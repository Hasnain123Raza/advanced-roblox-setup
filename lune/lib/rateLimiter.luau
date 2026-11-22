--!strict
--[[
	A shared request limiter for Open Cloud data store calls: one evenly paced
	bucket per budget (list, read, write, remove), a cap on requests in
	flight, and a pause of a bucket for everyone after a 429. Pure: the clock
	and the wait are passed in, so a spec runs it on a fake clock. Workers are
	coroutines, so a check and the update that follows it never yield.

	Each bucket runs at half the documented standard data-store limit at 0
	players (300 a minute for list, read, write and remove, plus a share
	per player; roblox-creator-docs/content/en-us/cloud-services/data-stores/
	error-codes-and-limits.md, "Experience Limits").
]]

local FLOOR_PER_MINUTE = 300

local rateLimiter = {}

export type Bucket = "list" | "read" | "write" | "remove"

--- What a limited request answers; only `status` 429 is acted on.
export type Answer = { status: number?, retryAfter: number? }

export type Limiter = { run: <T>(bucket: Bucket, request: () -> T) -> T }

export type Options = {
	now: () -> number,
	wait: (seconds: number) -> (),
	perMinute: number?,
	maxInFlight: number?,
	maxAttempts: number?,
}

rateLimiter.PER_MINUTE = FLOOR_PER_MINUTE // 2
rateLimiter.MAX_IN_FLIGHT = 8
--- Tries of one request before its 429 is handed back.
rateLimiter.MAX_ATTEMPTS = 6
--- The longest a `retry-after` is waited for; a longer one is handed back as the failure it is.
rateLimiter.MAX_PAUSE_SECONDS = 300
local MAX_BACKOFF_SECONDS = 60
local FULL_POLL_SECONDS = 0.05

function rateLimiter.new(options: Options): Limiter
	local interval = 60 / (options.perMinute or rateLimiter.PER_MINUTE)
	local maxInFlight = options.maxInFlight or rateLimiter.MAX_IN_FLIGHT
	local maxAttempts = options.maxAttempts or rateLimiter.MAX_ATTEMPTS
	local nextAt: { [string]: number } = {}
	local pausedUntil: { [string]: number } = {}
	local running = 0

	local function acquire(bucket: string)
		while true do
			local now = options.now()
			local at = math.max(nextAt[bucket] or now, pausedUntil[bucket] or now)
			-- A hair of slack, so float rounding never waits for a nanosecond.
			if running < maxInFlight and at - now < 1e-6 then
				running += 1
				nextAt[bucket] = now + interval
				return
			end
			options.wait(if running >= maxInFlight then FULL_POLL_SECONDS else at - now)
		end
	end

	return {
		run = function<T>(bucket: Bucket, request: () -> T): T
			local attempt = 0
			while true do
				attempt += 1
				acquire(bucket)
				local ok, result = pcall(request)
				running -= 1
				if not ok then
					error(result, 0)
				end
				local answer = result :: any
				if answer.status ~= 429 or attempt >= maxAttempts then
					return result
				end
				local pause = answer.retryAfter or math.min(MAX_BACKOFF_SECONDS, 2 ^ attempt)
				if pause > rateLimiter.MAX_PAUSE_SECONDS then
					return result
				end
				pausedUntil[bucket] = math.max(pausedUntil[bucket] or 0, options.now() + pause)
			end
		end,
	}
end

return rateLimiter
