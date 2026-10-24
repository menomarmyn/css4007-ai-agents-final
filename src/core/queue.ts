import type { PgBoss } from "pg-boss";

export const Q = { tick: "tick", search: "search", scoreAi: "score-ai", materials: "prepare-materials", submit: "submit-application" } as const;

/**
 * JOB_MODE=inline — run jobs immediately in the current process (serverless hosting: Vercel + GitHub Actions).
 * Default — send to pg-boss, processed by the long-running worker (VPS / Docker).
 */
export const inlineJobs = () => process.env.JOB_MODE === "inline";

const g = globalThis as unknown as { __boss?: Promise<PgBoss> };

export function getBoss(role: "web" | "worker" = "web"): Promise<PgBoss> {
  if (!g.__boss) {
    g.__boss = (async () => {
      const { PgBoss } = await import("pg-boss");
      const boss = new PgBoss({ connectionString: process.env.DATABASE_URL!, supervise: role === "worker", schedule: role === "worker", max: 3 });
      boss.on("error", (e) => console.error("[pg-boss]", e.message));
      await boss.start();
      for (const name of Object.values(Q)) {
        await boss.createQueue(name, name === Q.search || name === Q.tick ? ({ policy: "singleton" } as never) : {}).catch(() => undefined);
      }
      return boss;
    })();
  }
  return g.__boss;
}

export async function dispatch(name: string, data: Record<string, unknown> = {}, opts: Record<string, unknown> = {}) {
  if (inlineJobs()) {
    if (name === Q.search) {
      // Searches run in the scheduled runner; just mark it as due now.
      const { updateSettings } = await import("./state");
      await updateSettings({ nextSearchAt: new Date() });
      return null;
    }
    const { handlers } = await import("./jobs");
    await handlers[name]?.(data);
    return null;
  }
  const boss = await getBoss();
  return boss.send(name, data, { retryLimit: 3, retryDelay: 60, retryBackoff: true, ...opts });
}

/** @deprecated use dispatch */
export const enqueue = dispatch;
