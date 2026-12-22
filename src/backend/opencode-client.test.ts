import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isString } from "@zoya/contracts/runtime-values";
import { expect, it } from "vitest";
import { OpenCodeClient, openCodeSessionConfig } from "./opencode-client";
import { decodeThreadResponse, decodeTurnResponse } from "./protocol";
import { connections, profiles } from "./provider-profiles";

it("configures OpenCode with the selected model and only the local bridge URL", () => {
  expect(openCodeSessionConfig("deepseek-v4", "http://127.0.0.1:4567/session-token")).toEqual({
    enabled_providers: ["zoya"],
    model: "zoya/deepseek-v4",
    provider: {
      zoya: {
        npm: "@ai-sdk/openai-compatible",
        name: "Zoya",
        options: { baseURL: "http://127.0.0.1:4567/session-token", apiKey: "local" },
        models: { "deepseek-v4": { name: "deepseek-v4" } },
      },
    },
    permission: { "*": "deny", "zoya_*": "allow" },
  });
});

it("lists each custom model under its provider display name", async () => {
  const id = randomUUID();
  connections.push({
    endpointId: randomUUID(),
    providerId: "local-llm",
    id,
    name: "Local Server",
    modelName: "Chat",
    model: "chat-v1",
    url: "http://localhost:1234/v1",
    key: "",
  });
  try {
    const client = new OpenCodeClient("");
    expect(await client.request("model/list", {}, (value) => value)).toEqual({
      data: [{ model: `api:${id}`, displayName: "Local Server · Chat" }],
    });
  } finally {
    connections.pop();
  }
});

it.runIf(process.env.ZOYA_TEST_OPENCODE)(
  "streams through ACP to a local fixture and resumes",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "zoya-test-"));
    const client = new OpenCodeClient(process.env.ZOYA_TEST_OPENCODE ?? "");
    let seen = false;
    let called = false;
    client.on("request", (request) => {
      called = request.params.namespace === "zoya" && request.params.tool === "list_agents";
      client.respond(request.id, { success: true, contentItems: [{ type: "inputText", text: "fixture-result" }] });
    });
    const server = createServer(async (req, res) => {
      let body = "";
      for await (const part of req) body += part;
      const fn = body.match(/"name":"(\w*list_agents)"/)?.[1];
      seen =
        req.headers.authorization === "Bearer test-only" &&
        req.url === "/v1/chat/completions" &&
        body.includes('"model":"demo"');
      res.writeHead(200, { "content-type": "text/event-stream" });
      if (fn && !called) {
        const delta = {
          role: "assistant",
          tool_calls: [{ index: 0, id: "call_demo", type: "function", function: { name: fn, arguments: "{}" } }],
        };
        res.write(
          `data: ${JSON.stringify({ id: "demo", object: "chat.completion.chunk", created: 1, model: "demo", choices: [{ index: 0, delta, finish_reason: "tool_calls" }] })}\n\n`,
        );
        res.end("data: [DONE]\n\n");
        return;
      }
      for (const [content, finish_reason] of [
        ["hello", null],
        ["", "stop"],
      ])
        res.write(
          "data: " +
            JSON.stringify({
              id: "test",
              object: "chat.completion.chunk",
              created: 1,
              model: "demo",
              choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason }],
            }) +
            "\n\n",
        );
      res.end("data: [DONE]\n\n");
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    if (!addr || isString(addr)) throw Error();
    const id = randomUUID();
    profiles.opencode = { home: root, executable: "" };
    connections.push({
      endpointId: id,
      providerId: "fixture",
      id,
      name: "Fixture",
      modelName: "Demo",
      model: "demo",
      url: `http://127.0.0.1:${addr.port}/v1`,
      key: "test-only",
    });
    try {
      expect(await client.request("model/list", {}, (value) => value)).toEqual({
        data: [{ model: `api:${id}`, displayName: "Fixture · Demo" }],
      });
      client.start();
      const args = {
        model: `api:${id}`,
        cwd: root,
        dynamicTools: [
          {
            name: "zoya",
            tools: [
              { name: "list_agents", description: "List agents", inputSchema: { type: "object", properties: {} } },
            ],
          },
        ],
      };
      const threadId = (await client.request("thread/start", args, decodeThreadResponse)).thread.id;
      let text = "";
      const complete = new Promise<void>((resolve) =>
        client.on("notification", (event) => {
          if (event.method === "item/agentMessage/delta") text += event.params.delta;
          if (event.method === "turn/completed") resolve();
        }),
      );
      await client.request(
        "turn/start",
        { ...args, threadId, input: [{ type: "text", text: "Hi" }] },
        decodeTurnResponse,
      );
      await complete;
      expect(seen).toBe(true);
      expect(text).toBe("hello");
      expect(called).toBe(true);
      await client.request("thread/resume", { ...args, threadId }, decodeThreadResponse);
    } finally {
      await client.stop();
      server.close();
      delete profiles.opencode;
      connections.pop();
      await rm(root, { recursive: true, force: true, maxRetries: 3 });
    }
  },
  120000,
);
