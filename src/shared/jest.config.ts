import type { Config } from "@rbxts/jest";
import { ReplicatedStorage } from "@rbxts/services";

const setupModule = ReplicatedStorage.FindFirstChild("JestSetup");

export = {
	displayName: "shared",
	testMatch: ["**/__tests__/**/*.spec"],
	setupFiles: setupModule?.IsA("ModuleScript") ? [setupModule] : [],
} satisfies Config;
