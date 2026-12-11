import { NextResponse } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { notify } from "@/core/notify";

const Sub = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) });

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (body?.test) { await notify("integration", "Тестовое уведомление", "Push-уведомления работают", "/settings"); return NextResponse.json({ ok: true }); }
  const p = Sub.safeParse(body);
  if (!p.success) return NextResponse.json({ error: "invalid subscription" }, { status: 400 });
  await db.insert(schema.pushSubscriptions).values({ endpoint: p.data.endpoint, p256dh: p.data.keys.p256dh, auth: p.data.keys.auth }).onConflictDoNothing();
  return NextResponse.json({ ok: true });
}
