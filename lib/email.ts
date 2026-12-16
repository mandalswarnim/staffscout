import type { Profile } from "./types.ts";

// Outreach email through Resend, sent from StaffScout's verified domain (OUTREACH_FROM) under the
// agency's name, with replies going to the agency's own inbox.
// Test mode sends every email to the agency's inbox instead of the venue. It is on unless the agency
// has switched live outreach on in /settings, and OUTREACH_TEST_MODE=true forces it on for everyone.
export const testMode = (p: Pick<Profile, "outreachLive">) => process.env.OUTREACH_TEST_MODE === "true" || !p.outreachLive;

export async function sendEmail(
  to: string | undefined,
  mail: { subject: string; text: string },
  p: Pick<Profile, "name" | "senderName" | "replyTo" | "outreachLive"> & { id?: string },
  timeoutMs = 6000,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: "email isn't set up yet (RESEND_API_KEY is missing)." };
  const test = testMode(p);
  const inbox = p.replyTo.trim() || process.env.OUTREACH_TEST_EMAIL;
  const recipient = test ? inbox : to;
  if (!recipient) {
    return { ok: false, error: test ? "add your agency's email address in Settings first." : "I have no email address for this venue." };
  }
  const address = process.env.OUTREACH_FROM || "onboarding@resend.dev";
  const display = [p.senderName.trim(), p.name.trim()].filter(Boolean).join(" at ").replace(/["<>]/g, "");
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: display ? `${display} <${address}>` : address,
        to: [recipient],
        ...(p.replyTo.trim() ? { reply_to: p.replyTo.trim() } : {}),
        subject: test ? `[TEST] ${mail.subject}` : mail.subject,
        text: mail.text,
        // Read back by the bounce webhook (lib/bounce.ts): which agency sent it, and whether it went
        // to a venue. Tag values may only hold letters, digits, _ and -.
        tags: [
          ...(p.id ? [{ name: "org", value: p.id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 256) }] : []),
          { name: "mode", value: test ? "test" : "live" },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      console.warn("resend status", res.status, await res.text());
      return { ok: false, error: `the email service refused it (status ${res.status}).` };
    }
    return { ok: true };
  } catch (e) {
    console.warn("resend failed", (e as Error).message);
    return { ok: false, error: "the email service didn't respond. Try again." };
  }
}
