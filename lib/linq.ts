import { createHmac, timingSafeEqual } from "node:crypto";

const BASE = "https://api.linqapp.com/api/partner/v3";
const headers = () => ({ Authorization: `Bearer ${process.env.LINQ_API_KEY}`, "Content-Type": "application/json" });

export async function sendToChat(chatId: string, text: string) {
  if (!process.env.LINQ_API_KEY) return console.log("[linq disabled] would send:", text);
  const res = await fetch(`${BASE}/chats/${chatId}/messages`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ message: { parts: [{ type: "text", value: text }] } }),
  });
  if (!res.ok) console.warn("linq send failed", res.status, await res.text());
}

export async function typing(chatId: string, on: boolean) {
  if (!process.env.LINQ_API_KEY) return;
  await fetch(`${BASE}/chats/${chatId}/typing`, { method: on ? "POST" : "DELETE", headers: headers() }).catch(() => {});
}

// Pull chat id, sender and text out of either webhook payload version.
export function parseInbound(body: any): { eventId?: string; chatId?: string; from?: string; text: string; isMe: boolean } | null {
  const type = body?.event_type ?? body?.type;
  if (type && type !== "message.received") return null;
  const d = body?.data ?? {};
  const chatId = d.chat?.id ?? d.chat_id;
  const from = d.sender_handle?.handle ?? d.from_handle?.handle ?? d.from;
  const parts: any[] = d.parts ?? d.message?.parts ?? [];
  const text = parts.filter((p) => p.type === "text").map((p) => p.value).join(" ");
  return { eventId: body?.event_id, chatId, from, text, isMe: !!d.sender_handle?.is_me };
}

// Best-effort HMAC check. Header name and format to be confirmed against Linq's webhook guide.
export function verify(raw: string, sig: string | null): boolean {
  const secret = process.env.LINQ_WEBHOOK_SECRET;
  if (!secret) return true;
  if (!sig) return false;
  const expected = createHmac("sha256", secret).update(raw).digest("hex");
  const given = sig.replace(/^sha256=/, "");
  return given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}
