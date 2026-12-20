import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db.ts";
import { stillMember } from "../lib/membership.ts";
import { runMorning } from "../lib/morning.ts";
import { currentSubscription } from "../lib/stripe.ts";
import { sendEmail } from "../lib/email.ts";
import { ctx } from "./helpers.ts";

process.env.CONTACT_LOOKUP = "off";

async function linked(userId: string, orgId: string) {
  await ctx(userId, orgId);
  const code = await db().createLinkCode(userId, orgId);
  await db().consumeLinkCode(code, `hash_${userId}`);
  await db().setChat(userId, orgId, `chat_${userId}`);
}

test("someone removed from the agency in Clerk loses their linked phone, even if the webhook was lost", async () => {
  await linked("user_gone", "org_m1");
  assert.ok(await db().memberByHandle("hash_user_gone"));
  assert.equal(await stillMember("user_gone", "org_m1", async () => ["org_other"]), false);
  assert.equal(await db().memberByHandle("hash_user_gone"), null, "their phone no longer reaches the agency");
});

test("a current member, an unconfigured Clerk and a Clerk outage all let the message through", async () => {
  await linked("user_here", "org_m2");
  assert.equal(await stillMember("user_here", "org_m2", async () => ["org_m2"]), true);
  assert.equal(await stillMember("user_here", "org_m2", async () => null), true);
  const outage = Object.assign(new Error("Clerk is down"), { status: 503 });
  assert.equal(await stillMember("user_here", "org_m2", async () => { throw outage; }), true);
  assert.ok(await db().memberByHandle("hash_user_here"));
});

test("a deleted Clerk user (404) counts as gone", async () => {
  await linked("user_deleted", "org_m3");
  const missing = Object.assign(new Error("Not Found"), { status: 404 });
  assert.equal(await stillMember("user_deleted", "org_m3", async () => { throw missing; }), false);
  assert.equal(await db().memberByHandle("hash_user_deleted"), null);
});

test("the morning message skips someone who has left the agency", async (t) => {
  const sent: string[] = [];
  process.env.LINQ_API_KEY = "test";
  t.after(() => delete process.env.LINQ_API_KEY);
  t.mock.method(globalThis, "fetch", async (url: string) => {
    sent.push(String(url));
    return new Response("{}");
  });
  await linked("user_left", "org_m4");
  await runMorning(new Date(), async (userId) => (userId === "user_left" ? [] : null));
  assert.equal(sent.filter((u) => u.includes("chat_user_left")).length, 0);
  assert.equal(await db().memberByHandle("hash_user_left"), null);
});

test("checkout isn't offered again while a subscription is current", () => {
  assert.ok(currentSubscription([{ status: "canceled" }, { status: "trialing" }]));
  for (const status of ["active", "past_due", "unpaid"] as const) assert.ok(currentSubscription([{ status }]));
  assert.equal(currentSubscription([{ status: "canceled" }, { status: "incomplete_expired" }]), undefined);
  assert.equal(currentSubscription([]), undefined);
});

test("line breaks in the agency's name or the subject can't add email headers", async (t) => {
  process.env.RESEND_API_KEY = "re_test";
  t.after(() => delete process.env.RESEND_API_KEY);
  let body: { from: string; subject: string } | undefined;
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    body = JSON.parse(String(init.body));
    return new Response("{}");
  });
  const p = { name: "Acme\r\nBcc: victim@example.com", senderName: "Sam", replyTo: "ops@acme.co.uk", outreachLive: true };
  const r = await sendEmail("gm@venue.co.uk", { subject: "Cover\nBcc: x@example.com", text: "Hi" }, p);
  assert.equal(r.ok, true);
  assert.doesNotMatch(body!.from, /[\r\n]/);
  assert.doesNotMatch(body!.subject, /[\r\n]/);
});

test("an agency that hasn't paid can send 20 emails a day; a subscriber gets the full cap", async () => {
  const { use, overLimitMessage } = await import("../lib/limits.ts");
  const { paying } = await import("../lib/billing.ts");
  const day = new Date();
  assert.equal(paying({ subStatus: undefined }), false);
  assert.equal(paying({ subStatus: "canceled" }), false);
  for (const s of ["active", "trialing", "past_due"]) assert.equal(paying({ subStatus: s }), true);

  for (let i = 0; i < 20; i++) assert.equal(await use("org_cap_trial", "email", day, true), true);
  assert.equal(await use("org_cap_trial", "email", day, true), false, "21st email on the trial is refused");
  assert.match(overLimitMessage("email", true), /20 trial emails.*subscribe/i);
  assert.equal(await use("org_cap_trial", "email", day, false), true, "once paying, the same day continues up to 100");

  for (let i = 0; i < 100; i++) assert.equal(await use("org_cap_paid", "email", day, false), true);
  assert.equal(await use("org_cap_paid", "email", day, false), false);
});
