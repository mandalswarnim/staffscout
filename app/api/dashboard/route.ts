import { dashboard } from "@/lib/dashboard.ts";
import { session, unauthorized } from "@/lib/session.ts";
export const dynamic = "force-dynamic";

// Today's best venues, the member's last search and the agency's shared pipeline.
export async function GET() {
  const me = await session();
  if (!me) return unauthorized();
  return Response.json(await dashboard(me));
}
