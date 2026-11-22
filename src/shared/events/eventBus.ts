import type { Logger } from "shared/log";

import { runProtectedHook } from "./protectedHook";

/**
 * What a system that only announces facts receives.
 */
export interface EventEmitter<E> {
	/** Announces a fact: runs every listener now, in this thread, and never throws. */
	readonly emit: <K extends keyof E & string>(name: K, payload: E[K]) => void;
}

/**
 * What a system that only listens receives.
 */
export interface EventListeners<E> {
	/**
	 * Listens to `name`. `log` is the listener's own logger scope: a throw is warned as `hook failed: <name>` under it.
	 *
	 * @returns An idempotent unsubscribe.
	 */
	readonly on: <K extends keyof E & string>(name: K, listener: (payload: E[K]) => void, log: Logger) => () => void;
}

/**
 * A bus: both halves.
 */
export type EventBus<E> = EventEmitter<E> & EventListeners<E>;

interface Subscription {
	readonly listener: (payload: unknown) => void;
	readonly log: Logger;
	live: boolean;
}

/**
 * Creates a synchronous typed event bus (`docs/architecture.md`). `emit` runs the listeners in the emitter's thread,
 * depth first, each protected by `runProtectedHook` under its own logger; a listener may subscribe or unsubscribe while an
 * emit runs (it works on a snapshot). Listeners must not yield and may not rely on running before or after another.
 *
 * @returns A new bus, owned by its creator (`main.server.ts`, `main.client.ts`); there is no module-level instance.
 */
export function createEventBus<E>(): EventBus<E> {
	const subscriptions = new Map<string, Subscription[]>();
	return {
		emit: (name, payload) => {
			// A copy: a listener may subscribe or unsubscribe while this runs.
			const snapshot = [...(subscriptions.get(name) ?? [])];
			for (const subscription of snapshot) {
				if (!subscription.live) {
					continue;
				}
				runProtectedHook(subscription.log, name, () => {
					subscription.listener(payload);
				});
			}
		},
		on: (name, listener, log) => {
			// The one erasure: a listener of `E[K]` is stored as a listener of `unknown`.
			// type-coverage:ignore-next-line -- the subscription map holds listeners of every event of the bus
			const subscription: Subscription = { listener: listener as (payload: unknown) => void, log, live: true };
			const list = subscriptions.get(name) ?? [];
			list.push(subscription);
			subscriptions.set(name, list);
			return () => {
				subscription.live = false;
				const current = subscriptions.get(name);
				if (current !== undefined) {
					subscriptions.set(
						name,
						current.filter((entry) => entry !== subscription),
					);
				}
			};
		},
	};
}
