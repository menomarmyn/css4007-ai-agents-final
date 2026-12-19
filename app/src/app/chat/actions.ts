"use server";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { chatTurn, type ChatTurnResult } from "@/agent/chat";
import { dbChatStore, dbAiBlocked } from "@/agent/chat-db";
import { dbAgentData } from "@/agent/data";
import { openAiLlm } from "@/agent/llm";
import { consoleToolLogger } from "@/agent/log";

async function guard() {
  const jar = await cookies();
  if (!(await verifySessionToken(jar.get(SESSION_COOKIE)?.value))) throw new Error("unauthorized");
}

export async function sendChatMessage(text: string): Promise<ChatTurnResult> {
  await guard();
  const res = await chatTurn(String(text ?? ""), { llm: openAiLlm(), data: dbAgentData, store: dbChatStore, aiBlocked: dbAiBlocked, log: consoleToolLogger(randomUUID().slice(0, 8)) });
  revalidatePath("/chat");
  return res;
}

export async function clearChat() {
  await guard();
  await db.delete(schema.chatMessages);
  revalidatePath("/chat");
}
