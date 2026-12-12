import { after } from "next/server";
import { handle } from "@/lib/brain.ts";
import { addTurn, firstTime } from "@/lib/store.ts";
import { hashUser, isAllowedContact, redact } from "@/lib/privacy.ts";
import { trackShipmasUser } from "@/lib/telemetry.ts";
import { parseInbound, sendToChat, typing, verify } from "@/lib/linq.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verify(raw, req.headers)) {
    console.warn("webhook rejected: bad or missing signature");
    return Response.json({ ok: false }, { status: 401 });
  }
  const msg = parseInbound(JSON.parse(raw || "{}"));
  if (!msg || msg.isMe || !msg.chatId || !msg.from) return Response.json({ ok: true, ignored: true });
  // Checked before anything is stored, logged or sent. Group chats include people who are not listed.
  if (msg.isGroup || !isAllowedContact(msg.from)) return Response.json({ ok: true, ignored: true });
  if (msg.eventId && !firstTime(msg.eventId)) return Response.json({ ok: true, duplicate: true });

  // Ack fast, do the work after the response is sent.
  after(async () => {
    const user = hashUser(msg.from!);
    const tracked = trackShipmasUser(msg.from!);
    await typing(msg.chatId!, true);
    const reply = await handle(user, msg.text);
    await sendToChat(msg.chatId!, reply);
    await typing(msg.chatId!, false);
    await addTurn({ at: new Date().toISOString(), user, role: "user", text: redact(msg.text) });
    await addTurn({ at: new Date().toISOString(), user, role: "agent", text: redact(reply) });
    await tracked;
  });
  return Response.json({ ok: true });
}
