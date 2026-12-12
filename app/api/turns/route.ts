import { recentTurns } from "@/lib/store.ts";
import { publicTurn } from "@/lib/privacy.ts";
export const dynamic = "force-dynamic";
export async function GET() {
  return Response.json({ turns: (await recentTurns(5)).map(publicTurn) });
}
