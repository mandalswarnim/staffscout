import { dashboardIfChanged } from "@/lib/dashboard.ts";
import { after } from "next/server";
import { access } from "@/lib/billing.ts";
import { visited } from "@/lib/limits.ts";
import { cardNeeded, session, unauthorized } from "@/lib/session.ts";
export const dynamic = "force-dynamic";

// Today's best venues, the member's last search and the agency's shared pipeline. The page sends back
// the tag of the copy it has, and gets an empty 304 when nothing has changed. The browser itself
// never stores a copy (no-store), so nothing is left behind for the next person to sign in.
export async function GET(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  if (!access(me.org).ok) return cardNeeded(me.org);
  after(() => visited(me.org.id));
  const { tag, dash } = await dashboardIfChanged(me, req.headers.get("if-none-match"));
  const headers = { ETag: tag, "Cache-Control": "private, no-store" };
  return dash ? Response.json(dash, { headers }) : new Response(null, { status: 304, headers });
}
