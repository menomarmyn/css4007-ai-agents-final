import { NextResponse } from "next/server";
import { safeEqual, verifyPassword } from "@/lib/crypto";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { clearHits, isLimited, recordHit } from "@/lib/ratelimit";

const WINDOW = 15 * 60_000;

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `login:${ip}`;
  if (isLimited(key, 5, WINDOW)) return NextResponse.json({ error: "Слишком много попыток. Подождите 15 минут." }, { status: 429 });
  const hash = process.env.ADMIN_PASSWORD_HASH;
  const plain = process.env.ADMIN_PASSWORD;
  if (!hash && !plain) return NextResponse.json({ error: "Пароль не настроен на сервере (ADMIN_PASSWORD)" }, { status: 500 });
  const form = await req.formData().catch(() => null);
  const pw = String(form?.get("password") ?? "");
  if (!pw || !(hash ? verifyPassword(pw, hash) : safeEqual(pw, plain!))) { recordHit(key, WINDOW); return NextResponse.json({ error: "Неверный пароль" }, { status: 401 }); }
  clearHits(key);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await createSessionToken(), sessionCookieOptions);
  return res;
}
