import { after } from "next/server";
import { handle } from "@/lib/brain.ts";
import { addTurn, firstTime } from "@/lib/store.ts";
import { hashUser, redact } from "@/lib/privacy.ts";
import { parseInbound, sendToChat, typing, verify } from "@/lib/linq.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("x-linq-signature") ?? req.headers.get("x-webhook-signature");
  if (!verify(raw, sig)) console.warn("webhook signature mismatch (check header name)");
  const msg = parseInbound(JSON.parse(raw || "{}"));
  if (!msg || msg.isMe || !msg.chatId || !msg.from) return Response.json({ ok: true, ignored: true });
  if (msg.eventId && !firstTime(msg.eventId)) return Response.json({ ok: true, duplicate: true });

  // Ack fast, do the work after the response is sent.
  after(async () => {
    const user = hashUser(msg.from!);
    await typing(msg.chatId!, true);
    const reply = await handle(user, msg.text);
    await sendToChat(msg.chatId!, reply);
    await typing(msg.chatId!, false);
    await addTurn({ at: new Date().toISOString(), user, role: "user", text: redact(msg.text) });
    await addTurn({ at: new Date().toISOString(), user, role: "agent", text: redact(reply) });
  });
  return Response.json({ ok: true });
}
