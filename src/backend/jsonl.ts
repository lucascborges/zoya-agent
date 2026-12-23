import { StringDecoder } from "node:string_decoder";
import { isString } from "@zoya/contracts/runtime-values";
import { isRpcMessage, type RpcMessage } from "./protocol";

export class JsonLineDecoder {
  readonly #decoder = new StringDecoder("utf8");
  #fragments: string[] = [];

  push(chunk: Uint8Array | string): RpcMessage[] {
    return this.#drainCompleteLines(isString(chunk) ? chunk : this.#decoder.write(chunk));
  }

  end(chunk?: Uint8Array | string): RpcMessage[] {
    const messages = chunk ? this.push(chunk) : [];
    messages.push(...this.#drainCompleteLines(this.#decoder.end()));
    const trailing = this.#takeLine();

    if (trailing) {
      messages.push(this.#parseLine(trailing));
    }

    return messages;
  }

  #drainCompleteLines(chunk: string): RpcMessage[] {
    const messages: RpcMessage[] = [];
    let start = 0;
    let newlineIndex = chunk.indexOf("\n");
    while (newlineIndex >= 0) {
      this.#fragments.push(chunk.slice(start, newlineIndex));
      const line = this.#takeLine();
      if (line) messages.push(this.#parseLine(line));
      start = newlineIndex + 1;
      newlineIndex = chunk.indexOf("\n", start);
    }
    if (start < chunk.length) this.#fragments.push(chunk.slice(start));
    return messages;
  }

  #takeLine(): string {
    const line = this.#fragments.join("").trim();
    this.#fragments = [];
    return line;
  }

  #parseLine(line: string): RpcMessage {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch (error) {
      throw new Error(`Invalid JSONL from Codex App Server: ${String(error)}`);
    }

    if (!isRpcMessage(parsed)) {
      throw new Error("Invalid JSON-RPC message from Codex App Server.");
    }

    return parsed;
  }
}
