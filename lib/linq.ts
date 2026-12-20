import { signedBy } from "./webhook.ts";
import { redact } from "./privacy.ts";

const BASE = "https://api.linqapp.com/api/partner/v3";
const headers = () => ({ Authorization: `Bearer ${process.env.LINQ_API_KEY}`, "Content-Type": "application/json" });

/** True when Linq accepted the message (or, without a key in development, when it was logged). */
export async function sendToChat(chatId: string, text: string): Promise<boolean> {
  if (!process.env.LINQ_API_KEY) {
    if (process.env.NODE_ENV === "production") return false;
    console.log("[linq disabled] would send:", redact(text));
    return true;
  }
  const res = await fetch(`${BASE}/chats/${encodeURIComponent(chatId)}/messages`, {
    method: "POST", signal: AbortSignal.timeout(5000),
    headers: headers(),
    body: JSON.stringify({ message: { parts: [{ type: "text", value: text }] } }),
  }).catch(() => null);
  if (!res?.ok) console.warn("linq send failed", res?.status, redact(((await res?.text().catch(() => "")) ?? "").slice(0, 200)));
  return !!res?.ok;
}

/**
 * Sends a reply's bubbles one by one, with the typing indicator and a short pause between them, so
 * it reads like a person texting. Stops at the first refused bubble, so none arrive out of order.
 */
export async function sendBubbles(chatId: string, bubbles: string[], pauseMs = 700): Promise<boolean> {
  const pause = process.env.LINQ_API_KEY ? pauseMs : 0;
  let ok = true;
  for (const [i, text] of bubbles.entries()) {
    if (i > 0) {
      await typing(chatId, true);
      if (pause) await new Promise((r) => setTimeout(r, pause));
    }
    ok = await sendToChat(chatId, text);
    if (!ok) break;
  }
  await typing(chatId, false);
  return ok;
}

export async function typing(chatId: string, on: boolean) {
  if (!process.env.LINQ_API_KEY) return;
  await fetch(`${BASE}/chats/${encodeURIComponent(chatId)}/typing`, { signal: AbortSignal.timeout(1200), method: on ? "POST" : "DELETE", headers: headers() }).catch(() => {});
}

// Pull chat id, sender and text out of either webhook payload version.
export function parseInbound(body: any): { eventId?: string; chatId?: string; from?: string; text: string; isMe: boolean; isGroup: boolean } | null {
  const type = body?.event_type ?? body?.type;
  if (type && type !== "message.received") return null;
  const d = body?.data ?? {};
  const chatId = d.chat?.id ?? d.chat_id;
  const from = d.sender_handle?.handle ?? d.from_handle?.handle ?? d.from;
  const parts: any[] = d.parts ?? d.message?.parts ?? [];
  const text = parts.filter((p) => p.type === "text").map((p) => p.value).join(" ");
  // Either payload version may identify a direct chat. Ambiguous flags are unsafe.
  const flags = [d.chat?.is_group, d.is_group].filter((flag) => flag !== undefined);
  if (!flags.length || flags.some((flag) => typeof flag !== "boolean")) return null;
  return { eventId: body?.event_id, chatId, from, text, isMe: !!(d.sender_handle?.is_me ?? d.is_from_me), isGroup: flags.includes(true) };
}

// Standard Webhooks signature check, as documented by Linq:
// HMAC-SHA256 over "{id}.{timestamp}.{body}", keyed with the base64-decoded whsec_ secret.
// Without a secret, only local development is let through.
export function verify(raw: string, headers: Headers, now = Date.now()): boolean {
  const secret = process.env.LINQ_WEBHOOK_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production";
  return signedBy(secret, raw, { id: headers.get("webhook-id"), ts: headers.get("webhook-timestamp"), sigs: headers.get("webhook-signature") }, now);
}
