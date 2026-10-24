import { PgBoss } from "pg-boss";

export const Q = { tick: "tick", search: "search", scoreAi: "score-ai", materials: "prepare-materials", submit: "submit-application" } as const;

const g = globalThis as unknown as { __boss?: Promise<PgBoss> };

/** Sender-only instance for the web app (no maintenance / cron, that's the worker's job). */
export function getBoss(role: "web" | "worker" = "web"): Promise<PgBoss> {
  if (!g.__boss) {
    g.__boss = (async () => {
      const boss = new PgBoss({ connectionString: process.env.DATABASE_URL!, supervise: role === "worker", schedule: role === "worker", max: 3 });
      boss.on("error", (e) => console.error("[pg-boss]", e.message));
      await boss.start();
      for (const name of Object.values(Q)) {
        await boss.createQueue(name, name === Q.search || name === Q.tick ? { policy: "singleton" } as never : {}).catch(() => undefined);
      }
      return boss;
    })();
  }
  return g.__boss;
}

export async function enqueue(name: string, data: object = {}, opts: Record<string, unknown> = {}) {
  const boss = await getBoss();
  return boss.send(name, data, { retryLimit: 3, retryDelay: 60, retryBackoff: true, ...opts });
}
