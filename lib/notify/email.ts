import { appUrl } from "../billing.ts";
import { sign, signed } from "../privacy.ts";
import type { Channel } from "./types.ts";

// The optional daily email. It only ever goes to the member's own sign-in address, looked up in
// Clerk as it is sent, and never to a venue. This is the only file that sends email.

const ready = () => !!(process.env.RESEND_API_KEY && process.env.NOTIFY_FROM && process.env.CLERK_SECRET_KEY);

async function addressOf(userId: string): Promise<string | null> {
  const { createClerkClient } = await import("@clerk/backend");
  const user = await createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY }).users.getUser(userId);
  return user.primaryEmailAddress?.emailAddress ?? null;
}

const idOf = (userId: string, orgId: string) => `daily-email|${userId}|${orgId}`;
/** A link that turns this member's daily email off without signing in. */
export function offLink(userId: string, orgId: string): string {
  const q = new URLSearchParams({ u: userId, o: orgId, s: sign(idOf(userId, orgId)) });
  return `${appUrl()}/api/email-off?${q}`;
}
export function offFrom(q: URLSearchParams): { userId: string; orgId: string } | null {
  const [userId, orgId, s] = [q.get("u") ?? "", q.get("o") ?? "", q.get("s") ?? ""];
  return userId && orgId && signed(idOf(userId, orgId), s) ? { userId, orgId } : null;
}

export const email: Channel = {
  name: "email",
  ready,
  wants: (r) => r.dailyEmail,
  async send(r, note) {
    const to = await addressOf(r.userId);
    if (!to) return false;
    const off = offLink(r.userId, r.orgId);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: `StaffScout <${process.env.NOTIFY_FROM}>`,
        to: [to],
        subject: note.body.split(".")[0],
        text: `${note.body}\n\nSee them: ${appUrl()}${note.url}\n\nYou asked for this email in Settings. Turn it off: ${off}`,
        headers: { "List-Unsubscribe": `<${off}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    if (!res?.ok) console.warn("daily email failed", res?.status ?? "no answer"); // never the address
    return !!res?.ok;
  },
};
