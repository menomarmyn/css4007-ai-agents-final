import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { ADAPTERS } from "@/sources/registry";

export async function getProfile() {
  await db.insert(schema.profile).values({ id: 1 }).onConflictDoNothing();
  const [p] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
  return p;
}

export async function getSettings() {
  await db.insert(schema.settings).values({ id: 1 }).onConflictDoNothing();
  const [s] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
  return s;
}

export async function updateSettings(patch: Partial<typeof schema.settings.$inferInsert>) {
  await getSettings();
  await db.update(schema.settings).set({ ...patch, updatedAt: new Date() }).where(eq(schema.settings.id, 1));
}

export async function ensureSources() {
  for (const a of ADAPTERS) {
    await db.insert(schema.sources).values({ key: a.key, enabled: a.key === "remotive" ? false : false }).onConflictDoNothing();
  }
  return db.select().from(schema.sources);
}

export function readSecret(row: { secret: string | null }): Record<string, string> {
  if (!row.secret) return {};
  try { return JSON.parse(decrypt(row.secret)); } catch { return {}; }
}

export function writeSecret(obj: Record<string, string>): string | null {
  const clean = Object.fromEntries(Object.entries(obj).filter(([, v]) => v));
  return Object.keys(clean).length ? encrypt(JSON.stringify(clean)) : null;
}
