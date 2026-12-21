import type { AgentProviderId, MacPermissionId } from "@zoya/contracts/ipc";
import { isDynamicRecord } from "@zoya/contracts/runtime-values";

export function parseProvider(input: unknown): AgentProviderId {
  if (!isDynamicRecord(input)) throw new Error("Setup input is required.");
  const provider = input.preferredProvider;
  if (provider !== "codex" && provider !== "claude" && provider !== "opencode") throw new Error("Unknown provider.");
  return provider;
}

export function parseMacPermission(input: unknown): MacPermissionId {
  if (input !== "screen-recording" && input !== "accessibility") {
    throw new Error("Unknown macOS permission.");
  }
  return input;
}
