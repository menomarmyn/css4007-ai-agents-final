import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/ui";
import { ChatBox, ClearChatButton, type UiMessage } from "@/components/chat-box";
import { dbAiBlocked } from "@/agent/chat-db";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const rows = await db.select().from(schema.chatMessages).orderBy(asc(schema.chatMessages.id)).limit(200);
  const blocked = await dbAiBlocked();
  const initial: UiMessage[] = rows.map((r) => ({ id: String(r.id), role: r.role === "user" ? "user" : "assistant", content: r.content, trace: r.trace, stopReason: r.stopReason }));
  return (
    <div>
      <PageHeader title="Чат" note="спроси агента" subtitle="Ответы только по твоим данным: вакансии, оценки и трекер." actions={rows.length > 0 ? <ClearChatButton /> : undefined} />
      <ChatBox key={rows.length === 0 ? "empty" : "has"} initial={initial} blocked={blocked} />
    </div>
  );
}
