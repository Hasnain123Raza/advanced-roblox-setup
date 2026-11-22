--!strict
--[[
	Clears roblox-ts RuntimeLib module registrations in `_G` before each
	isolated Jest Lua test suite runs (workaround for roblox-ts#3011: Jest Lua
	loads a fresh RuntimeLib per spec file while `_G` is shared globally).
]]

-- selene: allow(global_usage)
local globals: { [unknown]: unknown } = _G :: any

for key in globals do
	if typeof(key) == "Instance" and key:IsA("ModuleScript") then
		globals[key] = nil
	end
end

return nil
