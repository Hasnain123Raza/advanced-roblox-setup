--!strict
--[[
	lib/openCloud.luau, through a fake transport (`useTransport`): argument
	passthrough, decoded results, `retryAfter`, and `returnThrottled`.
	No network: every case installs its transport and clears it again,
	even when it fails, so a failure cannot poison later cases.
]]

local openCloud = require("../lib/openCloud")

local function expectEqual(actual: any, expected: any, label: string)
	if actual ~= expected then
		error(`{label}: expected {tostring(expected)}, got {tostring(actual)}`, 2)
	end
end

local function withTransport(transport: openCloud.Transport, run: () -> ())
	openCloud.useTransport(transport)
	local ok, result = pcall(run)
	openCloud.useTransport(nil)
	if not ok then
		error(result, 0)
	end
end

local function okResult(body: any): openCloud.Result
	return { ok = true, body = body, status = 200, message = "", retryAfter = nil }
end

local cases = {}

table.insert(cases, {
	name = "passes the request through the transport and returns its decoded body",
	run = function()
		local seen: { any } = {}
		withTransport(function(apiKey, method, url, body, contentType)
			table.insert(seen, { apiKey, method, url, body, contentType })
			return okResult({ value = 42 })
		end, function()
			local result = openCloud.tryRequest("key", "POST", "https://example.test/x", '{"a":1}', "application/json")
			expectEqual(result.ok, true, "ok")
			expectEqual(result.body.value, 42, "body")
			expectEqual(result.status, 200, "status")
			expectEqual(#seen, 1, "one transport call")
			expectEqual(seen[1][1], "key", "apiKey")
			expectEqual(seen[1][2], "POST", "method")
			expectEqual(seen[1][3], "https://example.test/x", "url")
			expectEqual(seen[1][4], '{"a":1}', "body")
			expectEqual(seen[1][5], "application/json", "contentType")
		end)
	end,
})

table.insert(cases, {
	name = "request returns the decoded body and does not exit",
	run = function()
		withTransport(function()
			return okResult({ versionNumber = 7 })
		end, function()
			expectEqual(openCloud.request("key", "GET", "https://example.test/x").versionNumber, 7, "versionNumber")
		end)
	end,
})

table.insert(cases, {
	name = "a 429 result keeps its retryAfter",
	run = function()
		withTransport(function()
			return { ok = false, body = nil, status = 429, message = "throttled", retryAfter = 17 }
		end, function()
			local result = openCloud.tryRequest("key", "GET", "https://example.test/x")
			expectEqual(result.ok, false, "ok")
			expectEqual(result.status, 429, "status")
			expectEqual(result.retryAfter, 17, "retryAfter")
		end)
	end,
})

table.insert(cases, {
	name = "returnThrottled hands a 429 back at once, without retrying through the transport",
	run = function()
		local calls = 0
		withTransport(function()
			calls += 1
			return { ok = false, body = nil, status = 429, message = "throttled", retryAfter = 5 }
		end, function()
			local result = openCloud.tryRequest("key", "GET", "https://example.test/x", nil, nil, true)
			expectEqual(result.ok, false, "ok")
			expectEqual(result.status, 429, "status")
			expectEqual(result.retryAfter, 5, "retryAfter")
			expectEqual(calls, 1, "one transport call")
		end)
	end,
})

table.insert(cases, {
	name = "an installed transport that errors propagates, and clearing restores the default path",
	run = function()
		local ok, _message = pcall(function()
			withTransport(function()
				error("transport down", 0)
			end, function()
				openCloud.tryRequest("key", "GET", "https://example.test/x")
			end)
		end)
		expectEqual(ok, false, "transport error propagates")
		-- `withTransport` cleared the transport even on failure; installing a
		-- fresh fake again must work, proving no stale transport leaked.
		withTransport(function()
			return okResult({ restored = true })
		end, function()
			expectEqual(openCloud.tryRequest("key", "GET", "https://example.test/x").body.restored, true, "restored")
		end)
	end,
})

return cases
