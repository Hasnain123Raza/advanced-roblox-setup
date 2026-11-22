import React from "@rbxts/react";
import { Players } from "@rbxts/services";

/** Handle over the safe-area probe started by {@link startSafeAreaProbe}. */
export interface SafeAreaProbe {
	/** The safe area in absolute screen pixels, or `Vector2.zero` before the probe is mounted. */
	readonly get: () => Vector2;
	/** Stops the probe: disconnects its signals and destroys its `ScreenGui`. */
	readonly stop: () => void;
}

interface ActiveProbe {
	readonly handle: SafeAreaProbe;
	readonly size: Vector2;
	readonly subscribers: Set<(size: Vector2) => void>;
	readonly connections: RBXScriptConnection[];
	gui: ScreenGui | undefined;
}

let activeProbe: ActiveProbe | undefined;

/**
 * Starts the safe-area probe: a hidden `ScreenGui` with `CoreUISafeInsets` whose size is the screen's safe area
 * (top bar and notch included). Idempotent: a second call returns the running probe's handle. Inert when there is
 * no `PlayerGui` yet (for example in Edit mode); `get` then returns `Vector2.zero`.
 *
 * @returns A handle to read the size and to stop the probe.
 */
export function startSafeAreaProbe(): SafeAreaProbe {
	if (activeProbe !== undefined) {
		return activeProbe.handle;
	}
	const state: {
		size: Vector2;
		subscribers: Set<(size: Vector2) => void>;
		connections: RBXScriptConnection[];
		gui: ScreenGui | undefined;
	} = { size: Vector2.zero, subscribers: new Set(), connections: [], gui: undefined };
	const notify = (): void => {
		for (const subscriber of state.subscribers) {
			subscriber(state.size);
		}
	};
	const handle: SafeAreaProbe = {
		get: () => state.size,
		stop: () => {
			for (const connection of state.connections) {
				connection.Disconnect();
			}
			state.gui?.Destroy();
			state.subscribers.clear();
			activeProbe = undefined;
		},
	};
	activeProbe = {
		handle,
		size: state.size,
		subscribers: state.subscribers,
		connections: state.connections,
		gui: undefined,
	};
	const localPlayer = Players.LocalPlayer;
	const playerGui = localPlayer.FindFirstChildOfClass("PlayerGui");
	if (playerGui === undefined) {
		return handle;
	}
	const gui = new Instance("ScreenGui");
	gui.Name = "SafeAreaProbe";
	gui.ResetOnSpawn = false;
	gui.ScreenInsets = Enum.ScreenInsets.CoreUISafeInsets;
	gui.IgnoreGuiInset = false;
	gui.Parent = playerGui;
	state.gui = gui;
	activeProbe.gui = gui;
	const recompute = (): void => {
		if (state.size !== gui.AbsoluteSize) {
			state.size = gui.AbsoluteSize;
			notify();
		}
	};
	state.connections.push(gui.GetPropertyChangedSignal("AbsoluteSize").Connect(recompute));
	state.connections.push(gui.GetPropertyChangedSignal("AbsolutePosition").Connect(recompute));
	recompute();
	return handle;
}

/**
 * The safe area in absolute screen pixels, updated when the probe reports a new size. Starts the probe once if it
 * is not running.
 *
 * @returns The current safe-area size.
 */
export function useSafeAreaSize(): Vector2 {
	const [size, setSize] = React.useState<Vector2>(() => startSafeAreaProbe().get());
	React.useEffect(() => {
		startSafeAreaProbe();
		const subscriber = (incoming: Vector2): void => {
			setSize(incoming);
		};
		activeProbe?.subscribers.add(subscriber);
		return () => {
			activeProbe?.subscribers.delete(subscriber);
		};
	}, []);
	return size;
}
