import { authorised } from "@/lib/cron.ts";
import { ready } from "@/lib/ready.ts";
export const dynamic = "force-dynamic";

// Readiness: can the app reach its database? 200 or 503. Each real check wakes the database for five
// minutes, so a good answer is kept at the edge for an hour. Point an uptime monitor here, not a
// browser tab. With `Authorization: Bearer $CRON_SECRET` it checks now and adds details for the founder.
export async function GET(req: Request) {
  const r = await ready();
  if (req.headers.has("authorization") && authorised(req)) {
    return Response.json(r, { status: r.ready ? 200 : 503, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json(
    { ready: r.ready },
    { status: r.ready ? 200 : 503, headers: { "Cache-Control": r.ready ? "public, s-maxage=3600" : "public, s-maxage=60", Vary: "Authorization" } },
  );
}
