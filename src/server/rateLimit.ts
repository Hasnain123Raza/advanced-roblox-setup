import { Players } from "@rbxts/services";

/**
 * Rate limiter enforcing a minimum interval between accepted requests, per key.
 */
export interface RateLimiter<K> {
	/** Returns `true` and records the timestamp if `key` is outside the cooldown window; `false` otherwise. */
	readonly consume: (key: K) => boolean;
	/** Drops what is tracked for `key`, so its next request is accepted. */
	readonly forget: (key: K) => void;
}

/**
 * Per-player server rate limiter enforcing a minimum interval between accepted requests.
 */
export interface PlayerRateLimiter {
	/** Returns `true` and records the timestamp if `player` is outside the cooldown window; `false` otherwise. */
	readonly consume: (player: Player) => boolean;
}

/**
 * Creates a rate limiter for any kind of key. The caller forgets a key that goes away ({@link RateLimiter.forget});
 * for players, {@link createPlayerRateLimiter} does it.
 *
 * @param minIntervalSeconds - Minimum elapsed seconds required between accepted calls per key.
 * @param clock - Returns the current time in seconds (`os.clock` by default; a spec passes its own).
 * @returns A {@link RateLimiter} handle.
 */
export function createRateLimiter<K>(minIntervalSeconds: number, clock: () => number = os.clock): RateLimiter<K> {
	const lastAt = new Map<K, number>();

	return {
		consume: (key) => {
			const now = clock();
			const previous = lastAt.get(key);
			if (previous !== undefined && now - previous < minIntervalSeconds) {
				return false;
			}
			lastAt.set(key, now);
			return true;
		},
		forget: (key) => {
			lastAt.delete(key);
		},
	};
}

// The `forget` of every player limiter, called for a player who leaves through one shared `Players.PlayerRemoving`
// connection (made with the first player limiter). Limiters live as long as the server, so nothing is ever removed.
const playerForgets: ((player: Player) => void)[] = [];
let playerRemovingConn: RBXScriptConnection | undefined;

/**
 * Creates a per-player rate limiter that automatically clears entries when players leave the server. Create it once,
 * when the service starts: a player limiter is registered for the life of the server and cannot be released (use
 * {@link createRateLimiter} for anything shorter-lived).
 *
 * @param minIntervalSeconds - Minimum elapsed seconds required between accepted calls per player.
 * @returns A {@link PlayerRateLimiter} handle.
 */
export function createPlayerRateLimiter(minIntervalSeconds: number): PlayerRateLimiter {
	const limiter = createRateLimiter<Player>(minIntervalSeconds);
	playerForgets.push(limiter.forget);
	playerRemovingConn ??= Players.PlayerRemoving.Connect((player) => {
		for (const forget of playerForgets) {
			forget(player);
		}
	});

	return { consume: limiter.consume };
}
