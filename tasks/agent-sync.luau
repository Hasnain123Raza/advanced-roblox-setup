--!strict
--[[
	Code sync for parallel agents. Runs inside an agent's own Roblox Studio
	through the Studio MCP `execute_luau` tool (Edit data model), never in CI
	or in the game. See AGENTS.md, "Parallel agents".

	`npm run agent:up` loads it and records the agent's sync port and name in
	the worktree's `build/agent.json`. After `npm run watch` has compiled a
	change, pull it into Studio, then start Play:

	  return _G.AgentSync.pull(41237, "music-toggle")

	The agent's sync server (`tools/agent.mjs serve`) answers on that port with
	every compiled script under `out/` and where Rojo puts it. `pull` writes the
	scripts whose code changed, creates new ones, replaces a script whose class
	changed, and deletes scripts whose files are gone, under the folders that
	`out/` maps to. Everything else in the place (models from `place/`, assets,
	packages) needs a rebuild and reopen: `npm run agent:reload`.

	If `_G.AgentSync` is missing (a new Studio window), send this file again.

	`apply` holds the logic and needs no network: lune/tests/agent-sync.spec.luau
	tests it in Lune against an in-memory place.
]]

local HttpService = game:GetService("HttpService")

type Step = {
	name: string,
	className: string,
}

type Entry = {
	path: { Step },
	source: string,
}

type Snapshot = {
	-- The agent the server belongs to; `pull` refuses a different one.
	name: string,
	-- Instance paths (names from the service down) that `out/` maps to.
	roots: { { string } },
	scripts: { Entry },
	-- Set when the pulled code may be stale, e.g. the compiler is not running.
	warning: string?,
}

type Counts = {
	changed: number,
	created: number,
	replaced: number,
	deleted: number,
	unchanged: number,
}

type Result = {
	counts: Counts,
	-- Full names of the scripts whose code changed, at most MAX_LISTED.
	listed: { string },
}

local MAX_LISTED = 20

local AgentSync = {}

local function pathKey(names: { string }): string
	return table.concat(names, "/")
end

local function fetchSnapshot(port: number): Snapshot
	local response = HttpService:RequestAsync({ Url = `http://localhost:{port}/`, Method = "GET" })
	local body = response.Body or ""
	if not response.Success then
		error(`Sync server on port {port} answered HTTP {response.StatusCode}: {body}`)
	end
	return HttpService:JSONDecode(body) :: Snapshot
end

local function service(name: string): Instance
	return (game :: any):GetService(name) :: Instance
end

local function setSource(script: Instance, source: string)
	local ok = pcall(function()
		(script :: any).Source = source
	end)
	if not ok then
		-- A script open in the Studio editor takes edits through ScriptEditorService.
		game:GetService("ScriptEditorService"):UpdateSourceAsync(script :: LuaSourceContainer, function()
			return source
		end)
	end
end

-- Returns the child named `step.name` with class `step.className`, creating it
-- or replacing a child of another class (keeping its children).
local function ensureChild(parent: Instance, step: Step, counts: Counts): Instance
	local existing = parent:FindFirstChild(step.name)
	if existing ~= nil and existing.ClassName == step.className then
		return existing
	end
	local created = Instance.new(step.className :: any) :: Instance
	created.Name = step.name
	if existing ~= nil then
		for _, child in existing:GetChildren() do
			child.Parent = created
		end
		existing:Destroy()
		counts.replaced += 1
	else
		counts.created += 1
	end
	created.Parent = parent
	return created
end

local function resolveRoot(names: { string }): Instance?
	local first = names[1]
	if first == nil then
		return nil
	end
	local node: Instance? = service(first)
	for index = 2, #names do
		if node == nil then
			return nil
		end
		node = node:FindFirstChild(names[index])
	end
	return node
end

-- Path of `instance` below `root`, as `root`'s own path plus child names.
local function relativeKey(root: Instance, rootKey: string, instance: Instance): string
	local names: { string } = {}
	local node: Instance? = instance
	while node ~= nil and node ~= root do
		table.insert(names, 1, node.Name)
		node = node.Parent
	end
	return if #names == 0 then rootKey else `{rootKey}/{pathKey(names)}`
end

local function deleteStale(
	snapshot: Snapshot,
	wanted: { [string]: boolean },
	keep: { [string]: boolean },
	counts: Counts
)
	for _, rootNames in snapshot.roots do
		local root = resolveRoot(rootNames)
		if root ~= nil then
			local rootKey = pathKey(rootNames)
			-- Deepest first, so a folder is checked after its contents.
			local descendants = root:GetDescendants()
			for index = #descendants, 1, -1 do
				local instance = descendants[index]
				local key = relativeKey(root, rootKey, instance)
				-- A wanted script's parents were all created with the class Rojo
				-- gives them, so a stale script never holds a wanted one.
				if instance:IsA("LuaSourceContainer") and not wanted[key] then
					instance:Destroy()
					counts.deleted += 1
				elseif instance:IsA("Folder") and not keep[key] and #instance:GetChildren() == 0 then
					instance:Destroy()
				end
			end
		end
	end
end

--[[
	Makes the place match `snapshot`: writes the scripts whose code changed,
	creates new ones, replaces a script whose class changed, and deletes scripts
	and empty folders under `snapshot.roots` that it no longer lists. Refuses a
	snapshot from another agent's server.
]]
function AgentSync.apply(snapshot: Snapshot, name: string): Result
	if snapshot.name ~= name then
		error(`The sync server serves agent '{snapshot.name}', not '{name}'. Check build/agent.json.`)
	end

	local counts: Counts = { changed = 0, created = 0, replaced = 0, deleted = 0, unchanged = 0 }
	local wanted: { [string]: boolean } = {}
	local keep: { [string]: boolean } = {}
	local listed: { string } = {}

	for _, entry in snapshot.scripts do
		local first = entry.path[1]
		if first == nil then
			continue
		end
		local node = service(first.name)
		local names = { first.name }
		for index = 2, #entry.path do
			local step = entry.path[index]
			node = ensureChild(node, step, counts)
			table.insert(names, step.name)
			keep[pathKey(names)] = true
		end
		wanted[pathKey(names)] = true

		if (node :: any).Source == entry.source then
			counts.unchanged += 1
		else
			setSource(node, entry.source)
			counts.changed += 1
			if #listed < MAX_LISTED then
				table.insert(listed, node:GetFullName())
			end
		end
	end

	deleteStale(snapshot, wanted, keep, counts)
	return { counts = counts, listed = listed }
end

--[[
	The text `pull` returns: a warning line first when the code may be stale,
	then the counts, then the scripts that changed.
]]
function AgentSync.summarize(snapshot: Snapshot, result: Result, fetchSeconds: number, totalSeconds: number): string
	local counts = result.counts
	local warning = if snapshot.warning ~= nil then `WARNING: {snapshot.warning}\n` else ""
	local summary = warning
		.. string.format(
			"Synced %s: %d changed, %d created, %d replaced, %d deleted, %d unchanged (fetch %.2f s, total %.2f s).",
			snapshot.name,
			counts.changed,
			counts.created,
			counts.replaced,
			counts.deleted,
			counts.unchanged,
			fetchSeconds,
			totalSeconds
		)
	if #result.listed == 0 then
		return summary
	end
	local more = if counts.changed > #result.listed then `\n... and {counts.changed - #result.listed} more` else ""
	return `{summary}\n{table.concat(result.listed, "\n")}{more}`
end

--[[
	Pulls the agent's compiled scripts from its sync server into this Studio.
	`port` and `name` come from the worktree's `build/agent.json`. Returns a
	one-line summary, followed by the scripts that changed.
]]
function AgentSync.pull(port: number, name: string): string
	local started = os.clock()
	local snapshot = fetchSnapshot(port)
	local fetched = os.clock() - started
	local result = AgentSync.apply(snapshot, name)
	return AgentSync.summarize(snapshot, result, fetched, os.clock() - started)
end

-- selene: allow(global_usage)
_G.AgentSync = AgentSync

return "AgentSync loaded into the Edit data model."
