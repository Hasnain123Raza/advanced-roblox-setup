import type { EventEmitter } from "shared/events/eventBus";
import { exampleRemotes } from "shared/example/remotes";

import type { ClientExampleEvents } from "./exampleEvents";

/**
 * Starts the neutral example controller: fires the example `ping` remote once with a neutral payload and announces
 * it on the client bus. Takes only the emitter half of the client bus and returns nothing, like every controller.
 *
 * @param deps - Dependencies of the controller.
 * @param deps.events - The emitter half of the client event bus.
 */
export function startExampleController(deps: { events: EventEmitter<ClientExampleEvents> }): void {
	const message = "hello";
	const count = 1;
	exampleRemotes.example.ping.fire(message, count);
	deps.events.emit("ExamplePingSent", { message, count });
}
