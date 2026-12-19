import { NextResponse } from "next/server";
import { extAuth, extQueue } from "@/core/ext";

export const dynamic = "force-dynamic";

/** Approved applications the extension may submit now (respects pause and the daily limit). */
export async function GET(req: Request) {
  if (!(await extAuth(req))) return NextResponse.json({ error: "Неверный ключ расширения" }, { status: 401 });
  return NextResponse.json(await extQueue(5));
}
