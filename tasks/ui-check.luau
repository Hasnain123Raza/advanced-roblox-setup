--!strict
--[[
	Visual UI check harness. Runs inside Roblox Studio through the Studio MCP
	`execute_luau` tool, never in CI or in the game. See AGENTS.md, "Visual UI
	checks", for the full loop.

	Load it once per data model by sending this whole file as the `code` of an
	`execute_luau` call (Edit, or Client during Play); it stores itself in
	`_G.UiCheck`, which survives between calls. Send it again after editing it.

	  return _G.UiCheck.devices()
	  return _G.UiCheck.story({ device = "notch-phone", story = "ui/button.story" })
	  -- screen_capture, then the next device or:
	  return _G.UiCheck.cleanup()

	World-space UI (a BillboardGui) renders on a test block in Workspace, seen
	from a camera pose relative to the block; match the game's billboard size,
	offset, and camera so the capture shows what players see:

	  return _G.UiCheck.story({ device = "desktop", story = "world/nameplate.story",
	    billboard = { studs = 4, height = 3, cameraOffset = Vector3.new(0, 4, 12) } })

	A billboard that keeps its screen size takes `pixels = { width, height }`:

	  return _G.UiCheck.story({ device = "desktop", story = "world/nameplate.story",
	    billboard = { pixels = { 300, 60 }, height = 3 } })

	Play mode screen check (set the device in Edit first, then start Play):

	  return _G.UiCheck.device("low-end-phone")   -- Edit
	  return _G.UiCheck.measure()                 -- Client, after loading there
]]

local GuiService = game:GetService("GuiService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local StarterGui = game:GetService("StarterGui")
local StarterPlayer = game:GetService("StarterPlayer")

local HARNESS_NAME = "UiCheckHarness"
local DEFAULT_SETTLE = 0.5
local SETTER_WAIT = 0.3
local TOLERANCE = 1
local MIN_TOUCH_TARGET = 44
-- Billboard mode: a test block standing on the ground away from the origin
-- (and the spawn), seen from a camera pose relative to the block. The
-- defaults are a Roblox default part seen from roughly the default follow
-- camera's distance; pass the game's own values in `BillboardOptions`.
local BILLBOARD_BLOCK_NAME = "UiCheckBillboardBlock"
local BILLBOARD_BLOCK_GROUND = Vector3.new(200, 0, 200)
local DEFAULT_BLOCK_SIZE = Vector3.new(4, 1, 2)
local DEFAULT_CAMERA_OFFSET = Vector3.new(0, 6, 14)
local DEFAULT_LOOK_OFFSET = Vector3.new(0, 2, 0)
-- Roblox-owned `PlayerGui` screens that `measure()` skips unless named with
-- `gui`: the dynamic thumbstick extends off-screen by design.
local ROBLOX_SCREENS = { TouchGui = true, Freecam = true }

type Device = {
	key: string,
	-- Display name of a built-in Device Simulator preset.
	name: string,
	-- Top bar height in Play mode, measured with `measure()`; Edit mode has no
	-- top bar, so `story()` reserves this much to match the Play safe area.
	playTopInset: number,
}

-- One device per form factor the UI must survive. Top insets were measured
-- with `measure()` in Play mode (Studio, November 2026: 58 px on all five);
-- re-measure when Roblox changes the top bar.
local DEVICES: { Device } = {
	{ key = "low-end-phone", name = "Samsung Galaxy A06", playTopInset = 58 },
	{ key = "notch-phone", name = "iPhone 17 Pro", playTopInset = 58 },
	{ key = "tablet", name = "iPad 10th Generation", playTopInset = 58 },
	{ key = "desktop", name = "Average Windows", playTopInset = 58 },
	{ key = "narrow-desktop", name = "VGA", playTopInset = 58 },
}

type StoryOptions = {
	-- Matrix key or preset display name; omit to keep the current device.
	device: string?,
	-- Overrides the device resolution, landscape-canonical `{ width, height }`.
	resolution: { number }?,
	-- Path of the story module under the client `TS` folder.
	story: string,
	-- Control values that override the story's defaults.
	controls: { [string]: any }?,
	-- Seconds to wait for React and layout before measuring.
	settle: number?,
	-- Also list the bounds of every visible object.
	verbose: boolean?,
	-- Mount the story in a BillboardGui on a test block (Edit mode only)
	-- instead of the screen; match the game's billboard size and offset.
	billboard: BillboardOptions?,
}

type BillboardOptions = {
	-- Width and height in studs (`BillboardGui.Size` scale).
	studs: number?,
	-- Width and height in pixels (`BillboardGui.Size` offset), for a
	-- billboard that keeps its screen size; overrides `studs`.
	pixels: { number }?,
	-- Height above the block in studs (`StudsOffsetWorldSpace.Y`).
	height: number?,
	-- Size of the test block the billboard hangs from (defaults to 4×1×2).
	blockSize: Vector3?,
	-- Camera position and look-at point, relative to the block's center.
	cameraOffset: Vector3?,
	lookOffset: Vector3?,
}

type MeasureOptions = {
	-- Only measure the `PlayerGui` `ScreenGui` with this name (Roblox-owned
	-- screens such as `TouchGui` are skipped otherwise).
	gui: string?,
	verbose: boolean?,
}

type Mount = {
	gui: LayerCollector,
	clones: { Instance },
	unmount: () -> (),
	-- Billboard mode: the test block, and the Edit camera to restore.
	block: BasePart?,
	camera: CFrame?,
}

local UiCheck = {}
local mounted: Mount? = nil

local function simulator(): StudioDeviceSimulatorService?
	local ok, service = pcall(function()
		return game:GetService("StudioDeviceSimulatorService")
	end)
	return if ok then service else nil
end

local function findDevice(nameOrKey: string): Device?
	for _, device in DEVICES do
		if device.key == nameOrKey or device.name == nameOrKey then
			return device
		end
	end
	return nil
end

local function size(vector: Vector2): string
	return string.format("%dx%d", math.round(vector.X), math.round(vector.Y))
end

local function deviceLine(): (string, Device?)
	local service = simulator()
	if service == nil then
		return "device: unknown (no simulator in this data model)", nil
	end
	local id = service:GetDeviceAsync()
	if id == "default" then
		return "device: none (Studio default viewport)", nil
	end
	local info = service:GetDeviceInfoAsync(id)
	local name = tostring(info.Name)
	return `device: {name} ({info.Width}x{info.Height}, {tostring(info.DeviceForm)})`, findDevice(name)
end

-- Activates a device in Edit mode; simulator setters fail on the Play server.
local function setDevice(nameOrKey: string, resolution: { number }?)
	local service = simulator()
	assert(service ~= nil, "StudioDeviceSimulatorService is unavailable here")
	local wanted = findDevice(nameOrKey)
	local presetName = if wanted ~= nil then wanted.name else nameOrKey
	for _, id in service:GetDeviceListAsync() do
		local info = service:GetDeviceInfoAsync(id)
		if info.Name == presetName then
			service:SetDeviceAsync(id)
			task.wait(SETTER_WAIT)
			-- Orientation errors on desktop and console presets.
			if info.DeviceForm == Enum.DeviceForm.Phone or info.DeviceForm == Enum.DeviceForm.Tablet then
				service:SetOrientationAsync(Enum.ScreenOrientation.LandscapeLeft)
				task.wait(SETTER_WAIT)
			end
			if resolution ~= nil then
				service:SetResolutionAsync(resolution[1], resolution[2])
				task.wait(SETTER_WAIT)
			end
			return
		end
	end
	error(`No Device Simulator preset named "{presetName}"; see UiCheck.devices()`)
end

local function describe(object: Instance, root: Instance): string
	local path = object.Name
	local parent = object.Parent
	while parent ~= nil and parent ~= root do
		path = `{parent.Name}.{path}`
		parent = parent.Parent
	end
	return path
end

-- Reports visible objects under `root` that leave `area`, text that does not
-- fit, and touch targets under the minimum size.
local function collect(root: Instance, area: GuiBase2d, touch: boolean, verbose: boolean, lines: { string }): number
	local minimum = area.AbsolutePosition
	local maximum = minimum + area.AbsoluteSize
	local issues = 0

	local function visit(object: Instance)
		if object:IsA("GuiObject") then
			if not object.Visible then
				return
			end
			local topLeft = object.AbsolutePosition
			local bottomRight = topLeft + object.AbsoluteSize
			local path = describe(object, root)
			if verbose then
				table.insert(
					lines,
					`  {path} {math.round(topLeft.X)},{math.round(topLeft.Y)} {size(object.AbsoluteSize)}`
				)
			end
			if
				topLeft.X < minimum.X - TOLERANCE
				or topLeft.Y < minimum.Y - TOLERANCE
				or bottomRight.X > maximum.X + TOLERANCE
				or bottomRight.Y > maximum.Y + TOLERANCE
			then
				issues += 1
				table.insert(
					lines,
					`  OUTSIDE {path}: {math.round(topLeft.X)},{math.round(topLeft.Y)} to {math.round(bottomRight.X)},{math.round(
						bottomRight.Y
					)}, safe area {math.round(minimum.X)},{math.round(minimum.Y)} to {math.round(maximum.X)},{math.round(
						maximum.Y
					)}`
				)
			end
			if
				(object:IsA("TextLabel") or object:IsA("TextButton") or object:IsA("TextBox")) and not object.TextFits
			then
				issues += 1
				table.insert(lines, `  TEXT-CLIPPED {path}: "{object.Text}" in {size(object.AbsoluteSize)}`)
			end
			if
				touch
				and object:IsA("GuiButton")
				and (object.AbsoluteSize.X < MIN_TOUCH_TARGET or object.AbsoluteSize.Y < MIN_TOUCH_TARGET)
			then
				issues += 1
				table.insert(lines, `  SMALL-TARGET {path}: {size(object.AbsoluteSize)} (minimum {MIN_TOUCH_TARGET})`)
			end
		end
		for _, child in object:GetChildren() do
			visit(child)
		end
	end

	for _, child in root:GetChildren() do
		visit(child)
	end
	return issues
end

local function isTouchDevice(): boolean
	local service = simulator()
	if service == nil or service:GetDeviceAsync() == "default" then
		return false
	end
	local form = service:GetDeviceInfoAsync(service:GetDeviceAsync()).DeviceForm
	return form == Enum.DeviceForm.Phone or form == Enum.DeviceForm.Tablet
end

-- Clones the compiled TypeScript so `require` loads the current code: it
-- caches modules per instance, and Rojo updates instances in place. Shared code
-- is swapped in under `ReplicatedStorage.TS` while the story loads, because
-- roblox-ts imports it by that absolute path.
local function requireFresh(clientRoot: Instance, storyPath: string): (any, { Instance })
	local shared = ReplicatedStorage:FindFirstChild("TS")
	assert(shared ~= nil, "ReplicatedStorage.TS is missing; is Rojo syncing?")
	local holder = Instance.new("Folder")
	holder.Name = "UiCheckCode"
	local clientClone = clientRoot:Clone()
	clientClone.Parent = holder
	local sharedClone = shared:Clone()

	local module: Instance? = clientClone
	for _, segment in string.split(storyPath, "/") do
		module = if module ~= nil then module:FindFirstChild(segment) else nil
	end
	if module == nil or not module:IsA("ModuleScript") then
		error(`No module at "{storyPath}" under {clientRoot:GetFullName()}`)
	end

	local originalName = shared.Name
	shared.Name = `{originalName}.UiCheckOriginal`
	sharedClone.Parent = ReplicatedStorage
	local ok, result = pcall(require, module :: ModuleScript)
	sharedClone.Parent = holder
	shared.Name = originalName
	if not ok then
		error(`Story failed to load: {result}`)
	end
	return result, { holder }
end

-- Default value of every UI Labs control, recursing into control groups.
local function controlValues(controls: any, overrides: { [string]: any }?): { [string]: any }
	local values: { [string]: any } = {}
	if typeof(controls) == "table" then
		for key, control in controls do
			if typeof(control) == "table" and control.EntryType == "Control" then
				values[key] = control.ControlValue
			elseif typeof(control) == "table" and control.EntryType == "ControlGroup" then
				values[key] = controlValues(control.Controls)
			else
				values[key] = control
			end
		end
	end
	if overrides ~= nil then
		for key, value in overrides do
			values[key] = value
		end
	end
	return values
end

local function harnessParent(): Instance
	if RunService:IsRunning() then
		local player = Players.LocalPlayer
		assert(player ~= nil, "Play mode checks run in the Client data model")
		return player:WaitForChild("PlayerGui")
	end
	-- Edit-mode captures draw StarterGui (ShowDevelopmentGui), never CoreGui.
	return StarterGui
end

local function clientCodeRoot(): Instance
	if RunService:IsRunning() then
		local player = Players.LocalPlayer
		assert(player ~= nil, "Play mode checks run in the Client data model")
		return player:WaitForChild("PlayerScripts"):WaitForChild("TS")
	end
	local root = StarterPlayer:FindFirstChild("StarterPlayerScripts")
	local code = if root ~= nil then root:FindFirstChild("TS") else nil
	assert(code ~= nil, "StarterPlayerScripts.TS is missing; is Rojo syncing?")
	return code
end

--- Unmounts the story, removes the harness GUI and code clones, and resets the
--- Device Simulator (Edit mode). Safe to call at any time.
function UiCheck.cleanup(): string
	local current = mounted
	mounted = nil
	if current ~= nil then
		pcall(current.unmount)
		for _, clone in current.clones do
			clone:Destroy()
		end
		current.gui:Destroy()
		if current.block ~= nil then
			current.block:Destroy()
		end
		if current.camera ~= nil then
			workspace.CurrentCamera.CFrame = current.camera
		end
	end
	-- The block lives in Workspace, which `place:fetch` captures: never leave it.
	local strayBlock = workspace:FindFirstChild(BILLBOARD_BLOCK_NAME)
	if strayBlock ~= nil then
		strayBlock:Destroy()
	end
	for _, parent in { StarterGui, harnessParent() } do
		local stray = parent:FindFirstChild(HARNESS_NAME)
		if stray ~= nil then
			stray:Destroy()
		end
	end
	if not RunService:IsRunning() then
		local service = simulator()
		if service ~= nil then
			pcall(function()
				service:StopSimulationAsync()
			end)
		end
	end
	return "UiCheck cleaned up; Studio viewport reset."
end

--- Lists the device matrix with its Play-mode top insets.
function UiCheck.devices(): string
	local lines = { "key | preset | Play top inset" }
	for _, device in DEVICES do
		table.insert(lines, `{device.key} | {device.name} | {device.playTopInset}`)
	end
	return table.concat(lines, "\n")
end

--- Sets the simulated device in Edit mode, for a Play-mode screen check that
--- follows. Accepts a matrix key or a preset display name.
function UiCheck.device(nameOrKey: string, resolution: { number }?): string
	assert(not RunService:IsRunning(), "Set the device in Edit mode, before starting Play")
	UiCheck.cleanup()
	setDevice(nameOrKey, resolution)
	local line = deviceLine()
	return `{line}\nviewport: {size(workspace.CurrentCamera.ViewportSize)}`
end

--- Renders a UI Labs story (or a function story) on a device and reports its
--- geometry. The story stays on screen for `screen_capture` until the next
--- `story()` or `cleanup()`. In Edit mode the safe area reserves the device's
--- Play-mode top bar; during Play the real one applies and the device is fixed.
function UiCheck.story(options: StoryOptions): string
	UiCheck.cleanup()
	if options.device ~= nil then
		assert(not RunService:IsRunning(), "The device is fixed during Play; set it in Edit mode first")
		setDevice(options.device, options.resolution)
	end

	local line, device = deviceLine()
	local running = RunService:IsRunning()
	local topInset = if running or device == nil then 0 else device.playTopInset

	local gui: LayerCollector
	local target: Frame
	local block: BasePart? = nil
	local savedCamera: CFrame? = nil
	local billboard = options.billboard
	if billboard ~= nil then
		assert(not running, "Billboard mode runs in Edit mode")
		topInset = 0
		local part = Instance.new("Part")
		part.Name = BILLBOARD_BLOCK_NAME
		part.Anchored = true
		part.CanCollide = false
		local blockSize = billboard.blockSize or DEFAULT_BLOCK_SIZE
		part.Size = blockSize
		part.Position = BILLBOARD_BLOCK_GROUND + Vector3.new(0, blockSize.Y / 2, 0)
		part.Parent = workspace
		block = part

		local studs = billboard.studs or 1
		local pixels = billboard.pixels
		local billboardGui = Instance.new("BillboardGui")
		billboardGui.Name = HARNESS_NAME
		billboardGui.Adornee = part
		billboardGui.Size = if pixels ~= nil
			then UDim2.fromOffset(pixels[1] or 0, pixels[2] or 0)
			else UDim2.fromScale(studs, studs)
		billboardGui.StudsOffsetWorldSpace = Vector3.new(0, billboard.height or 0, 0)
		-- AlwaysOnTop billboards are missing from screen captures.
		billboardGui.AlwaysOnTop = false
		billboardGui.LightInfluence = 0
		billboardGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
		billboardGui.Parent = part
		gui = billboardGui

		target = Instance.new("Frame")
		target.Name = "Billboard"
		target.BackgroundTransparency = 1
		target.Size = UDim2.fromScale(1, 1)
		target.Parent = billboardGui

		local camera = workspace.CurrentCamera
		savedCamera = camera.CFrame
		camera.CFrame = CFrame.lookAt(
			part.Position + (billboard.cameraOffset or DEFAULT_CAMERA_OFFSET),
			part.Position + (billboard.lookOffset or DEFAULT_LOOK_OFFSET)
		)
	else
		local screenGui = Instance.new("ScreenGui")
		screenGui.Name = HARNESS_NAME
		screenGui.ResetOnSpawn = false
		screenGui.IgnoreGuiInset = false
		screenGui.ScreenInsets = Enum.ScreenInsets.CoreUISafeInsets
		screenGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
		screenGui.DisplayOrder = 100
		gui = screenGui

		target = Instance.new("Frame")
		target.Name = "SafeArea"
		target.BackgroundTransparency = 1
		target.Position = UDim2.fromOffset(0, topInset)
		target.Size = UDim2.new(1, 0, 1, -topInset)
		target.Parent = screenGui
		screenGui.Parent = harnessParent()
	end

	local loaded, clones = requireFresh(clientCodeRoot(), options.story)
	local story: any = loaded
	local unmount: () -> ()
	if typeof(story) == "function" then
		local cleanup: any = (story :: (Frame) -> any)(target)
		unmount = function()
			if typeof(cleanup) == "function" then
				(cleanup :: () -> ())()
			end
		end
	elseif typeof(story) == "table" and story.react ~= nil and story.reactRoblox ~= nil then
		local props = { controls = controlValues(story.controls, options.controls), target = target }
		local root = story.reactRoblox.createRoot(Instance.new("Folder"))
		root:render(story.reactRoblox.createPortal(story.react.createElement(story.story, props), target))
		unmount = function()
			root:unmount()
		end
	else
		gui:Destroy()
		if block ~= nil then
			block:Destroy()
		end
		if savedCamera ~= nil then
			workspace.CurrentCamera.CFrame = savedCamera
		end
		for _, clone in clones do
			clone:Destroy()
		end
		error(`"{options.story}" is not a React or function story`)
	end
	mounted = { gui = gui, clones = clones, unmount = unmount, block = block, camera = savedCamera }
	task.wait(options.settle or DEFAULT_SETTLE)

	local billboardSize = if billboard == nil
		then ""
		elseif billboard.pixels ~= nil then "fixed pixels"
		else `{billboard.studs or 1} studs`
	local lines = {
		line,
		if billboard ~= nil
			then `viewport: {size(workspace.CurrentCamera.ViewportSize)} | billboard: {size(gui.AbsoluteSize)}`
				.. ` ({billboardSize}, {billboard.height or 0} above a test block)`
			else `viewport: {size(workspace.CurrentCamera.ViewportSize)} | safe area: {size(target.AbsoluteSize)}`
				.. (
					if running
						then " (Play)"
						elseif device ~= nil then ` (Edit, {topInset} px Play top bar reserved)`
						else " (Edit, no top bar reserved: device not in matrix)"
				),
		`story: {options.story}`,
	}
	local issueLines: { string } = {}
	local issues = collect(target, target, billboard == nil and isTouchDevice(), options.verbose == true, issueLines)
	table.insert(lines, `issues: {issues}`)
	for _, issue in issueLines do
		table.insert(lines, issue)
	end
	return table.concat(lines, "\n")
end

--- Reports the live UI in Play mode (Client data model): viewport, top bar
--- inset and safe area, then the issues in each enabled `PlayerGui` screen.
--- Captures show `TouchGui` but not the top bar, chat, or leaderboard, so check
--- those zones from these numbers.
function UiCheck.measure(options: MeasureOptions?): string
	assert(RunService:IsRunning(), "measure() reads PlayerGui; start Play and run it in the Client data model")
	local player = Players.LocalPlayer
	assert(player ~= nil, "measure() runs in the Client data model")
	local playerGui = player:WaitForChild("PlayerGui")
	local verbose = options ~= nil and options.verbose == true
	local only = if options ~= nil then options.gui else nil

	local probe = Instance.new("ScreenGui")
	probe.Name = "UiCheckProbe"
	probe.IgnoreGuiInset = false
	probe.ScreenInsets = Enum.ScreenInsets.CoreUISafeInsets
	probe.Parent = playerGui
	task.wait()
	local viewport = workspace.CurrentCamera.ViewportSize
	local safeArea = probe.AbsoluteSize
	local safeOrigin = probe.AbsolutePosition
	probe:Destroy()
	local insetTopLeft = GuiService:GetGuiInset()

	local line = deviceLine()
	local lines = {
		line,
		`viewport: {size(viewport)} | safe area: {size(safeArea)} at {math.round(safeOrigin.X)},{math.round(
			safeOrigin.Y
		)} | GetGuiInset top-left: {size(insetTopLeft)}`,
		`Play top inset (for the device matrix): {math.round(viewport.Y - safeArea.Y)}`,
	}
	if StarterGui:FindFirstChild(HARNESS_NAME) ~= nil then
		table.insert(lines, `WARNING: StarterGui.{HARNESS_NAME} was left behind and is cloned into PlayerGui`)
	end

	local touch = isTouchDevice()
	for _, screen in playerGui:GetChildren() do
		local wanted = if only ~= nil then screen.Name == only else ROBLOX_SCREENS[screen.Name] == nil
		if screen:IsA("ScreenGui") and screen.Enabled and wanted then
			local issueLines: { string } = {}
			local issues = collect(screen, screen, touch, verbose, issueLines)
			table.insert(lines, `{screen.Name}: {issues} issue(s), area {size(screen.AbsoluteSize)}`)
			for _, issue in issueLines do
				table.insert(lines, issue)
			end
		end
	end
	return table.concat(lines, "\n")
end

-- selene: allow(global_usage)
_G.UiCheck = UiCheck

return `UiCheck loaded into the {if RunService:IsRunning() then "Play" else "Edit"} data model. Devices:\n{UiCheck.devices()}`
