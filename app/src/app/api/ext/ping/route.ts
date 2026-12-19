import { NextResponse } from "next/server";
import { extAuth } from "@/core/ext";

export const dynamic = "force-dynamic";

/** The extension checks its key here. */
export async function GET(req: Request) {
  if (!(await extAuth(req))) return NextResponse.json({ error: "Неверный ключ расширения" }, { status: 401 });
  return NextResponse.json({ ok: true, app: "Hiredly" });
}
