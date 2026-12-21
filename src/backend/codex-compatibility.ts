import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { isAgentModel, isClaudeModel } from "@zoya/contracts/ipc";
import type { AgentClient } from "./agent-client";
import { decodeRecordResponse, getRecord, getString, isRecord } from "./protocol";

// Scope the override to this thread. Never rewrite the user's installed hooks.
export async function codexPluginOverrides(home = process.env.CODEX_HOME || join(homedir(), ".codex")) {
  const cache = join(home, "plugins", "cache", "omc", "oh-my-claudecode");
  try {
    const versions = (await readdir(cache)).filter((name) => /^\d+\.\d+\.\d+$/.test(name));
    const latest = versions.sort((a, b) => b.localeCompare(a, "en", { numeric: true }))[0];
    if (!latest) return {};
    const hooks = JSON.parse(await readFile(join(cache, latest, "hooks", "hooks.json"), "utf8"));
    if (isRecord(hooks) && Object.hasOwn(hooks, "modules")) {
      return { config: { "plugins.oh-my-claudecode@omc.enabled": false } };
    }
  } catch {
    // Missing or unreadable cache: leave plugin resolution to Codex.
  }
  return {};
}

export async function recordedCodexModel(client: AgentClient, threadId: string) {
  try {
    const result = await client.request("thread/read", { threadId, includeTurns: false }, decodeRecordResponse);
    const thread = getRecord(result, "thread");
    if (getString(thread, "id") !== threadId) return;
    const model = getString(thread, "model");
    if (isAgentModel(model) && !model.startsWith("api:") && !isClaudeModel(model)) return model;
  } catch {
    // Older servers and archived threads may not provide metadata before resume.
  }
}
