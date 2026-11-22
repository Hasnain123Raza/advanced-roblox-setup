import { makeGreeting } from "shared/greeting";
import { createEventBus } from "shared/events/eventBus";

import { startLocalization } from "./localization/translatorService";
import { startExampleController } from "./example/exampleController";
import { startSafeAreaProbe } from "./ui/safeArea";
import type { ClientExampleEvents } from "./example/exampleEvents";

print(makeGreeting("main.client.ts"));

// The client event bus: each controller is handed the half it uses.
const events = createEventBus<ClientExampleEvents>();

startLocalization();

startExampleController({ events });

// The safe-area probe: a hidden CoreUISafeInsets GUI the UI measures against.
startSafeAreaProbe();
