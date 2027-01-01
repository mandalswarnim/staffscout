import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { billingView } from "../lib/billing-view.ts";
import { access, blockedMessage } from "../lib/billing.ts";
import { db } from "../lib/db.ts";
import { cap, overLimitMessage } from "../lib/limits.ts";
import { newAgency } from "../lib/new-agency.ts";
import { hashUser } from "../lib/privacy.ts";
import { checkoutUrl, stripe, syncSubscription } from "../lib/stripe.ts";

// A new agency adds a card to start its free trial: one per person and per card.
const ENV = { SUBSCRIPTIONS_OPEN: "true", STRIPE_PRICE_STARTER: "price_29", STRIPE_PRICE_ID: "price_49", STRIPE_SECRET_KEY: "sk_test_stub" };
beforeEach(() => { Object.assign(process.env, ENV); });
after(() => { for (const k of Object.keys(ENV)) delete process.env[k]; });

const org = async (id: string) => (await db().getOrg(id))!;
const start = Math.floor(Date.now() / 1000);
const trialSub = (orgId: string, userId: string, card: string | null, over: object = {}) => ({
  id: `sub_${orgId}`, customer: `cus_${orgId}`, status: "trialing", metadata: { org_id: orgId, trial_by: hashUser(userId) },
  default_payment_method: card && { id: "pm", card: { fingerprint: card } },
  items: { data: [{ price: { id: "price_29" }, current_period_start: start, current_period_end: start + 14 * 86400 }] }, ...over,
}) as never;
const view = (o: Awaited<ReturnType<typeof org>>, hadTrial = false) =>
  billingView({ org: o, isAdmin: true, used: { search: 0, draft: 0, chat: 0 }, people: 1, hadTrial });

test("a new agency can't use StaffScout until it adds a card, whether or not subscriptions are open", async () => {
  process.env.SUBSCRIPTIONS_OPEN = "false";
  await newAgency("org_early", "Early");
  process.env.SUBSCRIPTIONS_OPEN = "true";
  await newAgency("org_early", "Early");
  assert.deepEqual(access(await org("org_early")), { ok: false, state: "blocked", needsCard: true });

  await newAgency("org_new", "New");
  await newAgency("org_new", "New"); // the webhook and the first page both do this
  const o = await org("org_new");
  assert.deepEqual(access(o), { ok: false, state: "blocked", needsCard: true });
  assert.match(blockedMessage(o), /Add a card at .* to get started/);
  const v = view(o);
  assert.equal(v.badge, "Not started");
  assert.deepEqual(v.plans.map((p) => p.action?.label), ["Start free trial of Starter"]);
  assert.match(view(o, true).detail, /already had a free trial.*charged/);
  assert.equal(view(o, true).plans[0].action?.label, "Choose Starter", "never offers a free trial they won't get");
});

test("checkout gives a new person 14 days with a card, and someone who has had a trial none", async (t) => {
  const made: any[] = [];
  const api = stripe();
  t.mock.method(api.prices, "retrieve", async () => ({ active: true, currency: "gbp", unit_amount: 2900, recurring: { interval: "month", interval_count: 1, usage_type: "licensed" } }));
  t.mock.method(api.customers, "create", async () => ({ id: "cus_checkout" }));
  t.mock.method(api.subscriptions, "list", async () => ({ data: [] }));
  t.mock.method(api.checkout.sessions, "list", () => []);
  t.mock.method(api.checkout.sessions, "create", async (p: object) => { made.push(p); return { status: "open", url: "https://checkout.example", expires_at: start + 3600 }; });
  await newAgency("org_buy", "Buy");
  await checkoutUrl(await org("org_buy"), undefined, "starter", "user_buy");
  assert.equal(made[0].subscription_data.trial_period_days, 14);
  assert.equal(made[0].payment_method_collection, "always");
  assert.deepEqual(made[0].allowed_payment_method_types, ["card"]);
  assert.equal(made[0].subscription_data.metadata.trial_by, hashUser("user_buy"));

  await db().claimTrial("org_elsewhere", hashUser("user_buy"));
  await checkoutUrl(await org("org_buy"), undefined, "starter", "user_buy");
  assert.deepEqual(made[1].subscription_data, { metadata: { org_id: "org_buy" } }, "pays from today");
});

test("a new login with the same card gets no second trial, and is not charged", async (t) => {
  const cancelled: string[] = [];
  t.mock.method(stripe().subscriptions, "cancel", async (id: string) => {
    cancelled.push(id);
    return trialSub(id.slice(4), "x", null, { status: "canceled" });
  });
  await newAgency("org_a", "A");
  await syncSubscription(trialSub("org_a", "user_a", "fp_same"));
  await syncSubscription(trialSub("org_a", "user_a", "fp_same")); // Stripe sends several events
  assert.equal(access(await org("org_a")).ok, true);

  await newAgency("org_b", "B");
  await syncSubscription(trialSub("org_b", "user_b", "fp_same"));
  assert.deepEqual(cancelled, ["sub_org_b"]);
  const b = await org("org_b");
  assert.equal(access(b).ok, false);
  assert.match(view(b).detail, /already had one\. Nothing was charged/);
  assert.equal(view(b).plans[0].action?.label, "Choose Starter", "they can still pay");

  await newAgency("org_a2", "A2");
  await syncSubscription(trialSub("org_a2", "user_a", "fp_other"));
  assert.deepEqual(cancelled, ["sub_org_b", "sub_org_a2"], "nor does the same person with another card");

  await newAgency("org_c", "C");
  await syncSubscription(trialSub("org_c", "user_c", "fp_c"));
  assert.equal(access(await org("org_c")).ok, true, "a new person with a new card does");
  await syncSubscription(trialSub("org_c", "user_c", "fp_same"));
  assert.equal(access(await org("org_c")).ok, true, "changing card later never stops a running trial");
  assert.equal(cancelled.length, 2);
});

test("a repeat trial Stripe has already cancelled is recorded, and one it won't cancel is retried", async (t) => {
  t.mock.method(stripe().subscriptions, "cancel", async () => { throw new Error("No such subscription"); });
  let status = "canceled";
  t.mock.method(stripe().subscriptions, "retrieve", async () => trialSub("org_d", "user_d", null, { status }));
  await db().claimTrial("org_other", hashUser("user_d"));
  await newAgency("org_d", "D");
  status = "trialing";
  await assert.rejects(syncSubscription(trialSub("org_d", "user_d", "fp_d")), /not cancelled/);
  assert.equal(access(await org("org_d")).ok, false);
  status = "canceled";
  await syncSubscription(trialSub("org_d", "user_d", "fp_d"));
  assert.equal((await org("org_d")).subStatus, "canceled");
});

test("if Stripe can't say which card it is, a real customer still gets in", async (t) => {
  t.mock.method(stripe().paymentMethods, "retrieve", async () => { throw new Error("no permission"); });
  await newAgency("org_e", "E");
  await syncSubscription(trialSub("org_e", "user_e", null, { default_payment_method: "pm_1" }));
  assert.equal(access(await org("org_e")).ok, true);
});

test("a trial with a card has the trial's limits until the first payment", () => {
  assert.equal(cap("draft", { subStatus: "trialing" }), cap("draft", {}));
  assert.ok(cap("draft", { subStatus: "active" }) > cap("draft", { subStatus: "trialing" }));
  assert.match(overLimitMessage("draft", { subStatus: "trialing" }), /trial drafts.*first payment/);
});

test("a card Stripe couldn't name at first is noted later, without stopping that trial", async (t) => {
  const broken = t.mock.method(stripe().paymentMethods, "retrieve", async () => { throw new Error("try later"); });
  await newAgency("org_f", "F");
  await syncSubscription(trialSub("org_f", "user_f", null, { default_payment_method: "pm_1" }));
  broken.mock.restore();
  await syncSubscription(trialSub("org_f", "user_f", "fp_late"));
  assert.equal(access(await org("org_f")).ok, true);

  t.mock.method(stripe().subscriptions, "cancel", async () => trialSub("org_g", "user_g", null, { status: "canceled" }));
  await newAgency("org_g", "G");
  await syncSubscription(trialSub("org_g", "user_g", "fp_late"));
  assert.equal(access(await org("org_g")).ok, false, "the same card gets no second trial");
});

test("the grace week is given once per failed payment, not again each month it stays unpaid", async () => {
  const month = (days: number, status: string) => trialSub("org_h", "user_h", "fp_h", {
    status, items: { data: [{ price: { id: "price_29" }, current_period_start: start + days * 86400, current_period_end: start + (days + 30) * 86400 }] },
  });
  await newAgency("org_h", "H");
  const at = async (days: number) => access(await org("org_h"), (start + days * 86400) * 1000).ok;
  await syncSubscription(month(0, "past_due"));
  assert.equal(await at(3), true);
  await syncSubscription(month(30, "past_due"));
  assert.equal(await at(31), false, "a new unpaid month opens nothing");
  await syncSubscription(month(30, "active"));
  await syncSubscription(month(60, "past_due"));
  assert.equal(await at(62), true, "once they have paid, a later failure gets its own week");
});
