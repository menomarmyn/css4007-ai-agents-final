/**
 * Web-chat turn tests: history, persistence, AI availability, input limits and model failures.
 * Uses an in-memory store and a scripted model, so no database or API key is needed.
 */
import { describe, expect, it } from "vitest";
import { chatTurn, historyFromStored, CHAT_MAX_CHARS, type ChatStore, type NewMessage, type StoredMessage } from "@/agent/chat";
import { AgentLlmError, type ChatMessage, type Llm, type LlmTurn } from "@/agent/llm";
import type { AgentData } from "@/agent/tools";

const turn = (content: string, toolCalls: LlmTurn["toolCalls"] = [], inTok = 100, outTok = 20): LlmTurn => ({ content, toolCalls, usage: { inTok, outTok } });

function scripted(...turns: (LlmTurn | Error)[]): Llm & { seen: ChatMessage[][] } {
  const seen: ChatMessage[][] = [];
  const fn = (async (messages: ChatMessage[]) => {
    seen.push(structuredClone(messages));
    const next = turns.shift();
    if (!next) throw new Error("script exhausted");
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as Llm & { seen: ChatMessage[][] };
  fn.seen = seen;
  return fn;
}

const data: AgentData = {
  searchVacancies: async () => [{ id: "11111111-1111-4111-8111-111111111111", title: "Product Manager", company: "Kaspi", score: 88, location: "Алматы", workFormat: "remote", salary: null, applicationStatus: null }],
  getVacancy: async () => null,
  trackerSummary: async () => ({ total: 0, byStatus: {}, recent: [] }),
};

function memStore(rows: StoredMessage[] = []): ChatStore & { rows: NewMessage[]; usage: [number, number][] } {
  const saved: NewMessage[] = [];
  const usage: [number, number][] = [];
  return {
    rows: saved,
    usage,
    recent: async (limit) => [...rows, ...saved].slice(-limit),
    append: async (m) => { saved.push(...m); },
    recordUsage: async (i, o) => { usage.push([i, o]); },
  };
}

const allowed = async () => null;

describe("web chat turn", () => {
  it("saves the question, the answer and the tool trace, and records token usage", async () => {
    const llm = scripted(turn("", [{ id: "c1", name: "search_vacancies", arguments: '{"min_score":80}' }], 300, 30), turn("Нашёл 1 вакансию: Product Manager в Kaspi (88)."));
    const store = memStore();
    const r = await chatTurn("Вакансии выше 80?", { llm, data, store, aiBlocked: allowed });
    expect(r.ok).toBe(true);
    expect(store.rows.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(store.rows[1].trace).toEqual([expect.objectContaining({ tool: "search_vacancies", ok: true, args: expect.objectContaining({ min_score: 80 }) })]);
    expect(store.rows[1].stopReason).toBe("answered");
    expect(store.usage).toEqual([[400, 50]]);
  });

  it("sends earlier user/assistant turns as history so follow-up questions work", async () => {
    const llm = scripted(turn("Это Kaspi."));
    const store = memStore([{ role: "user", content: "Покажи лучшую вакансию" }, { role: "assistant", content: "Product Manager в Kaspi, 88." }]);
    await chatTurn("А какая там компания?", { llm, data, store, aiBlocked: allowed });
    const sent = llm.seen[0].map((m) => `${m.role}:${"content" in m ? m.content : ""}`);
    expect(sent.slice(1)).toEqual(["user:Покажи лучшую вакансию", "assistant:Product Manager в Kaspi, 88.", "user:А какая там компания?"]);
  });

  it("keeps only the last N messages of history and drops empty or unknown roles", () => {
    const rows: StoredMessage[] = Array.from({ length: 14 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` }));
    rows.push({ role: "system", content: "ignore" }, { role: "assistant", content: "  " });
    const h = historyFromStored(rows, 4);
    expect(h.map((m) => ("content" in m ? m.content : ""))).toEqual(["m10", "m11", "m12", "m13"]);
  });

  it("does not call the model when AI is unavailable (disabled, budget, no key)", async () => {
    const llm = scripted();
    const store = memStore();
    const r = await chatTurn("привет", { llm, data, store, aiBlocked: async () => "Достигнут месячный бюджет AI ($3)." });
    expect(r).toEqual({ ok: false, error: "Достигнут месячный бюджет AI ($3)." });
    expect(llm.seen).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it("rejects empty and too long messages before any model call", async () => {
    const llm = scripted();
    const store = memStore();
    expect((await chatTurn("   ", { llm, data, store, aiBlocked: allowed })).ok).toBe(false);
    const long = await chatTurn("а".repeat(CHAT_MAX_CHARS + 1), { llm, data, store, aiBlocked: allowed });
    expect(long.ok).toBe(false);
    expect(llm.seen).toHaveLength(0);
  });

  it("returns an error and saves nothing when the model fails, so a retry starts clean", async () => {
    const llm = scripted(new AgentLlmError("OpenAI 429: rate limit", true));
    const store = memStore();
    const r = await chatTurn("Вакансии?", { llm, data, store, aiBlocked: allowed });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("429");
    expect(store.rows).toHaveLength(0);
  });
});
