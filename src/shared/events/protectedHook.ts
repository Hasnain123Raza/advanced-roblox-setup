import type { Logger } from "shared/log";

/**
 * Runs a callback that another system handed in (a listener, an actor hook), so a bug in it cannot break the caller:
 * an error is caught and warned instead of propagating.
 *
 * @param log - Logger of the calling system.
 * @param hook - Name of the hook, part of the warning on failure.
 * @param callback - The call to protect.
 */
export function runProtectedHook(log: Logger, hook: string, callback: () => void): void {
	const [ok, err] = pcall(callback);
	if (!ok) {
		log.warn(`hook failed: ${hook}`, { error: tostring(err) });
	}
}
