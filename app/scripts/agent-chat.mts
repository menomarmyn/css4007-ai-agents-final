/**
 * Command-line chat with the Job Agent assistant.
 *   pnpm agent "Покажи удалённые вакансии с баллом выше 80"
 *   pnpm agent            (interactive; empty line or Ctrl+D to exit)
 * Needs DATABASE_URL and OPENAI_API_KEY in .env. Tool calls are logged to logs/agent-tool-calls.jsonl.
 */
import readline from "node:readline/promises";
import { randomUUID } from "node:crypto";
import { runAgent } from "@/agent/agent";
import { openAiLlm, type ChatMessage } from "@/agent/llm";
import { dbAgentData } from "@/agent/data";
import { fileToolLogger } from "@/agent/log";
import { getPool } from "@/db";

async function ask(question: string, history: ChatMessage[]) {
  const requestId = randomUUID().slice(0, 8);
  const res = await runAgent(question, { llm: openAiLlm(), data: dbAgentData, log: fileToolLogger(requestId) }, { history });
  for (const t of res.trace) {
    if (t.type === "tool") console.log(`  · ${t.tool}(${JSON.stringify(t.args)}) → ${t.ok ? "ok" : "ошибка: " + t.error} [${t.ms} мс]`);
  }
  console.log(`\n${res.answer}\n`);
  // keep only user / final-answer turns as history (tool messages stay in the log, not in memory)
  history.push({ role: "user", content: question }, { role: "assistant", content: res.answer });
  history.splice(0, Math.max(0, history.length - 10));
}

const history: ChatMessage[] = [];
const oneShot = process.argv.slice(2).join(" ").trim();
try {
  if (oneShot) {
    await ask(oneShot, history);
  } else {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    console.log("Job Agent — чат. Пустая строка — выход.\n");
    for (;;) {
      const q = (await rl.question("> ").catch(() => "")).trim();
      if (!q) break;
      await ask(q, history);
    }
    rl.close();
  }
} finally {
  if (process.env.DATABASE_URL) await getPool().end().catch(() => {});
}
