import { after } from "next/server";
import { handle } from "@/lib/brain.ts";
import { db } from "@/lib/db.ts";
import { access, blockedMessage } from "@/lib/billing.ts";
import { stillMember } from "@/lib/membership.ts";
import { hashUser, redact } from "@/lib/privacy.ts";
import { parseInbound, sendToChat, typing, verify } from "@/lib/linq.ts";
import { linkTryAllowed } from "@/lib/ratelimit.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const LINK = /^link\s+([a-z0-9]{4}-?[a-z0-9]{4})$/i;

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verify(raw, req.headers)) {
    console.warn("webhook rejected: bad or missing signature");
    return Response.json({ ok: false }, { status: 401 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw || "{}");
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  const msg = parseInbound(body);
  if (!msg || msg.isMe || !msg.chatId || !msg.from) return Response.json({ ok: true, ignored: true });
  // Group chats include people who are not members.
  if (msg.isGroup) return Response.json({ ok: true, ignored: true });

  // The line is shared, so the webhook carries other people's chats too. Only handles linked to a
  // member get a reply, plus a sender texting a valid link code from their Settings page.
  const store = db();
  const handleHash = hashUser(msg.from);
  const member = await store.memberByHandle(handleHash);
  const code = msg.text.trim().match(LINK)?.[1];
  if (!member && !code) return Response.json({ ok: true, ignored: true });
  if (msg.eventId && !(await store.firstTime(`linq:${msg.eventId}`))) return Response.json({ ok: true, duplicate: true });

  const chatId = msg.chatId;
  after(async () => {
    if (code) {
      // A few tries per sender per 15 minutes; past that, silence, like any unlinked sender.
      if (!(await linkTryAllowed(handleHash, store))) return;
      const linked = await store.consumeLinkCode(code, handleHash);
      if (linked) await store.setChat(linked.userId, linked.orgId, chatId);
      const org = linked && (await store.getOrg(linked.orgId));
      await sendToChat(
        chatId,
        org
          ? `You're connected to ${org.name || "your agency"} on StaffScout. Try "hotels hiring chefs".`
          : "That code didn't work or has expired. Get a new one in Settings.",
      );
      return;
    }
    const org = await store.getOrg(member!.orgId);
    if (!org) return;
    // Someone removed from the agency gets no reply, like any unlinked sender.
    if (!(await stillMember(member!.userId, member!.orgId))) return;
    // Keep the chat id current, so the morning message reaches the chat they use.
    await store.setChat(member!.userId, member!.orgId, chatId);
    await typing(chatId, true);
    const reply = access(org).ok ? await handle({ org, userId: member!.userId }, msg.text) : blockedMessage(org);
    await sendToChat(chatId, reply);
    await typing(chatId, false);
    const at = new Date().toISOString();
    await store.addTurn(org.id, { at, user: member!.userId, role: "user", text: redact(msg.text) });
    await store.addTurn(org.id, { at, user: member!.userId, role: "agent", text: redact(reply) });
  });
  return Response.json({ ok: true });
}
