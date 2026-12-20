import { chat } from "./chat/index.ts";
import { forIMessage } from "./chat/format.ts";
import { db, type Member } from "./db.ts";
import { stillMember } from "./membership.ts";
import { hashUser, redact } from "./privacy.ts";
import { parseInbound, sendToChat, typing, verify } from "./linq.ts";
import { linkTryAllowed } from "./ratelimit.ts";
import { access } from "./billing.ts";

const LINK = /^link\s+([a-z0-9]{4}-?[a-z0-9]{4})$/i;
const retry = () => Response.json({ ok: false }, { status: 503 });
const ignored = () => Response.json({ ok: true, ignored: true });

export async function inbound(req: Request, store = db()) {
  const raw = await req.text();
  if (!verify(raw, req.headers)) return Response.json({ ok: false }, { status: 401 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  const msg = parseInbound(body);
  if (!msg || msg.isMe || msg.isGroup || !msg.chatId || !msg.from) return ignored();
  const event = msg.eventId || req.headers.get("webhook-id");
  if (!event) return Response.json({ ok: false }, { status: 400 });

  const id = `linq:${event}`;
  const chatId = msg.chatId;
  const handle = hashUser(msg.from);
  const member = await store.memberByHandle(handle);
  const code = msg.text.trim().match(LINK)?.[1];
  if (!member && !code) return ignored();
  const state = await store.claimLinq(id);
  if (state === "done") return Response.json({ ok: true, duplicate: true });
  if (state === "busy") return retry();

  const recipient = (m: Member | null) => hashUser(JSON.stringify([handle, chatId, m?.orgId, m?.userId]));
  const text = msg.text;
  const prepare = async () => {
    // A retry must never execute or forward an old agency's command after a membership change.
    if (state.recipient && state.recipient !== recipient(member)) return [];
    state.recipient = recipient(member);
    if (state.remaining) {
      if (member && !(await stillMember(member.userId, member.orgId))) return [];
      if (member && !code) {
        const org = await store.getOrg(member.orgId);
        if (!org || !access(org).ok) return [];
      }
      return state.remaining;
    }
    if (code) {
      if (!(await linkTryAllowed(handle, store))) return [];
      const linked = await store.consumeLinkCode(code, handle, chatId);
      state.recipient = recipient(linked ?? member);
      const org = linked && (await store.getOrg(linked.orgId));
      return [org
        ? `You're connected to ${org.name || "your agency"} on StaffScout. Text me what you're after, like "hotels hiring chefs".`
        : "That code didn't work or has expired. Grab a new one in Settings and text it again."];
    }
    if (!member || !(await stillMember(member.userId, member.orgId))) return [];
    const org = await store.getOrg(member.orgId);
    if (!org || !(await store.setChat(member.userId, member.orgId, chatId, handle))) return [];
    await store.saveLinq(id, state);
    await typing(chatId, true);
    const reply = await chat({ org, userId: member.userId, outreachKey: hashUser(id) }, text, { store });
    return forIMessage(reply);
  };

  try {
    const bubbles = await prepare();
    // Persist only redacted replies. Never replay the command to retry delivery.
    for (let i = 0; i < bubbles.length; i++) {
      state.remaining = bubbles.slice(i).map(redact);
      await store.saveLinq(id, state);
      if (i > 0) await typing(chatId, true);
      if (!(await sendToChat(chatId, bubbles[i]))) throw new Error("Linq delivery failed");
      state.remaining = state.remaining?.slice(1);
    }
    await store.saveLinq(id, null);
    return Response.json({ ok: true });
  } catch {
    await store.saveLinq(id, state, true);
    return retry();
  } finally {
    if (!code) await typing(chatId, false);
  }
}
