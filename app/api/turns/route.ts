import { db } from "@/lib/db.ts";
import { publicTurn } from "@/lib/privacy.ts";
export const dynamic = "force-dynamic";

// The landing page mirror shows the demo conversation only, never an agency's.
export async function GET() {
  return Response.json({ turns: (await db().recentTurns("demo", 5)).map(publicTurn) });
}
