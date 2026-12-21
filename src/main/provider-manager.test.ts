import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isAgentModel } from "@zoya/contracts/ipc";
import { afterEach, expect, it, vi } from "vitest";
import { connections, profileEnv, profiles } from "../backend/provider-profiles";
import { endpoint, providerManager } from "./provider-manager";

const storage = {
  isEncryptionAvailable: () => true,
  encryptString: (value: string) => Buffer.from(value.split("").reverse().join("")),
  decryptString: (value: Buffer) => value.toString().split("").reverse().join(""),
};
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
it("stores distinct encrypted connections and reloads them without exposing keys", async () => {
  const root = await mkdtemp(join(tmpdir(), "zoya-manager-"));
  try {
    const manage = await providerManager(root, storage, async () => undefined);
    const args = { name: "test", url: "http://127.0.0.1:1234/v1/", model: "demo", key: "test-key" };
    const mock = vi.fn(async () => Response.json({ data: [{ id: "demo" }] }));
    vi.stubGlobal("fetch", mock);
    await manage({ ...args, action: "test" });
    expect(mock).toHaveBeenCalledWith(
      "http://127.0.0.1:1234/v1/models",
      expect.objectContaining({ redirect: "error" }),
    );
    expect((await manage({ action: "list" })).apis).toHaveLength(0);
    await manage({ ...args, action: "add" });
    const result = await manage({ ...args, name: "other", action: "add" });
    expect(result.apis[0].id).not.toBe(result.apis[1].id);
    expect(isAgentModel(`api:${result.apis[0].id}`)).toBe(true);
    expect(isAgentModel("api:bad")).toBe(false);
    expect(JSON.stringify(result)).not.toContain("test-key");
    expect(await readFile(join(root, "settings.json"), "utf8")).not.toContain("test-key");
    const reload = await providerManager(root, storage, async () => undefined);
    expect(connections[1].key).toBe("test-key");
    expect((await reload({ action: "remove", id: result.apis[0].id })).apis).toHaveLength(1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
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
