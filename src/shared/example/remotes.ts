import { createRemotes, namespace, remote } from "@rbxts/remo";
import type { Server } from "@rbxts/remo";
import { t } from "@rbxts/t";

/**
 * Typed client-server remotes of the example feature (`docs/architecture.md`). The ping is one-way from the client;
 * the server validates it, rate-limits it, and only then acts on it.
 */
export const exampleRemotes = createRemotes({
	/** Example remotes namespace. */
	example: namespace({
		/** Client-to-server: one neutral ping; `count` is bounded server-side. */
		ping: remote<Server, [message: string, count: number]>(t.string, t.number),
	}),
});
