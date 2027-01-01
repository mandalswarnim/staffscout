import { db } from "@/lib/db.ts";
import { access } from "@/lib/billing.ts";
import { publicTurn } from "@/lib/privacy.ts";
import { cardNeeded, session, unauthorized } from "@/lib/session.ts";
export const dynamic = "force-dynamic";

// The agency's own recent conversation, from the dashboard chat.
export async function GET() {
  const me = await session();
  if (!me) return unauthorized();
  if (!access(me.org).ok) return cardNeeded(me.org);
  return Response.json({ turns: (await db().recentTurns(me.org.id, 20)).map(publicTurn) });
}
