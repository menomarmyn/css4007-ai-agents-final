import { NextResponse } from "next/server";
import { getPool } from "@/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const r = await getPool().query("select max(created_at) as hb from activity_log where kind = 'heartbeat'");
    const hb: Date | null = r.rows[0]?.hb ?? null;
    const workerOk = hb ? Date.now() - new Date(hb).getTime() < 3 * 60_000 : false;
    return NextResponse.json({ ok: true, db: true, worker: workerOk, workerHeartbeat: hb }, { status: 200 });
  } catch {
    return NextResponse.json({ ok: false, db: false }, { status: 503 });
  }
}
