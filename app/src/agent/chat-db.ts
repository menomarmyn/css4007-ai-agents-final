/** Postgres implementation of the chat store and the AI-availability check used by the web chat. */
import { desc, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { estimateCost } from "@/core/ai";
import { agentModel } from "./llm";
import type { ChatStore } from "./chat";

export const dbChatStore: ChatStore = {
  async recent(limit) {
    const rows = await db.select({ role: schema.chatMessages.role, content: schema.chatMessages.content })
      .from(schema.chatMessages).orderBy(desc(schema.chatMessages.id)).limit(limit);
    return rows.reverse();
  },
  async append(messages) {
    await db.insert(schema.chatMessages).values(messages.map((m) => ({ role: m.role, content: m.content, trace: m.trace ?? null, stopReason: m.stopReason ?? null })));
  },
  async recordUsage(inTok, outTok) {
    const model = agentModel();
    await db.insert(schema.aiUsage).values({ model, purpose: "chat", inputTokens: inTok, outputTokens: outTok, costUsd: estimateCost(model, inTok, outTok).toFixed(6) });
  },
};

/** Same rules as the rest of the app's AI: a key must be set, AI enabled in settings, and the monthly budget not reached. */
export async function dbAiBlocked(): Promise<string | null> {
  if (!process.env.OPENAI_API_KEY) return "Чату нужен OPENAI_API_KEY — добавьте его в переменные окружения.";
  const [st] = await db.select().from(schema.settings).limit(1);
  if (st && !st.aiEnabled) return "AI отключён в настройках — включите его, чтобы пользоваться чатом.";
  const budget = Number(st?.aiMonthlyBudgetUsd ?? 3);
  const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
  const [r] = await db.select({ s: sql<string>`coalesce(sum(${schema.aiUsage.costUsd}),0)` }).from(schema.aiUsage).where(gte(schema.aiUsage.createdAt, start));
  if (Number(r?.s ?? 0) >= budget) return `Достигнут месячный бюджет AI ($${budget}). Его можно поднять в настройках.`;
  return null;
}
