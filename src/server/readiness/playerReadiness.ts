import { Players } from "@rbxts/services";

import { type Logger, createLogger } from "shared/log";

import { runProtectedHook } from "shared/events/protectedHook";

/**
 * The stages of a player's join. They are unordered flags, not a ladder.
 */
export const READY_STAGES = ["joined", "playable"] as const;

/**
 * One stage of a player's join. Part of the readiness contract.
 */
export type ReadyStage = (typeof READY_STAGES)[number];

/**
 * What the owning systems reach and everyone else waits on (`docs/architecture.md`).
 */
export interface PlayerReadiness<K extends defined = Player> {
	/**
	 * The owning system says the stage was reached, on the line after the state the stage implies exists (an observer
	 * runs inside this call). Idempotent: callbacks fire once. Refused for a player who was forgotten.
	 */
	readonly reach: (player: K, stage: ReadyStage) => void;
	/** Whether the stage was reached. */
	readonly has: (player: K, stage: ReadyStage) => boolean;
	/**
	 * Runs `fn` at once if the stage was reached, else once when it is; never for a player who left. A throwing `fn` is
	 * logged and does not stop the next. Returns an idempotent cancel.
	 */
	readonly observeReady: (player: K, stage: ReadyStage, fn: () => void) => () => void;
	/**
	 * First step for a player who is leaving: pending callbacks never fire and later `reach` / `observeReady` calls are
	 * refused, but `has` still answers as before, so other `PlayerRemoving` handlers read what the player had. Idempotent.
	 */
	readonly cancelPending: (player: K) => void;
	/** Drops everything for a player who left, reached flags included. Implies `cancelPending`. */
	readonly forget: (player: K) => void;
}

interface Waiter {
	readonly fn: () => void;
	live: boolean;
}

interface PlayerStages {
	readonly reached: Set<ReadyStage>;
	readonly waiting: Map<ReadyStage, Waiter[]>;
}

/**
 * Creates the readiness store. The engine-free core of {@link startPlayerReadiness}, generic over the player key so a
 * spec can use strings.
 *
 * @param log - Logger a failing callback is reported through.
 * @returns The store.
 */
export function createPlayerReadiness<K extends defined = Player>(log: Logger): PlayerReadiness<K> {
	const players = new Map<K, PlayerStages>();
	// Weak, so a player who left costs nothing once nothing else holds them.
	const forgotten = new WeakSet<object>();
	const isForgotten = (player: K): boolean => forgotten.has(player);

	const stagesOf = (player: K): PlayerStages => {
		let stages = players.get(player);
		if (stages === undefined) {
			stages = { reached: new Set(), waiting: new Map() };
			players.set(player, stages);
		}
		return stages;
	};

	const run = (stage: ReadyStage, waiter: Waiter): void => {
		if (waiter.live) {
			waiter.live = false;
			runProtectedHook(log, `ready: ${stage}`, waiter.fn);
		}
	};

	const readiness: PlayerReadiness<K> = {
		reach: (player, stage) => {
			if (isForgotten(player)) {
				return;
			}
			const stages = stagesOf(player);
			if (stages.reached.has(stage)) {
				return;
			}
			stages.reached.add(stage);
			const waiting = stages.waiting.get(stage);
			stages.waiting.delete(stage);
			if (waiting !== undefined) {
				for (const waiter of waiting) {
					run(stage, waiter);
				}
			}
		},
		has: (player, stage) => players.get(player)?.reached.has(stage) === true,
		observeReady: (player, stage, fn) => {
			const waiter: Waiter = { fn, live: true };
			if (isForgotten(player)) {
				waiter.live = false;
				return () => undefined;
			}
			const stages = stagesOf(player);
			if (stages.reached.has(stage)) {
				run(stage, waiter);
				return () => undefined;
			}
			let waiting = stages.waiting.get(stage);
			if (waiting === undefined) {
				waiting = [];
				stages.waiting.set(stage, waiting);
			}
			waiting.push(waiter);
			return () => {
				waiter.live = false;
			};
		},
		cancelPending: (player) => {
			forgotten.add(player);
			const stages = players.get(player);
			if (stages !== undefined) {
				for (const [, waiting] of stages.waiting) {
					for (const waiter of waiting) {
						waiter.live = false;
					}
				}
				stages.waiting.clear();
			}
		},
		forget: (player) => {
			readiness.cancelPending(player);
			players.delete(player);
		},
	};
	return readiness;
}

const log = createLogger("Readiness");

/**
 * Starts the readiness store for the game's players: reaches `joined` for every player who enters, and forgets a
 * player who leaves: at once pending waiters are cancelled, and one step later (`task.defer`) the reached flags are
 * cleared, so other `PlayerRemoving` handlers still read `has` as before.
 *
 * @returns The store.
 */
export function startPlayerReadiness(): PlayerReadiness {
	const readiness = createPlayerReadiness(log);
	for (const player of Players.GetPlayers()) {
		readiness.reach(player, "joined");
	}
	Players.PlayerAdded.Connect((player) => {
		readiness.reach(player, "joined");
	});
	Players.PlayerRemoving.Connect((player) => {
		readiness.cancelPending(player);
		task.defer(() => {
			readiness.forget(player);
		});
	});
	log.info("started");
	return readiness;
}
