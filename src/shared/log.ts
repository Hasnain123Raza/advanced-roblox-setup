import { ReplicatedStorage, RunService } from "@rbxts/services";

// ReplicatedStorage boolean attribute overriding whether debug lines print. Unset means "only in Studio"; set it from
// the server command bar to toggle debug logging in a live server (it replicates to clients).
const DEBUG_LOGGING_ATTRIBUTE = "DebugLogging";

type LogValue = string | number | boolean | undefined;

/**
 * Structured key/value context appended to a log line as sorted `key=value` pairs. Fields set to `undefined` are
 * omitted.
 */
export type LogFields = Readonly<Record<string, string | number | boolean | undefined>>;

/**
 * Scoped logger writing through Roblox's built-in `print` and `warn`.
 *
 * Levels follow where Roblox sends each call: `warn` (and uncaught errors) reach the Creator Dashboard Error Report
 * from live servers and clients, while `print` only reaches the developer console. Use `warn` for problems a developer
 * must fix, never for anything a client can trigger at will.
 */
export interface Logger {
	/**
	 * Prints a diagnostic line, only in Studio or while the `ReplicatedStorage` `DebugLogging` attribute is `true`
	 * (`false` silences it in Studio too).
	 */
	readonly debug: (message: string, fields?: LogFields) => void;
	/** Prints a rare lifecycle line (startup, session start and end). */
	readonly info: (message: string, fields?: LogFields) => void;
	/**
	 * Warns about a problem a developer should fix. Only `[scope] message` is warned (so the Error Report groups by it);
	 * the fields are printed on the next console line.
	 */
	readonly warn: (message: string, fields?: LogFields) => void;
}

const IS_STUDIO = RunService.IsStudio();

function isDebugLoggingEnabled(): boolean {
	const override = ReplicatedStorage.GetAttribute(DEBUG_LOGGING_ATTRIBUTE);
	return typeIs(override, "boolean") ? override : IS_STUDIO;
}

function formatValue(value: LogValue): string {
	if (typeIs(value, "number")) {
		return math.floor(value) === value ? tostring(value) : string.format("%.2f", value);
	}
	return tostring(value);
}

/**
 * Formats a log line as `[scope] message key=value ...` with fields sorted by key, so the message text stays stable
 * for Error Report grouping and the variable data trails it.
 *
 * @param scope - Subsystem name shown in brackets (e.g. `"ExampleService"`).
 * @param message - Fixed, human-readable message text.
 * @param fields - Optional structured context; fields set to `undefined` are omitted.
 * @returns The formatted log line.
 */
export function formatLogLine(scope: string, message: string, fields?: LogFields): string {
	let line = `[${scope}] ${message}`;
	if (fields === undefined) {
		return line;
	}
	const keys: string[] = [];
	for (const [key] of pairs(fields)) {
		keys.push(key);
	}
	keys.sort();
	for (const key of keys) {
		line += ` ${key}=${formatValue(fields[key])}`;
	}
	return line;
}

/**
 * A warning split for the Error Report.
 */
export interface SplitWarning {
	/** `[scope] message`, the fixed text sent through `warn`. */
	readonly warning: string;
	/** The full line with fields, printed after it; `undefined` when no field is defined. */
	readonly detail: string | undefined;
}

/**
 * Splits a warning into the fixed text sent to the Error Report and the detail line printed after it.
 *
 * @param scope - Subsystem name shown in brackets.
 * @param message - Fixed message text.
 * @param fields - Optional context; only defined values count.
 * @returns `warning` is `[scope] message`; `detail` is the full line, or `undefined` when no field is defined.
 */
export function splitWarning(scope: string, message: string, fields?: LogFields): SplitWarning {
	let hasField = false;
	if (fields !== undefined) {
		for (const [, value] of pairs(fields)) {
			if (typeIs(value, "string") || typeIs(value, "number") || typeIs(value, "boolean")) {
				hasField = true;
				break;
			}
		}
	}
	return {
		warning: `[${scope}] ${message}`,
		detail: hasField ? formatLogLine(scope, message, fields) : undefined,
	};
}

/**
 * Picks the logger method for a content check in a module both sides load: `warn` on the server, `debug` on a client.
 *
 * @param logger - The module's logger.
 * @returns `logger.warn` on the server, `logger.debug` on a client.
 */
export function warnOnServerOnly(logger: Logger): Logger["warn"] {
	return RunService.IsServer() ? logger.warn : logger.debug;
}

/**
 * Creates a {@link Logger} that prefixes every line with `[scope]`.
 *
 * @param scope - Subsystem name shown in brackets (e.g. `"ExampleService"`).
 * @returns A scoped {@link Logger}.
 */
export function createLogger(scope: string): Logger {
	const warnWithDetail = (message: string, fields?: LogFields): void => {
		const { warning, detail } = splitWarning(scope, message, fields);
		warn(warning);
		if (detail !== undefined) {
			print(detail);
		}
	};
	return {
		debug: (message, fields) => {
			if (isDebugLoggingEnabled()) {
				print(formatLogLine(scope, message, fields));
			}
		},
		info: (message, fields) => {
			print(formatLogLine(scope, message, fields));
		},
		warn: warnWithDetail,
	};
}
