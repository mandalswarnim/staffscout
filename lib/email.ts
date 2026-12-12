// Outreach email through Resend. Test mode is on unless OUTREACH_TEST_MODE is exactly "false".
export const testMode = () => process.env.OUTREACH_TEST_MODE !== "false";

export async function sendEmail(
  to: string | undefined,
  mail: { subject: string; text: string },
  timeoutMs = 6000,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: "email isn't set up yet (RESEND_API_KEY is missing)." };
  const recipient = testMode() ? process.env.OUTREACH_TEST_EMAIL : to;
  if (!recipient) {
    return { ok: false, error: testMode() ? "OUTREACH_TEST_EMAIL is missing." : "I have no email address for this venue." };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.OUTREACH_FROM || "onboarding@resend.dev",
        to: [recipient],
        subject: testMode() ? `[TEST] ${mail.subject}` : mail.subject,
        text: mail.text,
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
