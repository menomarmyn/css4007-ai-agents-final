import { db, schema } from "@/db";
import { redact } from "./crypto";

export async function logActivity(kind: string, message: string, level: "info" | "warn" | "error" = "info", meta?: Record<string, unknown>) {
  const safe = redact(message);
  const safeMeta = meta ? JSON.parse(redact(JSON.stringify(meta))) : undefined;
  if (level === "error") console.error(`[${kind}] ${safe}`); else console.log(`[${kind}] ${safe}`);
  try {
    await db.insert(schema.activityLog).values({ kind, message: safe, level, meta: safeMeta });
  } catch (e) {
    console.error("failed to write activity log", redact(String(e)));
  }
}
