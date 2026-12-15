import { timingSafeEqual } from "node:crypto";

/** Vercel Cron calls with `Authorization: Bearer $CRON_SECRET`. Without a secret, only local development is let in. */
export function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production";
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return given.length === want.length && timingSafeEqual(given, want);
}
