// Small fixed-window limiter for the public demo. Per instance, so it is a speed bump rather than
// a wall; the daily demo cap in the database is the hard stop.
const hits = new Map<string, { n: number; reset: number }>();

export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    if (hits.size > 5000) hits.delete(hits.keys().next().value!);
    return true;
  }
  h.n += 1;
  return h.n <= max;
}

export const clientIp = (req: Request) =>
  req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
