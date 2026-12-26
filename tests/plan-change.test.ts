import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { subscriptionsOpen } from "../lib/billing.ts";
import { db } from "../lib/db.ts";
import { inviteSeats, nextPlanOf, priceOf } from "../lib/plans.ts";
import { CannotChange, changePlan, checkoutUrl, NotForSale, portalUrl, stripe, syncSubscription, TooManyPeople } from "../lib/stripe.ts";
import { ctx } from "./helpers.ts";

const ENV = {
  STRIPE_SECRET_KEY: "sk_test_stub", STRIPE_PRICE_STARTER: "price_29", STRIPE_PRICE_ID: "price_49,price_49_old",
  STRIPE_PORTAL_CONFIGURATION: "bpc_main", STRIPE_PORTAL_SWITCH_CONFIGURATION: "bpc_switch", SUBSCRIPTIONS_OPEN: "true",
};
const START = Date.parse("2027-01-01T00:00:00Z") / 1000;
const END = Date.parse("2027-02-01T00:00:00Z") / 1000;
const ENDS = "2027-02-01T00:00:00.000Z";

/** An agency subscribed at `price`, with Stripe stubbed around one subscription. */
async function subscribed(t: TestContext, id: string, price: string, over: Record<string, unknown> = {}) {
  Object.assign(process.env, ENV);
  t.after(() => { for (const k of [...Object.keys(ENV), "BILLING_TEST_ORGS", "CLERK_SECRET_KEY"]) delete process.env[k]; });
  await ctx("admin", id);
  const sub: any = {
    id: `sub_${id}`, customer: `cus_${id}`, status: "active", metadata: { org_id: id }, schedule: null, cancel_at: null, cancel_at_period_end: false,
    items: { data: [{ id: "si_1", price: { id: price }, current_period_start: START, current_period_end: END }] }, ...over,
  };
  const api = stripe();
  const portal: any[] = [];
  const released: string[] = [];
  t.mock.method(api.subscriptions, "retrieve", async () => structuredClone(sub));
  t.mock.method(api.prices, "retrieve", async (p: string) => ({
    active: true, currency: "gbp", unit_amount: p === "price_29" ? 2900 : 4900, recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
  }));
  t.mock.method(api.billingPortal.sessions, "create", async (p: unknown) => { portal.push(p); return { url: "https://billing.example" }; });
  t.mock.method(api.subscriptionSchedules, "release", async (s: string) => { released.push(s); sub.schedule = null; return {}; });
  const read = t.mock.method(api.subscriptionSchedules, "retrieve", async () => ({
    current_phase: { start_date: START, end_date: END },
    phases: [{ start_date: START, items: [{ price }] }, { start_date: END, items: [{ price: "price_29" }] }],
  }));
  await syncSubscription(sub);
  return { org: async () => (await db().getOrg(id))!, sub, portal, released, read };
}

// Clerk's client keeps the fetch it finds when it loads, so there is one stub for the whole file.
let clerk = { members: 1, invited: 0, limits: [] as number[] };
globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  assert.match(url, /^https:\/\/api\.clerk\./, "only Clerk is called");
  if (init?.method === "PATCH") clerk.limits.push(JSON.parse(String(init.body)).max_allowed_memberships);
  return Response.json(url.includes("/invitations")
    ? { data: [], total_count: clerk.invited }
    : { object: "organization", id: "org", members_count: clerk.members, max_allowed_memberships: 99 });
};
/** Clerk answering with this many members and unanswered invitations. Returns the people limits set. */
function people(members: number, invited = 0) {
  process.env.CLERK_SECRET_KEY = "sk_test_clerk";
  clerk = { members, invited, limits: [] };
  return clerk.limits;
}

test("upgrading asks Stripe to confirm the £49 price on their own subscription", async (t) => {
  const s = await subscribed(t, "org_up", "price_29");
  assert.equal(await changePlan(await s.org(), "team"), "https://billing.example");
  const [p] = s.portal;
  assert.equal(p.configuration, "bpc_switch");
  assert.equal(p.customer, "cus_org_up");
  assert.deepEqual(p.flow_data.subscription_update_confirm, { subscription: "sub_org_up", items: [{ id: "si_1", price: "price_49", quantity: 1 }] });
});

test("no plan change is offered while subscriptions are closed, but cancelling and cards still work", async (t) => {
  const s = await subscribed(t, "org_shut", "price_49");
  process.env.SUBSCRIPTIONS_OPEN = "false";
  await assert.rejects(changePlan(await s.org(), "starter"), NotForSale);
  assert.equal(s.portal.length, 0);
  await portalUrl(await s.org(), "cancel");
  await portalUrl(await s.org(), "card");
  await portalUrl(await s.org());
  assert.deepEqual(s.portal.map((p) => p.flow_data?.type), ["subscription_cancel", "payment_method_update", undefined]);
  assert.ok(s.portal.every((p) => p.configuration === "bpc_main"), "never the one that can change plans");
});

test("our own agency can subscribe before everyone else", (t) => {
  t.after(() => { delete process.env.STRIPE_PRICE_STARTER; delete process.env.BILLING_TEST_ORGS; });
  process.env.STRIPE_PRICE_STARTER = "price_29";
  process.env.BILLING_TEST_ORGS = "org_ours, org_ours_2";
  assert.equal(subscriptionsOpen({ id: "org_ours_2" }), true);
  assert.equal(subscriptionsOpen({ id: "org_our" }), false);
  assert.equal(subscriptionsOpen({ id: "" }), false);
  assert.equal(subscriptionsOpen(), false, "the public site still says closed");
});

test("a smaller plan is refused until the agency fits it, counting unanswered invitations", async (t) => {
  const s = await subscribed(t, "org_down", "price_49");
  people(1, 1);
  await assert.rejects(changePlan(await s.org(), "starter"), TooManyPeople);
  assert.equal(s.portal.length, 0);
  people(1);
  assert.ok(await changePlan(await s.org(), "starter"));
});

test("leaving Team and coming back on Starter can't keep five people either", async (t) => {
  const s = await subscribed(t, "org_back", "price_49", { status: "canceled" });
  people(5);
  await assert.rejects(checkoutUrl(await s.org(), undefined, "starter"), TooManyPeople);
});

test("a booked move is saved, stops new invitations, and can be undone while closed", async (t) => {
  const s = await subscribed(t, "org_book", "price_49");
  assert.equal(inviteSeats(await s.org()), 5);
  const limits = people(1);
  s.sub.schedule = "sub_sched_1";
  await syncSubscription(structuredClone(s.sub));
  assert.equal(nextPlanOf(await s.org()), "starter");
  assert.equal(inviteSeats(await s.org()), 1);
  assert.deepEqual(limits, [1]);
  await assert.rejects(changePlan(await s.org(), "starter"), CannotChange);
  process.env.SUBSCRIPTIONS_OPEN = "false";
  assert.equal(await changePlan(await s.org(), "team"), null);
  assert.deepEqual(s.released, ["sub_sched_1"]);
  assert.equal(nextPlanOf(await s.org()), null);
  assert.deepEqual(limits, [1, 5]);
});

test("a booked move that can't be read never holds up the rest of the billing state", async (t) => {
  const s = await subscribed(t, "org_perm", "price_49");
  s.sub.schedule = "sub_sched_1";
  await syncSubscription(structuredClone(s.sub));
  s.read.mock.mockImplementation(async () => { throw new Error("no permission"); });
  t.mock.method(console, "error", () => {});
  await syncSubscription({ ...structuredClone(s.sub), status: "past_due" });
  assert.equal((await s.org()).subStatus, "past_due");
  assert.equal((await s.org()).nextPriceId, "price_29", "kept as it was");
});

test("a cancellation is saved however Stripe records it, and cleared when undone or over", async (t) => {
  const s = await subscribed(t, "org_end", "price_29", { cancel_at_period_end: true });
  assert.equal((await s.org()).endsAt, ENDS);
  await assert.rejects(changePlan(await s.org(), "team"), CannotChange);
  await portalUrl(await s.org(), "cancel");
  assert.equal(s.portal[0].flow_data, undefined, "already cancelled: Stripe's page, where it can be undone");
  await syncSubscription({ ...s.sub, cancel_at_period_end: false });
  assert.equal((await s.org()).endsAt, undefined);
  await syncSubscription({ ...s.sub, cancel_at_period_end: false, cancel_at: END });
  assert.equal((await s.org()).endsAt, ENDS);
  await syncSubscription({ ...s.sub, cancel_at: END, status: "canceled" });
  assert.equal((await s.org()).endsAt, undefined);
});

test("a failed payment, an unknown price or another agency's subscription is never changed", async (t) => {
  const s = await subscribed(t, "org_odd", "price_29", { status: "past_due" });
  await assert.rejects(changePlan(await s.org(), "team"), CannotChange);
  s.sub.status = "active";
  s.sub.items.data[0].price.id = "price_unknown";
  await assert.rejects(changePlan(await s.org(), "team"), CannotChange);
  s.sub.customer = "cus_other";
  await assert.rejects(changePlan(await s.org(), "team"), /is not agency/);
  assert.equal(s.portal.length, 0);
});

test("a plan is sold at its first price; earlier ones only identify it", (t) => {
  t.after(() => { delete process.env.STRIPE_PRICE_ID; });
  process.env.STRIPE_PRICE_ID = "price_49,price_49_old";
  assert.equal(priceOf("team"), "price_49");
  assert.equal(priceOf("starter"), null);
});
