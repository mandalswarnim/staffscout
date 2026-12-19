import { test } from "node:test";
import assert from "node:assert/strict";
import { sendEmail } from "../lib/email.ts";
import { sendToChat } from "../lib/linq.ts";
import nextConfig from "../next.config.ts";

// Provider errors can repeat the recipient's address or number; the logs must not.
test("privacy: failed Resend and Linq calls log no email addresses or phone numbers", async (t) => {
  const logged: string[] = [];
  t.mock.method(console, "warn", (...a: unknown[]) => void logged.push(a.join(" ")));
  t.mock.method(globalThis, "fetch", async () =>
    new Response("Invalid `to`: gm@venue.co.uk is not allowed. Handle +44 7700 900123 unknown.", { status: 422 }));
  process.env.RESEND_API_KEY = "re_test";
  process.env.LINQ_API_KEY = "linq_test";
  const r = await sendEmail("gm@venue.co.uk", { subject: "Hi", text: "Hello" }, { name: "A", senderName: "B", replyTo: "me@agency.co.uk", outreachLive: true });
  assert.equal(r.ok, false);
  assert.equal(await sendToChat("chat_1", "hello"), false);
  delete process.env.RESEND_API_KEY;
  delete process.env.LINQ_API_KEY;
  assert.equal(logged.length, 2);
  for (const line of logged) {
    assert.equal(/venue\.co\.uk|7700/.test(line), false, line);
  }
});

test("headers: HSTS covers subdomains and the window is isolated from pages it opens", async () => {
  const [{ headers }] = await nextConfig.headers!();
  const get = (k: string) => headers.find((h) => h.key === k)?.value;
  assert.match(get("Strict-Transport-Security") ?? "", /max-age=\d{8,}; includeSubDomains/);
  assert.equal(get("Cross-Origin-Opener-Policy"), "same-origin-allow-popups");
  assert.equal(get("X-Frame-Options"), "DENY");
});
