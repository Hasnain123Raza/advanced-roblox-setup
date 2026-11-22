import { makeGreeting } from "shared/greeting";
import { createEventBus } from "shared/events/eventBus";

import { startExampleService } from "./example/exampleService";
import type { ExampleEvents } from "./example/exampleEvents";
import { startPlayerReadiness } from "./readiness/playerReadiness";

print(makeGreeting("main.server.ts"));

// The server event bus: producers get the emitter half, listeners subscribe in their own start function.
const events = createEventBus<ExampleEvents>();

// Who has joined and can play (`docs/architecture.md`).
startPlayerReadiness();

startExampleService({ events });
