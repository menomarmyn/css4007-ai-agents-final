import { NextResponse } from "next/server";
import { z } from "zod";
import { extAuth, extReport, EXT_OUTCOMES, EXT_SOURCES } from "@/core/ext";

export const dynamic = "force-dynamic";

const body = z.object({
  applicationId: z.string().uuid(),
  outcome: z.enum(EXT_OUTCOMES),
  source: z.enum(EXT_SOURCES),
  detail: z.string().max(500).optional(),
});

/** The extension reports what happened on the job site. */
export async function POST(req: Request) {
  if (!(await extAuth(req))) return NextResponse.json({ error: "Неверный ключ расширения" }, { status: 401 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Неверные данные", issues: parsed.error.issues.map((i) => i.message) }, { status: 400 });
  const { applicationId, outcome, source, detail } = parsed.data;
  const r = await extReport(applicationId, outcome, source, detail);
  return r.ok ? NextResponse.json(r) : NextResponse.json({ error: "Заявка не найдена" }, { status: 404 });
}
