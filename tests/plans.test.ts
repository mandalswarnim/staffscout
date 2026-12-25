import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db.ts";
import { PLANS, planOf, seatsOf, TRIAL_DAYS } from "../lib/plans.ts";
import { cap, overLimitMessage, use, visited } from "../lib/limits.ts";
import { composeLink, fullText, MAX_LINK } from "../lib/compose.ts";
import { supplies } from "../lib/profile.ts";
import { PLAN } from "../app/_landing/plan.ts";

const days = (iso: string) => (Date.parse(iso) - Date.now()) / 864e5;

test("the plan on sale is £29 for one person after 14 days; earlier subscribers keep theirs", (t) => {
  process.env.STRIPE_PRICE_STARTER = "price_s";
  process.env.STRIPE_PRICE_ID = "price_t";
  t.after(() => { delete process.env.STRIPE_PRICE_STARTER; delete process.env.STRIPE_PRICE_ID; });
  assert.deepEqual({ ...PLANS.starter, trialDays: TRIAL_DAYS }, { price: 29, seats: 1, trialDays: 14 });
  assert.deepEqual(PLAN, { price: 29, seats: 1, trialDays: 14 }, "the landing page shows the same");
  assert.equal(planOf({}), "starter");
  assert.equal(planOf({ subStatus: "active", priceId: "price_s" }), "starter");
  assert.equal(planOf({ subStatus: "active", priceId: "price_t" }), "team");
  assert.equal(seatsOf({ subStatus: "past_due" }), 5, "subscribed before prices were stored");
  assert.equal(seatsOf({ subStatus: "canceled", priceId: "price_t" }), 1);
});

test("a day of use is counted once per agency, and never for the demo", async () => {
  await db().ensureOrg("org_visit", "V");
  await visited("org_visit");
  await visited("org_visit");
  await visited("demo");
  assert.equal(await db().usageSince("org_visit", "visit", new Date(0)), 1);
  assert.equal(await db().usageSince("demo", "visit", new Date(0)), 0);
});

test("a new agency gets 14 days; a second agency by the same person doesn't restart the trial", async () => {
  const store = db();
  const first = await store.ensureOrg("org_trial_1", "First");
  assert.ok(days(first.trialEndsAt) > 13.9 && days(first.trialEndsAt) <= 14.001);
  await store.startTrial("org_trial_1", "u_creator");
  await store.startTrial("org_trial_1", "u_creator");
  assert.ok(days((await store.getOrg("org_trial_1"))!.trialEndsAt) > 13.9, "safe to repeat");
  await store.ensureOrg("org_trial_2", "Second");
  await store.startTrial("org_trial_2", "u_creator");
  const second = (await store.getOrg("org_trial_2"))!;
  assert.ok(days(second.trialEndsAt) <= days((await store.getOrg("org_trial_1"))!.trialEndsAt) + 0.001);
});

test("a trial has smaller monthly caps than a subscriber, and says how to get more", async (t) => {
  process.env.SUBSCRIPTIONS_OPEN = "true";
  process.env.STRIPE_PRICE_STARTER = "price_test";
  t.after(() => { delete process.env.SUBSCRIPTIONS_OPEN; delete process.env.STRIPE_PRICE_STARTER; });
  const trial = { id: "org_caps", subStatus: undefined };
  const paid = { id: "org_caps", subStatus: "active" };
  assert.ok(cap("draft", trial) < cap("draft", paid));
  for (let i = 0; i < cap("draft", trial); i++) await use(trial, "draft");
  assert.equal(await use(trial, "draft"), false);
  assert.match(overLimitMessage("draft", trial), /Subscribe in Settings/);
  assert.equal(await use(paid, "draft"), true, "subscribing lifts it at once");
});

test("the server refuses to send, whatever an old page or script asks for", async () => {
  // Signed out or not, there is no code path that sends; an old tab gets a clear answer, not a send.
  const source = await import("node:fs").then((fs) => fs.readFileSync("app/api/app/act/route.ts", "utf8"));
  assert.match(source, /410/);
  const { execSync } = await import("node:child_process");
  assert.equal(execSync("grep -rl 'api.resend.com' lib app || true").toString().trim(), "lib/notify/email.ts", "only the member's own daily email uses the email provider");
});

test("compose links carry the whole message safely, or give way to copying when too long", () => {
  const body = fullText(" Hi & hello?\nLine two ", "Best regards,\nSam", "Reply \"unsubscribe\"");
  const mail = { to: "jobs@ivy.co.uk", subject: "Cover\r\nBcc: x@evil.com", body };
  const def = composeLink("default", mail)!;
  assert.ok(def.startsWith("mailto:jobs@ivy.co.uk?subject=Cover%20Bcc"), def);
  assert.doesNotMatch(def.split("&body=")[0], /%0[AD]/i, "a line break can't add a header");
  assert.match(def, /Hi%20%26%20hello%3F%0D%0ALine%20two/);
  const gmail = new URL(composeLink("gmail", mail)!);
  assert.equal(gmail.hostname, "mail.google.com");
  assert.equal(gmail.searchParams.get("to"), "jobs@ivy.co.uk");
  assert.equal(gmail.searchParams.get("body")?.replace(/\r/g, ""), body);
  assert.equal(new URL(composeLink("outlook", mail)!).searchParams.get("subject"), "Cover Bcc: x@evil.com");
  assert.equal(composeLink("default", { ...mail, to: "a@b.co?bcc=x@evil.com" })?.includes("?bcc="), false);
  assert.equal(composeLink("default", { ...mail, body: "x".repeat(MAX_LINK) }), null);
});

test("signing up: the staff chosen become a plain sentence", () => {
  assert.equal(supplies(["SIA-licensed security", "Chefs", "Bar staff"]), "London staffing agency supplying chefs, bar staff and SIA-licensed security.");
  assert.equal(supplies(["Chefs"]), "London staffing agency supplying chefs.");
});

test("a trial extended by hand isn't cut short by a later Clerk event", async (t) => {
  const { newAgency } = await import("../lib/new-agency.ts");
  await newAgency("org_ext", "Ext", "user_ext");
  await newAgency("org_ext_2", "Ext 2", "user_ext");
  const org = await db().getOrg("org_ext");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 3 * 864e5 });
  await db().startTrial("org_ext", "someone_else"); // no effect: later than its own end
  await newAgency("org_ext", "Ext", "user_ext");
  assert.equal((await db().getOrg("org_ext"))!.trialEndsAt, org!.trialEndsAt);
});

test("nobody is told they won't be charged when Stripe would charge at once", async () => {
  const { keepsTrial } = await import("../lib/billing.ts");
  const inHours = (h: number) => ({ trialEndsAt: new Date(Date.now() + h * 3600_000).toISOString() });
  assert.equal(keepsTrial(inHours(72)), true);
  assert.equal(keepsTrial(inHours(47)), false);
});

test("an agency that reached Stripe but whose first event was lost is checked overnight", async () => {
  await db().ensureOrg("org_lost", "Lost");
  await db().setBilling("org_lost", { customerId: "cus_lost" });
  assert.ok((await db().subscribedOrgs()).some((o) => o.id === "org_lost"));
});
