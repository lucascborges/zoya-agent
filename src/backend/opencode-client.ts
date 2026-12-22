import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { type DynamicRecord, isNumber, isString } from "@zoya/contracts/runtime-values";
import {
  getArray,
  getRecord,
  getString,
  isRecord,
  type RequestId,
  type ResponseDecoder,
  type RpcError,
} from "./protocol";
import { connections, profileEnv, profiles } from "./provider-profiles";

function required(data: unknown, key: string) {
  const value = getString(data, key);
  if (!value) throw Error(`OpenCode: ${key} ausente.`);
  return value;
}
export function openCodeSessionConfig(model: string, baseURL: string) {
  return {
    enabled_providers: ["zoya"],
    model: `zoya/${model}`,
    provider: {
      zoya: {
        npm: "@ai-sdk/openai-compatible",
        name: "Zoya",
        options: { baseURL, apiKey: "local" },
        models: { [model]: { name: model } },
      },
    },
    permission: { "*": "deny", "zoya_*": "allow" },
  };
}
interface Session {
  close: () => void;
  call: (method: string, params: unknown) => Promise<unknown>;
  cancel: () => void;
  instructions: string;
  turn?: { id: string; text: string };
  model: string;
}
export class OpenCodeClient extends EventEmitter {
  readonly provider = "opencode" as const;
  running = false;
  sessions = new Map<string, Session>();
  pending = new Map<RequestId, (result: unknown) => void>();
  constructor(private executable: string) {
    super();
  }
  start() {
    this.running = true;
  }
  async stop() {
    this.running = false;
    for (const session of this.sessions.values()) session.close();
    this.sessions.clear();
  }
  notify() {}
  respond(id: RequestId, result: unknown) {
    this.pending.get(id)?.(result);
    this.pending.delete(id);
  }
  respondError(id: RequestId, _error: RpcError) {
    this.respond(id, { success: false });
  }
  async request<T>(method: string, params: unknown, decode: ResponseDecoder<T>): Promise<T> {
    switch (method) {
      case "initialize":
        return decode({});
      case "account/read":
        return decode({ account: connections.length ? { type: "opencode" } : null });
      case "model/list":
        return decode({
          data: connections.map((x) => ({
            model: `api:${x.id}`,
            displayName: `${x.name} · ${x.modelName}`,
          })),
        });
      case "thread/start":
      case "thread/resume":
        return decode({ thread: { id: await this.open(params) } });
      case "thread/read":
        return decode({ thread: { id: required(params, "threadId"), turns: [] } });
      case "turn/interrupt":
        this.sessions.get(required(params, "threadId"))?.cancel();
        return decode({});
      case "turn/start": {
        const threadId = required(params, "threadId"),
          session = this.sessions.get(threadId);
        if (!session || session.turn || session.model !== required(params, "model"))
          throw Error("Sessão OpenCode indisponível.");
        const id = getString(params, "clientUserMessageId") || randomUUID();
        const text = getArray(params, "input")
          .map((x) => getString(x, "text"))
          .filter(Boolean)
          .join("\n");
        const turn = { id, text: "" };
        session.turn = turn;
        this.emit("notification", { method: "turn/started", params: { threadId, turn: { id, status: "inProgress" } } });
        const finish = (status: string) => {
          session.turn = undefined;
          this.emit("notification", {
            method: "item/completed",
            params: { threadId, turnId: id, item: { type: "agentMessage", id: `${id}:assistant`, text: turn.text } },
          });
          if (status === "failed")
            this.emit("notification", {
              method: "error",
              params: { threadId, turnId: id, message: "Falha na resposta do OpenCode. Confira a conexão e o modelo." },
            });
          this.emit("notification", { method: "turn/completed", params: { threadId, turn: { id, status } } });
        };
        void session
          .call("session/prompt", {
            sessionId: threadId,
            prompt: [{ type: "text", text: `${session.instructions}\n\n${text}` }],
          })
          .then(
            (result) =>
              finish(
                getString(result, "stopReason") === "cancelled" ? "interrupted" : turn.text ? "completed" : "failed",
              ),
            () => finish("failed"),
          );
        return decode({ turn: { id, status: "inProgress" } });
      }
      default:
        throw Error(`OpenCode não suporta ${method}`);
    }
  }
  private async open(params: unknown) {
    const model = required(params, "model"),
      cwd = required(params, "cwd"),
      resume = getString(params, "threadId");
    const api = connections.find((x) => `api:${x.id}` === model);
    if (!api || !profiles.opencode?.home) throw Error("Conexão OpenCode ausente.");
    if (resume) this.sessions.get(resume)?.close();
    const home = join(profiles.opencode.home, api.id);
    await mkdir(home, { recursive: true });
    const token = randomUUID();
    let threadId = "";
    const tools = getArray(params, "dynamicTools").flatMap((group) =>
      getArray(group, "tools").map((t) => ({
        namespace: getString(group, "name"),
        tool: getString(t, "name"),
        name: `${getString(group, "name")}_${getString(t, "name")}`,
        description: getString(t, "description"),
        inputSchema: getRecord(t, "inputSchema"),
      })),
    );
    // Keep the API key outside the CLI, project files and tool environment.
    const bridge = createServer(async (req, res) => {
      try {
        if (req.method !== "POST" || !req.url?.startsWith(`/${token}/`)) {
          res.writeHead(403).end();
          return;
        }
        const chunks: Buffer[] = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          if (length > 16 * 1024 * 1024) throw Error();
          chunks.push(chunk);
        }
        const body = Buffer.concat(chunks);
        if (req.url === `/${token}/mcp`) {
          const msg = JSON.parse(body.toString());
          const method = getString(msg, "method");
          if (!isRecord(msg) || msg.id === undefined) {
            res.writeHead(202).end();
            return;
          }
          let result: unknown;
          if (method === "initialize")
            result = {
              protocolVersion: getString(msg.params, "protocolVersion"),
              capabilities: { tools: {} },
              serverInfo: { name: "zoya", version: "1" },
            };
          else if (method === "tools/list")
            result = { tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) };
          else if (method === "tools/call") {
            const tool = tools.find((t) => t.name === getString(msg.params, "name"));
            const turnId = this.sessions.get(threadId)?.turn?.id;
            if (!tool || !turnId) throw Error();
            const id = randomUUID();
            const response = await new Promise<unknown>((resolve) => {
              const timer = setTimeout(() => this.respond(id, { success: false }), 300000);
              this.pending.set(id, (r) => {
                clearTimeout(timer);
                resolve(r);
              });
              this.emit("request", {
                id,
                method: "item/tool/call",
                params: {
                  threadId,
                  turnId,
                  callId: id,
                  namespace: tool.namespace,
                  tool: tool.tool,
                  arguments: getRecord(msg.params, "arguments") ?? {},
                },
              });
            });
            result = {
              content: getArray(response, "contentItems").map((x) => ({
                type: "text",
                text: getString(x, "text") ?? "",
              })),
              isError: getRecord({ response }, "response")?.success === false,
            };
          } else {
            res
              .writeHead(200, { "content-type": "application/json" })
              .end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "Unsupported" } }));
            return;
          }
          res
            .writeHead(200, { "content-type": "application/json" })
            .end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
          return;
        }
        if (req.url !== `/${token}/chat/completions` || getString(JSON.parse(body.toString()), "model") !== api.model)
          throw Error();
        const abort = new AbortController();
        res.on("close", () => abort.abort());
        const response = await fetch(`${api.url}/chat/completions`, {
          method: "POST",
          body: new Uint8Array(body),
          headers: { "Content-Type": "application/json", ...(api.key ? { Authorization: `Bearer ${api.key}` } : {}) },
          redirect: "error",
          signal: abort.signal,
        });
        res.writeHead(response.status, { "Content-Type": response.headers.get("content-type") ?? "application/json" });
        if (response.body) {
          const reader = response.body.getReader();
          while (!res.destroyed) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(value);
          }
        }
        res.end();
      } catch {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      }
    });
    bridge.listen(0, "127.0.0.1");
    await once(bridge, "listening");
    const addr = bridge.address();
    if (!addr || isString(addr)) throw Error("OpenCode bridge");
    const baseURL = `http://127.0.0.1:${addr.port}/${token}`;
    const config = openCodeSessionConfig(api.model, baseURL);
    const child = spawn(this.executable, ["acp"], {
      cwd,
      windowsHide: true,
      env: { ...profileEnv(home), OPENCODE_CONFIG_CONTENT: JSON.stringify(config) },
    });
    child.stderr.resume();
    const waits = new Map<number, { done: (v: unknown) => void; fail: () => void }>();
    let seq = 0,
      closed = false;
    const send = (msg: DynamicRecord) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...msg })}\n`);
    const session: Session = {
      model,
      instructions: getString(params, "developerInstructions") ?? "",
      close: () => {
        if (closed) return;
        closed = true;
        bridge.close();
        bridge.closeAllConnections();
        child.kill();
        for (const waiter of waits.values()) waiter.fail();
        if (this.sessions.get(threadId) === session) this.sessions.delete(threadId);
      },
      cancel: () => {
        send({ method: "session/cancel", params: { sessionId: threadId } });
      },
      call: (method, params) =>
        new Promise((resolve, reject) => {
          if (closed) {
            reject(Error("OpenCode encerrado."));
            return;
          }
          const id = ++seq;
          const timeout = setTimeout(
            () => {
              session.close();
            },
            method === "session/prompt" ? 900000 : 60000,
          );
          waits.set(id, {
            done: (v) => {
              clearTimeout(timeout);
              waits.delete(id);
              resolve(v);
            },
            fail: () => {
              clearTimeout(timeout);
              waits.delete(id);
              reject(Error(`Falha no OpenCode: ${method}`));
            },
          });
          send({ id, method, params });
        }),
    };
    child.on("error", session.close).on("exit", session.close);
    child.stdin.on("error", session.close);
    createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        const msg = JSON.parse(line);
        if (!isRecord(msg)) return;
        if (msg.method && msg.id !== undefined) {
          send(
            msg.method === "session/request_permission"
              ? { id: msg.id, result: { outcome: { outcome: "cancelled" } } }
              : { id: msg.id, error: { code: -32601, message: "Unsupported" } },
          );
          return;
        }
        if (isNumber(msg.id)) {
          const waiter = waits.get(msg.id);
          if (msg.error) waiter?.fail();
          else waiter?.done(msg.result);
          return;
        }
        const update = getRecord(msg.params, "update"),
          turn = session.turn;
        if (
          turn &&
          getString(msg.params, "sessionId") === threadId &&
          update?.sessionUpdate === "agent_message_chunk"
        ) {
          const delta = getString(update.content, "text");
          if (!delta) return;
          turn.text += delta;
          this.emit("notification", {
            method: "item/agentMessage/delta",
            params: { threadId, turnId: turn.id, itemId: `${turn.id}:assistant`, delta },
          });
        }
      } catch {
        session.close();
      }
    });
    try {
      await session.call("initialize", { protocolVersion: 1, clientCapabilities: { mcp: { http: true } } });
      const result = await session.call(resume ? "session/load" : "session/new", {
        cwd,
        ...(resume ? { sessionId: resume } : {}),
        mcpServers: tools.length ? [{ type: "http", name: "zoya", url: `${baseURL}/mcp`, headers: [] }] : [],
      });
      threadId = resume ?? required(result, "sessionId");
      await session.call("session/set_model", { sessionId: threadId, modelId: `zoya/${api.model}` });
      this.sessions.set(threadId, session);
      return threadId;
    } catch (e) {
      session.close();
      throw e;
    }
  }
}
