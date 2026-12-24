import { authorised } from "@/lib/cron.ts";
import { publicReady, ready } from "@/lib/ready.ts";
export const dynamic = "force-dynamic";

// Readiness: can the app reach its database? 200 or 503. Each real check wakes the database for five
// minutes, so the public answer is kept for an hour. Point an uptime monitor here, not a browser tab.
// With `Authorization: Bearer $CRON_SECRET` it checks now and adds details for the founder.
export async function GET(req: Request) {
  if (req.headers.has("authorization") && authorised(req)) {
    const r = await ready();
    return Response.json(r, { status: r.ready ? 200 : 503, headers: { "Cache-Control": "no-store" } });
  }
  const ok = await publicReady();
  return Response.json({ ready: ok }, { status: ok ? 200 : 503, headers: { "Cache-Control": ok ? "public, s-maxage=3600" : "no-store", Vary: "Authorization" } });
}
