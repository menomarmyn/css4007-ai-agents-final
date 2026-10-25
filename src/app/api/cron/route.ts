import { NextResponse, after } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { runAgentOnce } from "@/core/agent-run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Called every ~15–30 min by an external scheduler (cron-job.org). Auth: ?key=CRON_SECRET or Authorization: Bearer CRON_SECRET. */
async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return NextResponse.json({ error: "CRON_SECRET не настроен" }, { status: 503 });
  const url = new URL(req.url);
  const given = url.searchParams.get("key") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!safeEqual(given, secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const force = url.searchParams.get("force") === "1";
  if (url.searchParams.get("wait") === "1") {
    try {
      const r = await runAgentOnce({ trigger: "schedule", budgetMs: 240000, force });
      return NextResponse.json({ ok: true, status: r.status, backlog: r.backlog ?? 0 });
    } catch (e) {
      return NextResponse.json({ ok: false, error: (e as Error).message.slice(0, 200) }, { status: 500 });
    }
  }
  // Answer the scheduler immediately (it times out after ~30 s) and keep working after the response.
  after(async () => { await runAgentOnce({ trigger: "schedule", budgetMs: 240000, force }).catch((e) => console.error("cron run failed", e)); });
  return NextResponse.json({ ok: true, status: "started" }, { status: 202 });
}
export const GET = handle;
export const POST = handle;
