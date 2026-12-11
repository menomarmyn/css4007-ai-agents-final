import { eq } from "drizzle-orm";
import { db, schema, getPool } from "@/db";
import { logActivity } from "@/lib/log";
import { getBoss, Q } from "@/core/queue";
import { handlers, tick } from "@/core/jobs";

/** Long-running worker (VPS / Docker). For free serverless hosting see src/worker/once.ts. */
async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const boss = await getBoss("worker");
  await db.update(schema.searchRuns).set({ status: "interrupted", finishedAt: new Date() }).where(eq(schema.searchRuns.status, "running"));
  await boss.schedule(Q.tick, "* * * * *", {}, { tz: "UTC" });
  await boss.work(Q.tick, async () => {
    if (await tick()) await boss.send(Q.search, { trigger: "schedule" }, { singletonKey: "search", retryLimit: 1 });
  });
  for (const name of [Q.search, Q.scoreAi, Q.materials, Q.submit]) {
    await boss.work<Record<string, unknown>>(name, async ([job]) => handlers[name](job.data ?? {}));
  }
  await logActivity("worker", "Фоновый агент запущен");
  const stop = async (sig: string) => {
    console.log(`received ${sig}, stopping`);
    await boss.stop({ graceful: true, timeout: 30000 } as never).catch(() => undefined);
    await getPool().end().catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}

main().catch((e) => { console.error("worker failed to start", e); process.exit(1); });
