import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const g = globalThis as unknown as { __pool?: Pool; __db?: NodePgDatabase<typeof schema> };

export function getPool(): Pool {
  if (!g.__pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    g.__pool = new Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 5) });
  }
  return g.__pool;
}

export const db: NodePgDatabase<typeof schema> = new Proxy({} as NodePgDatabase<typeof schema>, {
  get(_t, prop) {
    if (!g.__db) g.__db = drizzle(getPool(), { schema });
    return Reflect.get(g.__db, prop);
  },
});

export { schema };
