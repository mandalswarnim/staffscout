import { converse } from "@/lib/converse.ts";
import { session, unauthorized } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// The dashboard chat: same agent as iMessage, for the signed-in member's agency.
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const text = String(body.text ?? "").slice(0, 500);
  const t0 = Date.now();
  const reply = await converse(me, text);
  return Response.json({ reply, ms: Date.now() - t0 });
}
