import { act, keepEdits, message, send, setStage, STAGES, VERBS } from "@/lib/act.ts";
import { session, unauthorized } from "@/lib/session.ts";
import type { Lead } from "@/lib/types.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);

// Dashboard buttons:
//   { id, verb: "pitch" | "email" | "call" }            the same command as a text
//   { id, verb: "edit", instruction, subject?, draft? } rewrite ("shorter", "friendlier"), keeping the agency's edits
//   { id, verb: "message" }                              the message for the review sheet (drafts one if needed)
//   { id, verb: "send", subject?, draft? }               send the message as edited
//   { id, status: "won" | ... }                          move to another stage
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "").slice(0, 80);
  if (!id) return Response.json({ error: "Missing venue" }, { status: 400 });
  const edits = { subject: text(body.subject, 150), draft: text(body.draft, 2000) };
  if (body.verb === "message") {
    const r = await message(me, id);
    return Response.json(r, { status: r.ok ? 200 : 409 });
  }
  if (body.verb === "send") {
    const r = await send(me, id, edits);
    return Response.json(r, { status: r.ok ? 200 : 409 });
  }
  if (VERBS.includes(body.verb)) {
    if (body.verb === "edit") await keepEdits(me, id, edits);
    const r = await act(me, id, body.verb, text(body.instruction, 200) ?? "");
    return Response.json(r, { status: r.ok ? 200 : 409 });
  }
  if (STAGES.includes(body.status)) {
    const ok = await setStage(me, id, body.status as Lead["status"]);
    return Response.json({ ok }, { status: ok ? 200 : 409 });
  }
  return Response.json({ error: "Unknown action" }, { status: 400 });
}
