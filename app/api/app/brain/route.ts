import { handle } from "@/lib/brain.ts";
import { db } from "@/lib/db.ts";
import { access, blockedMessage } from "@/lib/billing.ts";
import { redact } from "@/lib/privacy.ts";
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
  const reply = access(me.org).ok ? await handle({ org: me.org, userId: me.userId }, text) : blockedMessage(me.org);
  const at = new Date().toISOString();
  await db().addTurn(me.org.id, { at, user: me.userId, role: "user", text: redact(text) });
  await db().addTurn(me.org.id, { at, user: me.userId, role: "agent", text: redact(reply) });
  return Response.json({ reply, ms: Date.now() - t0 });
}
