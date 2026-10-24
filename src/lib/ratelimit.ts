const hits = new Map<string, number[]>();
const recent = (key: string, windowMs: number) => (hits.get(key) ?? []).filter((t) => Date.now() - t < windowMs);

/** In-memory sliding window (single-instance app). */
export function isLimited(key: string, max: number, windowMs: number): boolean {
  return recent(key, windowMs).length >= max;
}
export function recordHit(key: string, windowMs: number) {
  const arr = recent(key, windowMs); arr.push(Date.now()); hits.set(key, arr);
}
export function clearHits(key: string) { hits.delete(key); }
