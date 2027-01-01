import assert from "node:assert/strict";
import test, { beforeEach, after } from "node:test";
import { billingView, type Action } from "../lib/billing-view.ts";
import { blockedMessage } from "../lib/billing.ts";
import type { Org } from "../lib/types.ts";

const NOW = Date.parse("2027-01-10T12:00:00Z");
const ENV = { SUBSCRIPTIONS_OPEN: "true", STRIPE_PRICE_STARTER: "price_29", STRIPE_PRICE_ID: "price_49", STRIPE_PORTAL_SWITCH_CONFIGURATION: "bpc_switch" };
beforeEach(() => { Object.assign(process.env, ENV); });
after(() => { for (const k of Object.keys(ENV)) delete process.env[k]; });

const ORG = { id: "org_v", name: "V", senderName: "", pitch: "", proof: "", replyTo: "", trialEndsAt: "2027-01-20T12:00:00.000Z" } as Org;
const PAID = { ...ORG, trialEndsAt: "2026-12-01T00:00:00.000Z", stripeCustomerId: "cus", stripeSubscriptionId: "sub", subStatus: "active", priceId: "price_29", periodStart: "2027-01-05T12:00:00.000Z", periodEnd: "2027-02-05T12:00:00.000Z" } as Org;
const view = (org: Org, over: Partial<Parameters<typeof billingView>[0]> = {}) =>
  billingView({ org, isAdmin: true, used: { search: 12, draft: 100, chat: 0 }, people: 1, now: NOW, ...over });
const labels = (v: ReturnType<typeof view>) => v.plans.map((p) => p.action?.label ?? p.note ?? "current");
const posts = (a?: Action) => a && [a.to, ...(a.field ?? [])];

test("days left from before a card was needed: add a card to carry on, and the trial keeps its end date", () => {
  for (const hadTrial of [false, true]) { // a trial of their own that is still running is never "already had"
    const v = view(ORG, { hadTrial });
    assert.deepEqual([v.state, v.badge], ["none", "Needs a card"]);
    assert.match(v.detail, /add a card to carry on.*Nothing is charged today.*20 January 2027/);
    assert.deepEqual(labels(v), ["Start free trial of Starter", "Start free trial of Team"]);
  }
  const v = view(ORG);
  assert.deepEqual(posts(v.plans[1].action), ["checkout", "plan", "team"]);
  assert.deepEqual(v.meters.map((m) => [m.label, m.used, m.limit]), [["Searches", 12, 500], ["Drafts", 100, 100], ["Chat messages", 0, 150], ["People", 1, 1]]);
  assert.equal(v.resets, "1 February 2027");
  assert.deepEqual([v.manage, v.cancel], [undefined, undefined], "nothing to cancel or pay");
});

test("too close to the end to keep it, someone who has had their trial is told the first month is charged", () => {
  const v = view({ ...ORG, trialEndsAt: "2027-01-11T12:00:00.000Z" }, { hadTrial: true });
  assert.match(v.detail, /first month starts, and is charged/);
  assert.deepEqual(labels(v), ["Choose Starter", "Choose Team"]);
});

test("Team is hidden until people can move to and from it, except from an agency already on it", () => {
  delete process.env.STRIPE_PORTAL_SWITCH_CONFIGURATION;
  const shown = (org: Org) => view(org).plans.map((p) => p.plan);
  assert.deepEqual(shown(ORG), ["starter"]);
  assert.deepEqual(shown(PAID), ["starter"]);
  assert.deepEqual(shown({ ...PAID, priceId: "price_49" }), ["starter", "team"]);
});

test("while billing is closed nothing can be bought, but a subscriber can still cancel and change card", () => {
  process.env.SUBSCRIPTIONS_OPEN = "false";
  assert.deepEqual(labels(view(ORG)), ["Not open yet", "Not open yet"]);
  assert.match(view(ORG).detail, /aren’t open yet/);
  const v = view(PAID);
  assert.deepEqual(labels(v), ["current", "Not open yet"]);
  assert.deepEqual(posts(v.cancel), ["portal", "step", "cancel"]);
  assert.deepEqual(posts(v.manage), ["portal"]);
  process.env.BILLING_TEST_ORGS = "org_v";
  assert.deepEqual(labels(view(ORG)), ["Start free trial of Starter", "Start free trial of Team"], "our own agency can");
  delete process.env.BILLING_TEST_ORGS;
});

test("a subscriber sees the next payment and one change to make", () => {
  const v = view(PAID);
  assert.deepEqual([v.title, v.price, v.state], ["Starter", 29, "active"]);
  assert.match(v.detail, /next payment is on 5 February 2027/);
  assert.deepEqual(posts(v.plans[1].action), ["plan", "plan", "team"]);
  assert.deepEqual(labels(v), ["current", "Upgrade to Team"]);
  assert.deepEqual(labels(view({ ...PAID, priceId: "price_49" })), ["Move to Starter", "current"]);
  assert.match(view({ ...PAID, subStatus: "trialing" }).detail, /first payment is on/);
  delete process.env.STRIPE_PORTAL_SWITCH_CONFIGURATION;
  assert.deepEqual(labels(v), ["current", "Upgrade to Team"]);
  assert.deepEqual(labels(view(PAID)), ["current"], "no button that would only fail");
});

test("a smaller plan says who has to leave first, when the count is known", () => {
  const team = { ...PAID, priceId: "price_49" };
  const [starter] = view(team, { people: 3 }).plans;
  assert.equal(starter.action, undefined);
  assert.match(starter.note!, /3 people.*Remove 2/);
  assert.equal(starter.team, true);
  const unknown = view(team, { people: null });
  assert.ok(unknown.plans[0].action, "the route checks again");
  assert.ok(!unknown.meters.some((m) => m.label === "People"));
});

test("cancelled, moving and failed each offer the one thing that settles them", () => {
  const ending = view({ ...PAID, endsAt: "2027-02-05T12:00:00.000Z" });
  assert.equal(ending.main?.label, "Keep my plan");
  assert.match(ending.detail, /until 5 February 2027.*won’t be charged again/);
  assert.equal(ending.cancel, undefined);
  assert.ok(ending.plans.every((p) => !p.action));

  const moving = view({ ...PAID, priceId: "price_49", nextPriceId: "price_29" });
  assert.deepEqual(posts(moving.main), ["plan", "plan", "team"]);
  assert.match(moving.detail, /Starter, £29 a month, on 5 February 2027/);
  assert.deepEqual(labels(moving), ["Starts on 5 February 2027", "current"]);

  const grace = view({ ...PAID, subStatus: "past_due" });
  assert.deepEqual(posts(grace.main), ["portal", "step", "card"]);
  assert.match(grace.detail, /within 2 days/);
  assert.match(view({ ...PAID, subStatus: "past_due", periodStart: "2026-12-20T12:00:00.000Z" }).detail, /is paused/);
});

test("after a trial or a plan ends, coming back is one tap", () => {
  const old = "2026-12-01T00:00:00.000Z";
  assert.match(view({ ...ORG, trialEndsAt: old }).detail, /free trial has ended/);
  const gone = view({ ...PAID, subStatus: "canceled" });
  assert.match(gone.detail, /Your plan has ended/);
  assert.deepEqual(posts(gone.plans[0].action), ["checkout", "plan", "starter"]);
  assert.ok(gone.manage, "old invoices stay within reach");
  assert.match(blockedMessage({ ...ORG, trialEndsAt: old }), /\/settings\/billing/);
});

test("an unknown price is never quoted or changed", () => {
  const v = view({ ...PAID, priceId: "price_mystery" });
  assert.deepEqual([v.title, v.price], ["Your plan", undefined]);
  assert.ok(v.plans.every((p) => !p.current && !p.action));
});
