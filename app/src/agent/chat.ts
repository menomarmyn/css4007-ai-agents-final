/**
 * One chat turn in the web app:
 *   check input and AI availability → load recent history → runAgent → save both messages (+ tool trace) → record AI usage.
 * Storage and the budget check are injected, so the same code runs against Postgres in the app and in memory in tests.
 */
import type { ChatMessage, Llm } from "./llm";
import { runAgent, type StopReason, type TraceEntry } from "./agent";
import type { AgentData } from "./tools";
import type { ToolLogger } from "./log";
import type { ChatTraceItem } from "@/db/schema";

export const CHAT_MAX_CHARS = 2000;
/** How many earlier messages (user + assistant) go back to the model as context. */
export const CHAT_HISTORY_MESSAGES = 10;

export type StoredMessage = { role: string; content: string };
export type NewMessage = { role: "user" | "assistant"; content: string; trace?: ChatTraceItem[] | null; stopReason?: StopReason | null };

export interface ChatStore {
  /** most recent messages, oldest first */
  recent(limit: number): Promise<StoredMessage[]>;
  append(messages: NewMessage[]): Promise<void>;
  recordUsage(inTok: number, outTok: number): Promise<void>;
}

export type ChatDeps = {
  llm: Llm;
  data: AgentData;
  store: ChatStore;
  /** null when AI may be used, otherwise a human-readable reason (disabled, budget reached, no key) */
  aiBlocked: () => Promise<string | null>;
  log?: ToolLogger;
};

export type ChatTurnResult =
  | { ok: true; answer: string; stopReason: StopReason; trace: ChatTraceItem[] }
  | { ok: false; error: string };

/** Only user / final assistant turns are history; tool messages live in the trace and the log. */
export function historyFromStored(rows: StoredMessage[], limit = CHAT_HISTORY_MESSAGES): ChatMessage[] {
  const turns = rows.filter((r) => (r.role === "user" || r.role === "assistant") && r.content.trim());
  return turns.slice(-limit).map((r) => ({ role: r.role as "user" | "assistant", content: r.content }));
}

export function toolTrace(trace: TraceEntry[]): ChatTraceItem[] {
  return trace.flatMap((t) => (t.type === "tool" ? [{ tool: t.tool, args: t.args, ok: t.ok, ...(t.error ? { error: t.error } : {}), ms: t.ms }] : []));
}

export async function chatTurn(input: string, deps: ChatDeps): Promise<ChatTurnResult> {
  const text = (input ?? "").trim();
  if (!text) return { ok: false, error: "Напишите вопрос." };
  if (text.length > CHAT_MAX_CHARS) return { ok: false, error: `Слишком длинное сообщение: ${text.length} символов, максимум ${CHAT_MAX_CHARS}.` };

  const blocked = await deps.aiBlocked();
  if (blocked) return { ok: false, error: blocked };

  const history = historyFromStored(await deps.store.recent(CHAT_HISTORY_MESSAGES));
  const res = await runAgent(text, { llm: deps.llm, data: deps.data, log: deps.log }, { history });

  const inTok = res.trace.reduce((n, t) => n + (t.type === "llm" ? t.inTok : 0), 0);
  const outTok = res.trace.reduce((n, t) => n + (t.type === "llm" ? t.outTok : 0), 0);
  if (inTok || outTok) await deps.store.recordUsage(inTok, outTok);

  const trace = toolTrace(res.trace);
  // A failed model call is not saved as an assistant answer, so it does not pollute the next turn's history.
  if (res.stopReason === "llm_error") return { ok: false, error: res.answer };
  await deps.store.append([
    { role: "user", content: text },
    { role: "assistant", content: res.answer, trace, stopReason: res.stopReason },
  ]);
  return { ok: true, answer: res.answer, stopReason: res.stopReason, trace };
}
