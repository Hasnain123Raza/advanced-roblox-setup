--!strict
--[[
	Minimal Open Cloud HTTP client shared by the Lune scripts: JSON
	requests authenticated with an API key, retried on 429 and 5xx.
	Failures print the method, URL, and response, then exit the process.
]]

local net = require("@lune/net")
local process = require("@lune/process")
local serde = require("@lune/serde")
local task = require("@lune/task")

local ATTEMPTS = 3

local openCloud = {}

--- Stands in for the network: the same arguments as `tryRequest` (minus the retry), and its result.
export type Transport = (
	apiKey: string,
	method: net.HttpMethod,
	url: string,
	body: string?,
	contentType: string?
) -> Result

local transport: Transport? = nil

openCloud.API = "https://apis.roblox.com"

--- Prints an error line and exits with status 1.
function openCloud.fail(message: string): never
	print(`[error] {message}`)
	return process.exit(1)
end

export type Result = {
	ok: boolean,
	-- Decoded JSON body when `ok`.
	body: any,
	-- HTTP status, or nil when the request never got a response.
	status: number?,
	-- Method, URL, and response detail when not `ok`.
	message: string,
	-- Seconds the server asked to wait (the `retry-after` header of a failure).
	retryAfter: number?,
}

--- Routes every request through `fn` instead of the network (a spec's fake Open Cloud); `nil` restores the network.
function openCloud.useTransport(fn: Transport?)
	transport = fn
end

local function retryAfterOf(headers: { [string]: any }?): number?
	for name, value in headers or {} do
		if string.lower(name) == "retry-after" then
			return tonumber(if type(value) == "table" then value[1] else value)
		end
	end
	return nil
end

--- Sends a request with `x-api-key`, retrying 429 and 5xx (waiting as long as `retry-after` asks, when it does), and
--- returns the outcome without exiting. With `returnThrottled` a 429 comes back at once, for a caller that paces its
--- own requests (lib/rateLimiter.luau).
function openCloud.tryRequest(
	apiKey: string,
	method: net.HttpMethod,
	url: string,
	body: string?,
	contentType: string?,
	returnThrottled: boolean?
): Result
	if transport ~= nil then
		return transport(apiKey, method, url, body, contentType)
	end
	local headers: net.HttpHeaderMap = { ["x-api-key"] = apiKey }
	if contentType then
		headers["content-type"] = contentType
	end

	local params: net.FetchParams = { method = method, url = url, body = body, headers = headers }
	for attempt = 1, ATTEMPTS do
		local ok, response = pcall(net.request, params)
		if ok and response.ok then
			-- Some successful calls (e.g. a DELETE) may answer with no body.
			local decoded = if response.body == "" then {} else serde.decode("json", response.body)
			return { ok = true, body = decoded, status = response.statusCode, message = "" }
		end

		local throttled = ok and response.statusCode == 429
		local retryAfter = if ok then retryAfterOf(response.headers) else nil
		local retryable = not ok or (throttled and not returnThrottled) or response.statusCode >= 500
		if not retryable or attempt == ATTEMPTS then
			local detail = if ok then `HTTP {response.statusCode}: {response.body}` else tostring(response)
			return {
				ok = false,
				body = nil,
				status = if ok then response.statusCode else nil,
				message = `{method} {url} failed ({detail})`,
				retryAfter = retryAfter,
			}
		end
		task.wait(if retryAfter then math.min(retryAfter, 60) else attempt * 2)
	end
	return { ok = false, body = nil, status = nil, message = "unreachable" }
end

--- Sends a request and returns the decoded JSON body, or exits on failure.
function openCloud.request(
	apiKey: string,
	method: net.HttpMethod,
	url: string,
	body: string?,
	contentType: string?
): any
	local result = openCloud.tryRequest(apiKey, method, url, body, contentType)
	if not result.ok then
		return openCloud.fail(result.message)
	end
	return result.body
end

return openCloud
