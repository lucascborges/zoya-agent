import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isAgentModel } from "@zoya/contracts/ipc";
import { afterEach, expect, it, vi } from "vitest";
import { connections, profileEnv, profiles } from "../backend/provider-profiles";
import {
  endpoint,
  launchWindowsLogin,
  type ProviderCommandOptions,
  type ProviderCommandRunner,
  providerLoginArgs,
  providerManager,
} from "./provider-manager";

const storage = {
  isEncryptionAvailable: () => true,
  encryptString: (value: string) => Buffer.from(value.split("").reverse().join("")),
  decryptString: (value: Buffer) => value.toString().split("").reverse().join(""),
};
it("uses the first-run browser sign-in for Claude on Windows", () => {
  expect(providerLoginArgs("claude", "win32")).toEqual([]);
  expect(providerLoginArgs("codex", "win32")).toEqual(["login"]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  connections.length = 0;
  delete profiles.opencode;
});
it("keeps personal credentials and plugins out of managed profiles", () => {
  vi.stubEnv("CODEX_HOME", "personal");
  vi.stubEnv("ANTHROPIC_API_KEY", "fixture");
  vi.stubEnv("OPENCODE_CONFIG_CONTENT", "personal");
  expect(profileEnv().CODEX_HOME).toBe("personal");
  const isolated = profileEnv("clean");
  expect(isolated.CODEX_HOME).toBe(join("clean", ".codex"));
  expect(isolated.CLAUDE_CONFIG_DIR).toBe(join("clean", ".claude"));
  expect(isolated.ANTHROPIC_API_KEY).toBeUndefined();
  expect(isolated.OPENCODE_CONFIG_CONTENT).toBeUndefined();
});
it.each([
  "http://example.org",
  "https://a:b@example.org",
  "https://example.org?key=test",
  "file:///tmp/foo",
  "http://localhost.example.org",
])("rejects unsafe base %s", (url) => expect(() => endpoint(url)).toThrow());
it("discovers, stores, edits and removes custom providers without exposing keys", async () => {
  const root = await mkdtemp(join(tmpdir(), "zoya-manager-"));
  try {
    const manage = await providerManager(root, storage, async () => undefined);
    const args = {
      providerId: "local-llm",
      name: "test",
      url: "http://127.0.0.1:1234/v1/",
      key: "test-key",
      models: JSON.stringify([{ model: "demo", name: "Demo" }]),
    };
    const mock = vi.fn(async () => Response.json({ data: [{ id: "demo", name: "Demo model" }] }));
    vi.stubGlobal("fetch", mock);
    const discovered = await manage({ ...args, action: "discover" });
    expect(mock).toHaveBeenCalledWith(
      "http://127.0.0.1:1234/v1/models",
      expect.objectContaining({ redirect: "error" }),
    );
    expect(discovered.discoveredModels).toEqual([{ model: "demo", name: "Demo model" }]);
    expect((await manage({ action: "list" })).apis).toHaveLength(0);
    await manage({ ...args, action: "add" });
    const result = await manage({
      ...args,
      providerId: "other",
      name: "other",
      key: "",
      models: JSON.stringify([{ model: "demo", name: "Other model" }]),
      action: "add",
    });
    expect(result.apis[0].id).not.toBe(result.apis[1].id);
    expect(result.apis[0].providerId).toBe("local-llm");
    expect(result.apis[0].models).toHaveLength(1);
    expect(isAgentModel(`api:${result.apis[0].id}`)).toBe(true);
    expect(isAgentModel("api:bad")).toBe(false);
    expect(JSON.stringify(result)).not.toContain("test-key");
    expect(await readFile(join(root, "settings.json"), "utf8")).not.toContain("test-key");
    const reload = await providerManager(root, storage, async () => undefined);
    expect(connections[0].key).toBe("test-key");
    expect(connections[0]).toMatchObject({
      providerId: "local-llm",
      model: "demo",
      modelName: "Demo",
      key: "test-key",
    });
    const first = result.apis[0];
    const edited = await reload({
      action: "edit",
      id: first.id,
      providerId: "renamed-provider",
      name: "Renamed",
      url: "http://127.0.0.1:1234/v1",
      key: "",
      models: JSON.stringify([
        { ...first.models[0], name: "Renamed model" },
        { model: "second", name: "Second" },
      ]),
    });
    expect(edited.apis[0].providerId).toBe("renamed-provider");
    expect(edited.apis[0].hasKey).toBe(true);
    expect(connections[0]).toMatchObject({ name: "Renamed", modelName: "Renamed model", key: "test-key" });
    expect(connections).toHaveLength(3);
    const laterModelId = edited.apis[0].models[1].id;
    const guarded = await providerManager(
      root,
      storage,
      async () => undefined,
      undefined,
      undefined,
      undefined,
      (modelIds) => modelIds.includes(laterModelId),
    );
    await expect(guarded({ action: "remove", id: edited.apis[0].id })).rejects.toThrow(
      "Troque primeiro o modelo dos agentes que usam este provedor.",
    );
    await expect(
      guarded({
        ...args,
        action: "edit",
        id: edited.apis[0].id,
        providerId: edited.apis[0].providerId,
        name: edited.apis[0].name,
        url: edited.apis[0].url,
        models: JSON.stringify([edited.apis[0].models[0]]),
      }),
    ).rejects.toThrow("Troque primeiro o modelo dos agentes que usam este modelo.");
    expect((await reload({ action: "remove", id: edited.apis[0].id })).apis).toHaveLength(1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
it("loads persisted 0.1.24 custom connections without changing their model IDs", async () => {
  const root = await mkdtemp(join(tmpdir(), "zoya-legacy-provider-"));
  const id = "00000000-0000-4000-8000-000000000001";
  try {
    await writeFile(
      join(root, "settings.json"),
      JSON.stringify({
        tools: {},
        retired: [],
        changed: [],
        apis: [
          {
            id,
            name: "Local endpoint",
            url: "http://localhost:1234/v1",
            model: "chat",
            key: Buffer.from("yek").toString("base64"),
          },
        ],
      }),
    );
    const manage = await providerManager(root, storage, async () => undefined);
    const result = await manage({ action: "list" });
    expect(result.apis[0]).toMatchObject({
      providerId: "local-endpoint",
      models: [{ id, model: "chat", name: "chat" }],
      hasKey: true,
    });
    expect(connections[0]).toMatchObject({ id, model: "chat", key: "key" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
it.each([
  {
    provider: "codex" as const,
    statusArgs: ["login", "status"],
    statusOutput: "Logged in using ChatGPT for account@example.com",
  },
  {
    provider: "claude" as const,
    statusArgs: ["auth", "status", "--json"],
    statusOutput: JSON.stringify({ loggedIn: true, email: "account@example.com" }),
  },
])(
  "runs $provider browser sign-in in its managed profile and hides account output",
  async ({ provider, statusArgs, statusOutput }) => {
    const root = await mkdtemp(join(tmpdir(), "zoya-auth-"));
    const home = join(root, "profiles", provider);
    await mkdir(home, { recursive: true });
    await writeFile(
      join(root, "settings.json"),
      JSON.stringify({
        tools: { [provider]: { executable: join(root, `${provider}-cli`), home, version: "1.0.0" } },
        retired: [],
        changed: [],
        apis: [],
      }),
    );
    const execute = vi.fn(async (_file: string, args: string[], _options: ProviderCommandOptions) => ({
      stdout: args.join(" ") === statusArgs.join(" ") ? statusOutput : "",
      stderr: "",
    }));
    const runCommand: ProviderCommandRunner = execute;
    const launchLogin = vi.fn(async () => ({ stop: async () => undefined }));
    try {
      vi.stubEnv("CODEX_HOME", "personal-codex");
      vi.stubEnv("ANTHROPIC_API_KEY", "personal-claude-key");
      const manage = await providerManager(root, storage, async () => undefined, undefined, runCommand, launchLogin);
      const result = await manage({ action: "login", provider });
      expect(result.connected).toBe(true);
      expect(launchLogin).toHaveBeenCalledWith(
        join(root, `${provider}-cli`),
        providerLoginArgs(provider, "win32"),
        expect.objectContaining({ cwd: home }),
      );
      expect(execute.mock.calls.map(([, args]) => args)).toEqual([statusArgs]);
      const options = execute.mock.calls[0]?.[2];
      expect(options?.cwd).toBe(home);
      expect(options?.env?.CODEX_HOME).toBe(join(home, ".codex"));
      expect(options?.env?.CLAUDE_CONFIG_DIR).toBe(join(home, ".claude"));
      expect(options?.env?.ANTHROPIC_API_KEY).toBeUndefined();
      expect(JSON.stringify(result)).not.toContain("account@example.com");
    } finally {
      delete profiles[provider];
      await rm(root, { recursive: true, force: true });
    }
  },
);
it("reports Claude as disconnected when its status JSON says loggedIn is false", async () => {
  const root = await mkdtemp(join(tmpdir(), "zoya-auth-status-"));
  const home = join(root, "profiles", "claude");
  await mkdir(home, { recursive: true });
  await writeFile(
    join(root, "settings.json"),
    JSON.stringify({
      tools: { claude: { executable: join(root, "claude-cli"), home, version: "1.0.0" } },
      retired: [],
      changed: [],
      apis: [],
    }),
  );
  const execute = vi.fn(async (_file: string, _args: string[], _options: ProviderCommandOptions) => ({
    stdout: JSON.stringify({ loggedIn: false, email: "account@example.com" }),
    stderr: "",
  }));
  const runCommand: ProviderCommandRunner = execute;
  try {
    const manage = await providerManager(root, storage, async () => undefined, undefined, runCommand);
    const result = await manage({ action: "status", provider: "claude" });
    expect(result.connected).toBe(false);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).not.toContain("account@example.com");
  } finally {
    delete profiles.claude;
    await rm(root, { recursive: true, force: true });
  }
});
it.runIf(process.platform === "win32" && process.arch === "x64")(
  "opens a separate interactive Windows console for provider login",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "Zoya provider login "));
    const marker = join(root, "started.txt");
    const executable = join(root, "fake-login.cmd");
    await writeFile(executable, `@echo off\r\necho started>"${marker}"\r\nexit /b 0\r\n`);
    let session: Awaited<ReturnType<typeof launchWindowsLogin>> | undefined;
    try {
      session = await launchWindowsLogin(executable, ["login"], {
        cwd: root,
        env: process.env,
        windowsHide: true,
      });
      let started = false;
      for (let attempt = 0; attempt < 50; attempt += 1) {
        try {
          await access(marker);
          started = true;
          break;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      expect(started).toBe(true);
    } finally {
      await session?.stop();
      await rm(root, { recursive: true, force: true, maxRetries: 3 });
    }
  },
  30_000,
);
it.runIf(process.platform === "win32" && process.arch === "x64" && process.env.ZOYA_WINDOWS_PROVIDER_SMOKE === "1")(
  "downloads, validates and retires Windows binaries in a disposable root",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "Zoya Windows "));
    try {
      const manage = await providerManager(root, storage, async () => undefined);
      for (const provider of ["codex", "claude", "opencode"] as const) {
        const result = await manage({ action: "install", provider });
        const installed = result.tools[provider];
        expect(installed?.home).toBe(join(root, "profiles", provider));
        expect(installed?.version).toBeTruthy();
        expect(installed?.executable.startsWith(root)).toBe(true);
        await manage({ action: "uninstall", provider });
        const reload = await providerManager(root, storage, async () => undefined);
        expect((await reload({ action: "list" })).tools[provider]).toBeUndefined();
        if (installed) await expect(readFile(installed.executable)).rejects.toMatchObject({ code: "ENOENT" });
      }
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 3 });
    }
  },
  1200000,
);
