import { createHmac, timingSafeEqual } from "node:crypto";

const BASE = "https://api.linqapp.com/api/partner/v3";
const headers = () => ({ Authorization: `Bearer ${process.env.LINQ_API_KEY}`, "Content-Type": "application/json" });

/** True when Linq accepted the message (or, without a key in development, when it was logged). */
export async function sendToChat(chatId: string, text: string): Promise<boolean> {
  if (!process.env.LINQ_API_KEY) {
    console.log("[linq disabled] would send:", text);
    return true;
  }
  const res = await fetch(`${BASE}/chats/${encodeURIComponent(chatId)}/messages`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ message: { parts: [{ type: "text", value: text }] } }),
  }).catch(() => null);
  if (!res?.ok) console.warn("linq send failed", res?.status, await res?.text().catch(() => ""));
  return !!res?.ok;
}

export async function typing(chatId: string, on: boolean) {
  if (!process.env.LINQ_API_KEY) return;
  await fetch(`${BASE}/chats/${chatId}/typing`, { method: on ? "POST" : "DELETE", headers: headers() }).catch(() => {});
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
  return { eventId: body?.event_id, chatId, from, text, isMe: !!(d.sender_handle?.is_me ?? d.is_from_me), isGroup: !!(d.chat?.is_group ?? d.is_group) };
}

// Standard Webhooks signature check, as documented by Linq:
// HMAC-SHA256 over "{id}.{timestamp}.{body}", keyed with the base64-decoded whsec_ secret.
// Without a secret, only local development is let through.
export function verify(raw: string, headers: Headers, now = Date.now()): boolean {
  const secret = process.env.LINQ_WEBHOOK_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production";
  const id = headers.get("webhook-id");
  const ts = headers.get("webhook-timestamp");
  const sigs = headers.get("webhook-signature");
  if (!id || !ts || !sigs) return false;
  if (!(Math.abs(now / 1000 - Number(ts)) <= 300)) return false; // replay protection
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${ts}.${raw}`).digest();
  return sigs.split(" ").some((sig) => {
    if (!sig.startsWith("v1,")) return false;
    const given = Buffer.from(sig.slice(3), "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
