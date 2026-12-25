import { act, keepEdits, message, newContact, read, remind, REMIND_DAYS, replied, sent, setStage, STAGES, stopEmailing, unreply, VERBS } from "@/lib/act.ts";
import type { ActResult } from "@/lib/act.ts";
import { isOutcome } from "@/lib/replies.ts";
import { MAX_REPLY } from "@/lib/read-reply.ts";
import { session, unauthorized } from "@/lib/session.ts";
import type { Lead } from "@/lib/types.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const result = (r: ActResult) => Response.json(r, { status: r.ok ? 200 : 409 });
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);

// Dashboard buttons:
//   { id, verb: "pitch" | "call" }                       the same command as a text
//   { id, verb: "edit", instruction, subject?, draft? } rewrite ("shorter", "friendlier"), keeping the agency's edits
//   { id, verb: "message" }                              the message for the review sheet (drafts one if needed)
//   { id, verb: "save", subject?, draft? }               keep the edits (before copying or opening the message)
//   { id, verb: "sent", subject?, draft? }               the member sent it from their own email: mark it contacted
//   { id, verb: "remind", days }                         follow up in 1, 3, 7 or 14 days, or 0 for never
//   { id, verb: "replied", outcome }                     what the venue said back ("rates", "not_now"...)
//   { id, verb: "read", text }                           suggest an outcome and answer for a pasted reply; saves nothing
//   { id, verb: "unreply" }                              take back the reply just recorded
//   { id, verb: "contact", email }                       a better address the venue gave
//   { id, verb: "stop", why: "asked" | "bounced" }       never show this venue's address to the agency again
//   { id, status: "won" | ... }                          move to another stage
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "").slice(0, 80);
  if (!id) return Response.json({ error: "Missing venue" }, { status: 400 });
  const edits = { subject: text(body.subject, 150), draft: text(body.draft, 2000) };
  if (body.verb === "message") {
    return result(await message(me, id));
  }
  if (body.verb === "send" || body.verb === "email") {
    // A page opened before StaffScout stopped sending. Nothing goes out.
    return Response.json({ ok: false, reply: "Nothing was sent. StaffScout no longer sends emails: refresh this page to send it from your own email." }, { status: 410 });
  }
  if (body.verb === "save") {
    const ok = await keepEdits(me, id, edits);
    return Response.json({ ok }, { status: ok ? 200 : 409 });
  }
  if (body.verb === "sent") return result(await sent(me, id, edits));
  if (body.verb === "remind" && REMIND_DAYS.includes(body.days)) return result(await remind(me, id, body.days));
  if (body.verb === "replied" && isOutcome(body.outcome)) return result(await replied(me, id, body.outcome));
  if (body.verb === "read") return result(await read(me, id, text(body.text, MAX_REPLY) ?? ""));
  if (body.verb === "unreply") return result(await unreply(me, id));
  if (body.verb === "contact") return result(await newContact(me, id, text(body.email, 200) ?? ""));
  if (body.verb === "stop" && (body.why === "asked" || body.why === "bounced")) return result(await stopEmailing(me, id, body.why));
  if (VERBS.includes(body.verb)) {
    if (body.verb === "edit") await keepEdits(me, id, edits);
    return result(await act(me, id, body.verb, text(body.instruction, 200) ?? ""));
  }
  if (STAGES.includes(body.status)) {
    const ok = await setStage(me, id, body.status as Lead["status"]);
    return Response.json({ ok }, { status: ok ? 200 : 409 });
  }
  return Response.json({ error: "Unknown action" }, { status: 400 });
}
