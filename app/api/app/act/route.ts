import { act, setStage, STAGES, VERBS } from "@/lib/act.ts";
import { session, unauthorized } from "@/lib/session.ts";
import type { Lead } from "@/lib/types.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Dashboard buttons: { id, verb: "pitch" | "email" | "call" } or { id, status: "won" | ... }.
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "").slice(0, 80);
  if (!id) return Response.json({ error: "Missing venue" }, { status: 400 });
  if (VERBS.includes(body.verb)) {
    const r = await act(me, id, body.verb);
    return Response.json(r, { status: r.ok ? 200 : 409 });
  }
  if (STAGES.includes(body.status)) {
    const ok = await setStage(me, id, body.status as Lead["status"]);
    return Response.json({ ok }, { status: ok ? 200 : 409 });
  }
  return Response.json({ error: "Unknown action" }, { status: 400 });
}
