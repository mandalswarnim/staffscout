import { db } from "@/lib/db.ts";
import { handleResendEvent } from "@/lib/bounce.ts";
import { signedBy } from "@/lib/webhook.ts";
export const dynamic = "force-dynamic";

// Resend delivery events, signed through Svix. Subscribe it to email.bounced and email.complained
// in Resend (Webhooks) and put its signing secret in RESEND_WEBHOOK_SECRET.
export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const h = req.headers;
  const ok = secret
    ? signedBy(secret, raw, { id: h.get("svix-id"), ts: h.get("svix-timestamp"), sigs: h.get("svix-signature") })
    : process.env.NODE_ENV !== "production";
  if (!ok) return Response.json({ ok: false }, { status: 401 });

  let event;
  try {
    event = JSON.parse(raw || "{}");
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  const store = db();
  const id = h.get("svix-id");
  if (id && !(await store.firstTime(`resend:${id}`))) return Response.json({ ok: true, duplicate: true });
  try {
    const result = await handleResendEvent(event);
    if (result.action !== "ignored") console.log("resend", result.action, result.emails.length, "address(es),", result.venues, "venue(s) to research again");
    return Response.json({ ok: true, action: result.action });
  } catch (e) {
    // Let Resend retry: forget the event so the retry is handled.
    if (id) await store.forget(`resend:${id}`);
    console.error("resend webhook failed", (e as Error).message);
    return Response.json({ ok: false }, { status: 500 });
  }
}
