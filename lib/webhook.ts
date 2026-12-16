import { createHmac, timingSafeEqual } from "node:crypto";

// Standard Webhooks signature (used by Linq, and by Resend through Svix):
// HMAC-SHA256 over "{id}.{timestamp}.{body}", keyed with the base64-decoded whsec_ secret, sent as
// one or more space-separated "v1,<base64>" values. Older than five minutes is refused (replays).
export function signedBy(
  secret: string,
  raw: string,
  { id, ts, sigs }: { id: string | null; ts: string | null; sigs: string | null },
  now = Date.now(),
): boolean {
  if (!id || !ts || !sigs) return false;
  if (!(Math.abs(now / 1000 - Number(ts)) <= 300)) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${ts}.${raw}`).digest();
  return sigs.split(" ").some((sig) => {
    if (!sig.startsWith("v1,")) return false;
    const given = Buffer.from(sig.slice(3), "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
