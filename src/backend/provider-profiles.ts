import { join } from "node:path";
import type { AgentProviderId } from "@zoya/contracts/ipc";

export interface Connection {
  endpointId: string;
  providerId: string;
  id: string;
  name: string;
  modelName: string;
  url: string;
  model: string;
  key: string;
}
export interface Profile {
  executable: string;
  home?: string;
}
export const profiles: Partial<Record<AgentProviderId, Profile>> = {};
export const connections: Connection[] = [];
export function profileEnv(home?: string): NodeJS.ProcessEnv {
  if (!home) return process.env;
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env))
    if (
      /^(path|pathext|systemroot|windir|temp|tmp|comspec|lang|programfiles|programdata|number_of_processors|processor_architecture)$/i.test(
        k,
      )
    )
      env[k] = v;
  return {
    ...env,
    HOME: home,
    USERPROFILE: home,
    APPDATA: join(home, "roaming"),
    LOCALAPPDATA: join(home, "local"),
    XDG_CONFIG_HOME: join(home, "config"),
    XDG_DATA_HOME: join(home, "data"),
    XDG_CACHE_HOME: join(home, "cache"),
    XDG_STATE_HOME: join(home, "state"),
    CODEX_HOME: join(home, ".codex"),
    CLAUDE_CONFIG_DIR: join(home, ".claude"),
    DISABLE_AUTOUPDATER: "1",
    OPENCODE_DISABLE_AUTOUPDATE: "1",
    OPENCODE_DISABLE_PROJECT_CONFIG: "1",
    OPENCODE_DISABLE_DEFAULT_PLUGINS: "1",
    OPENCODE_DISABLE_CLAUDE_CODE: "1",
  };
}
