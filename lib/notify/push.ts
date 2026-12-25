import { sendNotification } from "web-push";
import { db } from "../db.ts";
import type { Channel, Note, PushSub } from "./types.ts";

// Phone and browser notifications (Web Push). Free; needs a key pair: `npx web-push generate-vapid-keys`.

export const pushKey = () => process.env.VAPID_PUBLIC_KEY ?? "";
const ready = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.APP_URL?.startsWith("https://"));

// The browser gives us an address to post to, so only the real push services are accepted.
const HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

/** A push subscription from the browser, checked, or null. */
export function subOf(v: unknown): PushSub | null {
  const s = v as PushSub | null;
  if (typeof s?.endpoint !== "string" || s.endpoint.length > 1000) return null;
  if (typeof s.keys?.p256dh !== "string" || typeof s.keys?.auth !== "string" || s.keys.p256dh.length > 200 || s.keys.auth.length > 100) return null;
  try {
    const u = new URL(s.endpoint);
    if (u.protocol !== "https:" || u.port || u.username || !HOSTS.some((h) => h.test(u.hostname))) return null;
  } catch {
    return null;
  }
  return { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
}

async function deliver(sub: PushSub, note: Note): Promise<boolean> {
  try {
    await sendNotification(sub, JSON.stringify(note), {
      vapidDetails: { subject: process.env.APP_URL!, publicKey: process.env.VAPID_PUBLIC_KEY!, privateKey: process.env.VAPID_PRIVATE_KEY! },
      TTL: 12 * 3600, // a reminder from this morning is no use tomorrow
      timeout: 8000,
    });
    return true;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    // Notifications were turned off in the browser: forget the address.
    if (status === 404 || status === 410) await db().removePush(sub.endpoint);
    else console.warn("push failed", status ?? "no answer");
    return false;
  }
}

export const push: Channel = {
  name: "push",
  ready,
  wants: (r) => r.pushes.length > 0,
  send: async (r, note) => (await Promise.all(r.pushes.map((s) => deliver(s, note)))).some(Boolean),
};
