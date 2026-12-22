import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { resolveClaudeCli, resolveCodexCli, resolveOpenCodeCli } from "../backend/cli";
import { connections, profileEnv, profiles } from "../backend/provider-profiles";

const run = promisify(execFile);
export type ProviderCommandOptions = {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
  timeout?: number;
  windowsHide?: boolean;
  maxBuffer?: number;
};
export type ProviderCommandRunner = (
  file: string,
  args: string[],
  options: ProviderCommandOptions,
) => Promise<{ stdout: string; stderr: string }>;
export interface ProviderLoginSession {
  stop: () => Promise<void>;
}
export type ProviderLoginLauncher = (
  file: string,
  args: string[],
  options: ProviderCommandOptions,
) => Promise<ProviderLoginSession>;
export function providerLoginArgs(provider: "codex" | "claude", platform = process.platform): string[] {
  if (provider === "codex") return ["login"];
  return platform === "win32" ? [] : ["auth", "login"];
}
const runCommand: ProviderCommandRunner = async (file, args, options) => {
  const result = await run(file, args, options);
  return { stdout: String(result.stdout), stderr: String(result.stderr) };
};
export const launchWindowsLogin: ProviderLoginLauncher = async (file, args, options) => {
  if (process.platform !== "win32") throw Error("Login em janela separada disponível no Windows.");
  if (options.signal?.aborted) throw Error("Login cancelado.");
  const command = /\.(cmd|bat)$/i.test(file)
    ? `if ($arguments.Count -gt 0) {
  $commandLine = ('"{0}" {1}' -f $executable, ($arguments -join ' '))
} else {
  $commandLine = ('"{0}"' -f $executable)
}
$process = Start-Process -FilePath $env:ComSpec -ArgumentList @('/d', '/k', $commandLine) -WorkingDirectory $workingDirectory -PassThru -WindowStyle Normal`
    : `if ($arguments.Count -gt 0) {
  $process = Start-Process -FilePath $executable -ArgumentList $arguments -WorkingDirectory $workingDirectory -PassThru -WindowStyle Normal
} else {
  $process = Start-Process -FilePath $executable -WorkingDirectory $workingDirectory -PassThru -WindowStyle Normal
}`;
  const script = [
    "$ErrorActionPreference = 'Stop'",
    `$executable = '${file.replaceAll("'", "''")}'`,
    `$workingDirectory = '${(options.cwd ?? process.cwd()).replaceAll("'", "''")}'`,
    `$arguments = @(${args.map((arg) => `'${arg.replaceAll("'", "''")}'`).join(", ")})`,
    command,
    "[Console]::Out.WriteLine($process.Id)",
  ].join("\n");
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  const child = spawn("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
    cwd: options.cwd,
    env: options.env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const started = await new Promise<number>((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    const abort = () => child.kill();
    options.signal?.addEventListener("abort", abort, { once: true });
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout = `${stdout}${chunk}`.slice(-4096);
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr = `${stderr}${chunk}`.slice(-4096);
    });
    child.once("error", (error) => reject(error));
    child.once("close", (code) => {
      options.signal?.removeEventListener("abort", abort);
      if (options.signal?.aborted) {
        reject(Error("Login cancelado."));
        return;
      }
      const pid = Number(stdout.trim());
      if (code !== 0 || !Number.isSafeInteger(pid) || pid <= 0) {
        reject(Error(stderr.trim() || "Não foi possível abrir a janela de autenticação."));
        return;
      }
      resolve(pid);
    });
  });
  return {
    stop: async () => {
      try {
        await run(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe"), [
          "/PID",
          String(started),
          "/T",
          "/F",
        ]);
      } catch (error) {
        if (
          error instanceof Error &&
          "code" in error &&
          error.code === 128 &&
          "stderr" in error &&
          /not found|no running instance/i.test(String(error.stderr))
        )
          return;
        throw error;
      }
    },
  };
};
function waitForLogin(signal: AbortSignal, milliseconds: number): Promise<void> {
  if (signal.aborted) return Promise.reject(Error("Login cancelado."));
  return new Promise((resolve, reject) => {
    const finish = () => {
      signal.removeEventListener("abort", cancel);
      resolve();
    };
    const timer = setTimeout(finish, milliseconds);
    const cancel = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      reject(Error("Login cancelado."));
    };
    signal.addEventListener("abort", cancel, { once: true });
  });
}
const pins = {
  opencode: {
    url: "https://registry.npmjs.org/opencode-windows-x64/-/opencode-windows-x64-1.19.6.tgz",
    version: "1.19.6",
    hash: "193569560a6e3fbb2977737ac3a7b7a05b7f262dec9bef29974967ffdacb1d7a",
    file: "package/bin/opencode.exe",
  },
  claude: {
    url: "https://registry.npmjs.org/@anthropic-ai/claude-code-win32-x64/-/claude-code-win32-x64-2.1.354.tgz",
    version: "2.1.354",
    hash: "14e4b5c80b3afd177e5a741261977dd310c4f63f3c007a2ed43674b99a2480c1",
    file: "package/claude.exe",
  },
  codex: {
    url: "https://registry.npmjs.org/@openai/codex/-/codex-0.179.0-win32-x64.tgz",
    version: "0.179.0",
    hash: "af7baa2ba1106e278cb26da29cb6e3f9b7fc8d358e6ed5363aa3a50313889799",
    file: "package/vendor/x86_64-pc-windows-msvc/bin/codex.exe",
  },
};
const tool = z.enum(["codex", "claude", "opencode"]);
const text = z.string().trim().min(1).max(128);
const custom = z.object({
  name: text,
  model: text.regex(/^[\w.:/-]+$/),
  url: z.string().max(2048).url(),
  key: z.string().max(8192),
});
const schema = z.object({
  tools: z.partialRecord(
    tool,
    z.object({ executable: z.string().min(1).max(2048), version: text.optional(), home: z.string().optional() }),
  ),
  retired: z.array(z.string()).default([]),
  changed: z.array(tool).default([]),
  apis: z.array(custom.extend({ id: z.string().uuid() })),
});
type ProviderManagerView = {
  tools: z.infer<typeof schema>["tools"];
  apis: Array<{ id: string; name: string; url: string; model: string }>;
  windows: boolean;
  connected?: boolean;
};
export function endpoint(raw: string) {
  const url = new URL(raw);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    )
  )
    throw Error("Use HTTPS ou um endereço local, sem credenciais ou parâmetros.");
  return url.href.replace(/\/+$/, "");
}
export async function providerManager(
  root: string,
  storage: {
    encryptString: (s: string) => Buffer;
    decryptString: (b: Buffer) => string;
    isEncryptionAvailable: () => boolean;
  },
  choose: () => Promise<string | undefined>,
  switched: (provider: z.infer<typeof tool>) => void = () => {},
  execute: ProviderCommandRunner = runCommand,
  launchLogin: ProviderLoginLauncher = launchWindowsLogin,
) {
  await mkdir(root, { recursive: true });
  const file = join(root, "settings.json");
  const data = schema.parse(
    JSON.parse(
      await readFile(file, "utf8").catch((e) => {
        if (e.code === "ENOENT") return '{"tools":{},"apis":[]}';
        throw e;
      }),
    ),
  );
  // A running CLI can hold its files open on Windows. Retire only managed binaries on the next startup.
  const retired = [];
  for (const folder of data.retired) {
    if (!/^(codex|claude|opencode)-[0-9]+\.[0-9]+\.[0-9]+-[a-f0-9-]{36}$/.test(folder)) continue;
    if (Object.values(data.tools).some((entry) => entry.executable.startsWith(join(root, folder)))) continue;
    try {
      await rm(join(root, folder), { recursive: true, force: true });
    } catch {
      retired.push(folder);
    }
  }
  if (data.changed.length || retired.length !== data.retired.length) {
    data.retired = retired;
    for (const provider of data.changed) switched(provider);
    data.changed = [];
    await writeFile(`${file}.tmp`, JSON.stringify(data), { mode: 0o600 });
    await rename(`${file}.tmp`, file);
  }
  Object.assign(profiles, structuredClone(data.tools));
  if (data.apis.length)
    profiles.opencode = { executable: data.tools.opencode?.executable ?? "", home: join(root, "connections") };
  for (const api of data.apis)
    try {
      connections.push({
        ...api,
        url: endpoint(api.url),
        key: api.key ? storage.decryptString(Buffer.from(api.key, "base64")) : "",
      });
    } catch {
      console.warn("Conexão de API indisponível. Confira o armazenamento seguro.");
    }
  let active: AbortController | undefined;
  const view = (): ProviderManagerView => ({
    tools: data.tools,
    apis: data.apis.map(({ id, name, model, url }) => ({ id, name, model, url })),
    windows: process.platform === "win32" && process.arch === "x64",
  });
  return async (input: unknown) => {
    const { action, provider } = z.object({ action: z.string(), provider: tool.default("codex") }).parse(input);
    if (action === "list") return view();
    if (action === "cancel") {
      active?.abort();
      return view();
    }
    if (active) throw Error("Aguarde a operação atual.");
    const controller = new AbortController();
    active = controller;
    const signal = controller.signal;
    const next = structuredClone(data);
    let stage: string | undefined;
    try {
      const pin = pins[provider];
      const current = data.tools[provider];
      if (action === "install") {
        if (!view().windows) throw Error("Instalação disponível para Windows x64.");
        stage = await mkdtemp(join(root, "stage-"));
        const response = await fetch(pin.url, {
          signal: AbortSignal.any([signal, AbortSignal.timeout(300000)]),
          redirect: "error",
        });
        if (!response.ok) throw Error("Falha no download.");
        const bytes = Buffer.from(await response.arrayBuffer());
        if (createHash("sha256").update(bytes).digest("hex") !== pin.hash) throw Error("Download inválido.");
        const archive = join(stage, "download.tgz");
        await writeFile(archive, bytes);
        await execute(
          join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"),
          ["-xf", archive, "-C", stage],
          { signal, timeout: 120000 },
        );
        await rm(archive);
        const home = join(root, "profiles", provider);
        await mkdir(home, { recursive: true });
        const result = await execute(join(stage, pin.file), ["--version"], {
          cwd: home,
          env: profileEnv(home),
          signal,
          timeout: 30000,
        });
        if (!result.stdout.includes(pin.version)) throw Error("Versão incompatível.");
        const dest = join(root, `${provider}-${pin.version}-${randomUUID()}`);
        await rename(stage, dest);
        stage = undefined;
        next.tools[provider] = { home, version: pin.version, executable: join(dest, pin.file) };
      } else if (action === "local" || action === "browse") {
        const path = action === "browse" ? await choose() : undefined;
        if (action === "browse" && !path) return view();
        const cli = await { codex: resolveCodexCli, claude: resolveClaudeCli, opencode: resolveOpenCodeCli }[provider](
          path ?? "",
        );
        next.tools[provider] = { executable: cli.executable, version: cli.version };
      } else if (action === "uninstall" && current?.home) {
        delete next.tools[provider];
      } else if ((action === "login" || action === "status") && current && provider !== "opencode") {
        const interactiveLogin = process.platform === "win32" || launchLogin !== launchWindowsLogin;
        const loginArgs = providerLoginArgs(provider, interactiveLogin ? "win32" : process.platform);
        const options = {
          env: profileEnv(current.home),
          cwd: current.home,
          signal,
          windowsHide: true,
          maxBuffer: 128 * 1024,
        };
        const checkStatus = async () => {
          try {
            const { stdout } = await execute(
              current.executable,
              provider === "codex" ? ["login", "status"] : ["auth", "status", "--json"],
              { ...options, timeout: 15000 },
            );
            return provider === "codex" || JSON.parse(stdout).loggedIn === true;
          } catch (error) {
            if (signal.aborted) throw Error("Verificação cancelada.");
            if (error instanceof Error && "code" in error && error.code === 1) return false;
            throw Error("Não foi possível verificar a conta. Confira a instalação.");
          }
        };
        if (action === "login") {
          let session: ProviderLoginSession | undefined;
          try {
            if (interactiveLogin) {
              session = await launchLogin(current.executable, loginArgs, options);
              const deadline = Date.now() + 300000;
              do {
                if (await checkStatus()) {
                  if (provider === "claude") {
                    await session.stop();
                    session = undefined;
                  }
                  return { ...view(), connected: true };
                }
                if (Date.now() >= deadline) {
                  await session.stop();
                  session = undefined;
                  return { ...view(), connected: false };
                }
                await waitForLogin(signal, 2000);
              } while (!signal.aborted);
            } else {
              await execute(current.executable, loginArgs, {
                ...options,
                timeout: 300000,
              });
            }
          } catch (error) {
            throw Error(
              signal.aborted
                ? "Login cancelado."
                : error instanceof Error && error.message
                  ? error.message
                  : "Não foi possível concluir o login. Verifique o navegador.",
            );
          } finally {
            if (signal.aborted && session) await session.stop();
          }
        }
        // Never return CLI output (which can include account details) over IPC.
        return { ...view(), connected: await checkStatus() };
      } else if (action === "add" || action === "test") {
        const api = custom.parse(input);
        api.url = endpoint(api.url);
        if (action === "test") {
          const result = await fetch(`${api.url}/models`, {
            headers: api.key ? { Authorization: `Bearer ${api.key}` } : {},
            redirect: "error",
            signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
          });
          if (!result.ok) throw Error(`Consulta de modelos falhou (HTTP ${result.status}).`);
          const models = z.object({ data: z.array(z.object({ id: z.string() })) }).parse(await result.json());
          if (!models.data.some((x) => x.id === api.model))
            throw Error("Modelo ausente na lista. Confira o nome ou salve manualmente.");
          return view();
        }
        if (api.key && !storage.isEncryptionAvailable()) throw Error("Armazenamento seguro indisponível.");
        next.apis.push({
          ...api,
          id: randomUUID(),
          key: api.key ? storage.encryptString(api.key).toString("base64") : "",
        });
      } else if (action === "default") {
        const { id } = z.object({ id: z.string().uuid() }).parse(input);
        const index = next.apis.findIndex((api) => api.id === id);
        if (index < 0) throw Error("Conexão desconhecida.");
        next.apis.unshift(...next.apis.splice(index, 1));
      } else if (action === "remove") {
        const { id } = z.object({ id: z.string().uuid() }).parse(input);
        next.apis = next.apis.filter((api) => api.id !== id);
      } else throw Error("Ação inválida.");
      if (current?.home && next.tools[provider]?.executable !== current.executable) {
        const folder = relative(root, current.executable).split(/[\\/]/)[0];
        if (current.executable === join(root, folder, pin.file)) next.retired.push(folder);
      }
      if (provider !== "opencode" && current?.home !== next.tools[provider]?.home && !next.changed.includes(provider))
        next.changed.push(provider);
      await writeFile(`${file}.tmp`, JSON.stringify(next), { mode: 0o600 });
      await rename(`${file}.tmp`, file);
      Object.assign(data, next);
      return view();
    } finally {
      active = undefined;
      if (stage) await rm(stage, { recursive: true, force: true });
    }
  };
}
