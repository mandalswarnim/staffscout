import type { Profile } from "./types.ts";
import { redact } from "./privacy.ts";

// Outreach email through Resend, sent from StaffScout's verified domain (OUTREACH_FROM) under the
// agency's name, with replies going to the agency's own inbox.
// Emails go to the venue. Test mode, which an agency can switch on in /settings, sends every email to
// the agency's own inbox instead; OUTREACH_TEST_MODE=true forces it on for everyone.
// A live email needs the agency's inbox for replies and opt-outs (PECR), so it isn't sent without one.
export const testMode = (p: Pick<Profile, "outreachLive">) => process.env.OUTREACH_TEST_MODE === "true" || !p.outreachLive;

export async function sendEmail(
  to: string | undefined,
  mail: { subject: string; text: string },
  p: Pick<Profile, "name" | "senderName" | "replyTo" | "outreachLive"> & { id?: string },
  timeoutMs = 6000,
  idempotencyKey?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: "email isn't set up yet (RESEND_API_KEY is missing)." };
  const test = testMode(p);
  const inbox = p.replyTo.trim() || process.env.OUTREACH_TEST_EMAIL;
  if (!test && !p.replyTo.trim()) return { ok: false, error: "add your agency's email address in Settings first, so venues can reply." };
  const recipient = test ? inbox : to;
  if (!recipient) {
    return { ok: false, error: test ? "add your agency's email address in Settings first." : "I have no email address for this venue." };
  }
  const address = process.env.OUTREACH_FROM || "onboarding@resend.dev";
  const display = [p.senderName.trim(), p.name.trim()].filter(Boolean).join(" at ").replace(/["<>]|[\u0000-\u001f\u007f]/g, "");
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`, "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: display ? `${display} <${address}>` : address,
        to: [recipient],
        ...(p.replyTo.trim() ? { reply_to: p.replyTo.trim() } : {}),
        // One line: a line break in a header could add headers of its own.
        subject: (test ? `[TEST] ${mail.subject}` : mail.subject).replace(/[\u0000-\u001f\u007f]+/g, " "),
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
      // Resend's reply can repeat the recipient, so only a short, redacted part is logged.
      console.warn("resend status", res.status, redact((await res.text().catch(() => "")).slice(0, 200)));
      return { ok: false, error: `the email service refused it (status ${res.status}).` };
    }
    return { ok: true };
  } catch (e) {
    console.warn("resend failed", (e as Error).message);
    return { ok: false, error: "the email service didn't respond. Try again." };
  }
}
