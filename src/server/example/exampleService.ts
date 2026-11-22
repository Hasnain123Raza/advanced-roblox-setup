import { Players } from "@rbxts/services";

import type { EventEmitter } from "shared/events/eventBus";
import { exampleRemotes } from "shared/example/remotes";
import { createLogger } from "shared/log";
import { isNonNegativeInteger } from "shared/remotes/guards";

import { createRateLimiter } from "../rateLimit";
import type { ExampleEvents } from "./exampleEvents";

const log = createLogger("Example");

/** The longest message a ping may carry, in bytes. */
const MAX_MESSAGE_LENGTH = 128;
/** Minimum seconds between accepted pings from one player. */
const PING_MIN_INTERVAL_SECONDS = 1;

/**
 * The example service's handle: the only surface other systems may call. It works in user ids; the remote boundary
 * below is the only place that touches `Player`.
 */
export interface ExampleServiceHandle {
	/**
	 * Records a ping from `userId` and announces it, if it is valid and outside the player's cooldown.
	 *
	 * @returns `true` when the ping was accepted, `false` when refused (invalid or rate-limited).
	 */
	readonly ping: (userId: number, message: string, count: number) => boolean;
}

/**
 * Starts the neutral example service: accepts one `ping` per player per second through the example remote, keeps a
 * count of accepted pings per player, and announces each acceptance on the bus. Per-player state lives in this call
 * only (no module state) and is cleared in one `Players.PlayerRemoving` handler. Refusals are logged at `debug`,
 * never `warn`: a client can trigger them at will.
 *
 * @param deps - Dependencies of the service.
 * @param deps.events - The emitter half of the server event bus.
 * @returns The service handle.
 */
export function startExampleService(deps: { events: EventEmitter<ExampleEvents> }): ExampleServiceHandle {
	const counts = new Map<number, number>();
	// Keyed by user id, not Player, so the handle and its spec need no Player instance. The handler below clears
	// both the counts and this limiter's entries on leave.
	const quota = createRateLimiter<number>(PING_MIN_INTERVAL_SECONDS);

	const handle: ExampleServiceHandle = {
		ping: (userId, message, count) => {
			if (!isNonNegativeInteger(count) || message.size() > MAX_MESSAGE_LENGTH) {
				log.debug("ping refused", { userId, count: tostring(count), reason: "invalid" });
				return false;
			}
			if (!quota.consume(userId)) {
				log.debug("ping refused", { userId, reason: "rate limited" });
				return false;
			}
			counts.set(userId, (counts.get(userId) ?? 0) + 1);
			deps.events.emit("ExamplePinged", { userId, message, count });
			return true;
		},
	};

	Players.PlayerRemoving.Connect((player) => {
		counts.delete(player.UserId);
		quota.forget(player.UserId);
	});

	exampleRemotes.example.ping.connect((player, message, count) => {
		handle.ping(player.UserId, message, count);
	});

	log.info("started");
	return handle;
}
