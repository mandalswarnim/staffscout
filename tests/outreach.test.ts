import { test } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../lib/brain.ts";
import { fitsRole, normaliseRole } from "../lib/jobs.ts";
import { toLeads } from "../lib/score.ts";
import { domainGuesses, extract } from "../lib/contacts.ts";
import { db } from "../lib/db.ts";
import { ctx } from "./helpers.ts";
import { sendEmail } from "../lib/email.ts";
import { PLAN } from "../app/_landing/plan.ts";

process.env.CONTACT_LOOKUP = "off";
const ad = (id: string, company: string, title = "Chef") => ({
  id, company, title, location: "London", created: new Date().toISOString(),
});

test("security search ignores office IT roles", () => {
  assert.equal(fitsRole("Door Supervisor (SIA)", "security"), true);
  assert.equal(fitsRole("Chief Information Security Officer", "security"), false);
  assert.equal(fitsRole("Asia Sales Manager", "security"), false);
});

test("competitors are dropped, chain brands merged and ranked lower", () => {
  const leads = toLeads([
    ad("1", "Kingdom Security"), ad("2", "Premier Inn"), ad("3", "Hub by Premier Inn"), ad("4", "Olive Kitchen"),
  ]);
  assert.deepEqual(leads.map((l) => l.company), ["Olive Kitchen", "Premier Inn"]);
});

test("contacts: only the venue's own domain, preferred mailbox first", () => {
  const html = '<a href="tel:+44 20 7946 0000">x</a> info@olive.co.uk hr@olive.co.uk hr@other.com';
  const found = extract(html, "www.olive.co.uk");
  assert.equal(found.email, "hr@olive.co.uk");
  assert.equal(found.phone, "+44 20 7946 0000");
  assert.ok(domainGuesses("The Olive Group Ltd").includes("olive.co.uk"));
});

test("email: test mode goes to the agency inbox, live mode to the venue, blocked addresses never", async (t) => {
  process.env.RESEND_API_KEY = "re_test";
  delete process.env.OUTREACH_TEST_MODE;
  const sent: any[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response("{}");
  });

  const u = await ctx("user_mail", "org_mail", { replyTo: "owner@agency.co.uk", outreachLive: false });
  await handle(u, "chefs");
  assert.match(await handle(u, "call 1"), /couldn't find a number/);
  assert.match(await handle(u, "edit 1 shorter"), /New draft/);
  assert.match(await handle(u, "email 1"), /Test mode/);
  assert.deepEqual(sent[0].to, ["owner@agency.co.uk"]);
  assert.equal(sent[0].reply_to, "owner@agency.co.uk");
  assert.match(sent[0].from, /^Alex at Test Agency </);
  assert.match(sent[0].text, /reply "unsubscribe"/);
  assert.match(await handle(u, "pipeline"), /contacted/);

  // Live: the venue gets it, unless it has opted out.
  await db().updateProfile("org_mail", { outreachLive: true });
  const live = await ctx("user_mail", "org_mail");
  const lead = (await db().pipeline("org_mail"))[0];
  await db().saveLead("org_mail", { ...lead, contact: { email: "gm@venue.co.uk" } });
  await handle(live, "chefs");
  // Not confirmed as a limited company: the sender is reminded about consent (PECR).
  assert.match(await handle(live, "email 1"), /Sent to gm@venue.co.uk[\s\S]*need their consent/);
  assert.deepEqual(sent[1].to, ["gm@venue.co.uk"]);
  assert.match(await handle(live, "block gm@venue.co.uk"), /won't email/);
  assert.match(await handle(live, "email 1"), /asked not to be emailed/);
  assert.equal(sent.length, 2);
});

test("kitchen porters and commis waiters are not treated as chefs", () => {
  assert.equal(normaliseRole("hotels hiring kitchen porters"), "porter");
  assert.equal(normaliseRole("KPs in Soho"), "porter");
  assert.equal(normaliseRole("Commis Waiter"), "waiter");
  assert.equal(normaliseRole("Commis Chef"), "chef");
  assert.equal(normaliseRole("hotels hiring chefs"), "chef");
});

test("a kitchen porter request searches for porters and drops chef ads", async (t) => {
  process.env.ADZUNA_APP_ID = "test";
  process.env.ADZUNA_APP_KEY = "test";
  const searched: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    searched.push(new URL(url).searchParams.get("what")!);
    const ad = (id: string, title: string, company: string) => ({
      id, title, company: { display_name: company }, created: new Date().toISOString(),
    });
    return Response.json({ results: [ad("1", "Kitchen Porter", "Olive Hotel"), ad("2", "Sous Chef", "Elm Hotel")] });
  });
  const reply = await handle(await ctx("user_porter"), "hotels hiring kitchen porters");
  delete process.env.ADZUNA_APP_ID;
  delete process.env.ADZUNA_APP_KEY;
  assert.deepEqual(searched, ["kitchen porter hotel", "kitchen porter"]);
  assert.match(reply, /hiring kitchen porters/);
  assert.doesNotMatch(reply, /Elm Hotel|Sous Chef/);
});

test("a new agency: 14-day trial, emails go to venues, but never without its own inbox for replies", async (t) => {
  process.env.RESEND_API_KEY = "re_test";
  delete process.env.OUTREACH_TEST_MODE;
  const sent: any[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response("{}");
  });
  const org = await db().ensureOrg("org_fresh", "Fresh Agency");
  assert.equal(org.outreachLive, true);
  const days = (Date.parse(org.trialEndsAt) - Date.now()) / 86_400_000;
  assert.ok(days > 13.9 && days <= 14, `trial is ${days} days`);
  assert.equal(PLAN.trialDays, 14);

  const mail = { subject: "Hi", text: "Hello" };
  const noInbox = await sendEmail("gm@venue.co.uk", mail, { ...org, replyTo: "" });
  assert.equal(noInbox.ok, false);
  assert.equal(sent.length, 0);

  assert.deepEqual(await sendEmail("gm@venue.co.uk", mail, { ...org, replyTo: "owner@fresh.co.uk" }), { ok: true });
  assert.deepEqual(sent[0].to, ["gm@venue.co.uk"]);
  assert.equal(sent[0].reply_to, "owner@fresh.co.uk");
  assert.equal(sent[0].subject, "Hi");
});

test("outreach retries carry the webhook's stable idempotency key", async (t) => {
  process.env.RESEND_API_KEY = "stub";
  const keys: (string | null)[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    keys.push(new Headers(init.headers).get("Idempotency-Key"));
    return Response.json({});
  });
  const org = { name: "Agency", senderName: "Sam", replyTo: "sam@example.test", outreachLive: true };
  for (let i = 0; i < 2; i++) {
    await sendEmail("venue@example.test", { subject: "Hi", text: "Hello" }, org, undefined, "event-1");
  }
  assert.deepEqual(keys, ["event-1", "event-1"]);
});
