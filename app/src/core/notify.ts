import webpush from "web-push";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { redact } from "@/lib/crypto";
import { getSettings } from "./state";

export type Category = "match" | "approval" | "submitted" | "reply" | "interview" | "manual" | "integration" | "error" | "reminder";

export function pushConfigured() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

function inQuietHours(s: { quietHoursStart: number | null; quietHoursEnd: number | null; timezone: string }, now = new Date()) {
  if (s.quietHoursStart == null || s.quietHoursEnd == null) return false;
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: s.timezone }).format(now)) % 24;
  return s.quietHoursStart <= s.quietHoursEnd ? h >= s.quietHoursStart && h < s.quietHoursEnd : h >= s.quietHoursStart || h < s.quietHoursEnd;
}

export async function notify(category: Category, title: string, body = "", url?: string) {
  const safeTitle = redact(title).slice(0, 140), safeBody = redact(body).slice(0, 400);
  const [n] = await db.insert(schema.notifications).values({ category, title: safeTitle, body: safeBody, url }).returning();
  const s = await getSettings();
  if (!pushConfigured() || !s.notifyCategories.includes(category) || (inQuietHours(s) && category !== "error")) return n;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const subs = await db.select().from(schema.pushSubscriptions);
  let sent = false;
  for (const sub of subs) {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify({ title: safeTitle, body: safeBody, url: url ?? "/" }), { TTL: 3600 });
      sent = true;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, sub.id));
      else console.error("push failed", code);
    }
  }
  if (sent) await db.update(schema.notifications).set({ pushedAt: new Date() }).where(eq(schema.notifications.id, n.id));
  return n;
}
