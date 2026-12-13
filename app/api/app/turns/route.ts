import { db } from "@/lib/db.ts";
import { publicTurn } from "@/lib/privacy.ts";
import { session, unauthorized } from "@/lib/session.ts";
export const dynamic = "force-dynamic";

// The agency's own recent conversation, from iMessage and the dashboard.
export async function GET() {
  const me = await session();
  if (!me) return unauthorized();
  return Response.json({ turns: (await db().recentTurns(me.org.id, 20)).map(publicTurn) });
}
