// @vitest-environment node

import { describe, expect, it } from "vitest";
import { JsonLineDecoder } from "./jsonl";

describe("JsonLineDecoder", () => {
  it("decodes fragmented and coalesced JSONL messages", () => {
    const decoder = new JsonLineDecoder();

    expect(decoder.push('{"id":1,"res')).toEqual([]);
    expect(decoder.push('ult":{"ok":true}}\n{"method":"turn/started","params":{"id":"t1"}}\n')).toEqual([
      { id: 1, result: { ok: true } },
      { method: "turn/started", params: { id: "t1" } },
    ]);
  });

  it("preserves a split multibyte character", () => {
    const decoder = new JsonLineDecoder();
    const payload = Buffer.from('{"method":"message","params":{"text":"cześć"}}\n');
    const splitAt = payload.indexOf(Buffer.from("ś")) + 1;

    expect(decoder.push(payload.subarray(0, splitAt))).toEqual([]);
    expect(decoder.push(payload.subarray(splitAt))).toEqual([{ method: "message", params: { text: "cześć" } }]);
  });

  it("assembles a large fragmented reply and flushes a trailing reply at EOF", () => {
    const decoder = new JsonLineDecoder();
    const result = "x".repeat(4 * 1024 * 1024);
    const payload = Buffer.from(`${JSON.stringify({ id: 1, result })}\r\n\n{"id":2,"result":"done"}`);
    const chunkSize = 4096;
    for (let offset = 0; offset + chunkSize < payload.length; offset += chunkSize) {
      expect(decoder.push(payload.subarray(offset, offset + chunkSize))).toEqual([]);
    }
    const lastOffset = Math.floor((payload.length - 1) / chunkSize) * chunkSize;
    expect(decoder.end(payload.subarray(lastOffset))).toEqual([
      { id: 1, result },
      { id: 2, result: "done" },
    ]);
  });

  it("rejects malformed lines", () => {
    const decoder = new JsonLineDecoder();
    expect(() => decoder.push("not-json\n")).toThrow("Invalid JSONL");
  });
});
