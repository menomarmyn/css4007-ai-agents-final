/**
 * Tool-execution log: one JSON object per line. Arguments and errors are passed through redact()
 * so tokens or keys that end up in a message are never written in plain text.
 */
import fs from "node:fs";
import path from "node:path";
import { redact } from "@/lib/crypto";

export type ToolLogEntry = {
  round: number;
  event: "tool_call" | "llm_error" | "max_rounds";
  tool?: string;
  args?: unknown;
  ok?: boolean;
  error?: string;
  ms?: number;
};

export type ToolLogger = (e: ToolLogEntry) => void;

/** Appends entries to AGENT_LOG_PATH (default logs/agent-tool-calls.jsonl), tagged with a request id. */
export function fileToolLogger(requestId: string, file = process.env.AGENT_LOG_PATH || "logs/agent-tool-calls.jsonl"): ToolLogger {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return (e) => {
    const line = JSON.stringify({ ts: new Date().toISOString(), request: requestId, ...e });
    fs.appendFileSync(file, redact(line) + "\n");
  };
}

/** Collects entries in memory (tests, or to show them in the UI). */
export function memoryToolLogger(): ToolLogger & { entries: ToolLogEntry[] } {
  const entries: ToolLogEntry[] = [];
  const fn = ((e: ToolLogEntry) => { entries.push(e); }) as ToolLogger & { entries: ToolLogEntry[] };
  fn.entries = entries;
  return fn;
}

/** One JSON line per entry on stdout — used by the web chat, where the file system is read-only (Vercel logs keep it). */
export function consoleToolLogger(requestId: string): ToolLogger {
  return (e) => console.log(redact(JSON.stringify({ ts: new Date().toISOString(), source: "agent-chat", request: requestId, ...e })));
}
