import assert from "node:assert/strict";
import test from "node:test";
import { blockedMessage } from "../lib/billing.ts";
import { overLimitMessage } from "../lib/limits.ts";
import { checkoutUrl, currentSubscription, isPlanPrice, NotForSale, NotReady, stripe } from "../lib/stripe.ts";
import { ctx, lapsed } from "./helpers.ts";

const P29 = { active: true, currency: "gbp", unit_amount: 2900, recurring: { interval: "month", interval_count: 1, usage_type: "licensed" } };

test("only an active price of exactly £29 a month counts as the plan", () => {
  const ok = (p: object) => isPlanPrice({ ...P29, ...p } as never);
  assert.equal(ok({}), true);
  for (const bad of [{ unit_amount: 4900 }, { unit_amount: null }, { currency: "usd" }, { active: false }, { recurring: null },
    { recurring: { ...P29.recurring, interval: "week" } }, { recurring: { ...P29.recurring, interval_count: 2 } }]) assert.equal(ok(bad), false);
});

test("admins share a checkout until Stripe confirms expiry or cancellation", async (t) => {
  process.env.STRIPE_SECRET_KEY = "sk_test_stub";
  process.env.STRIPE_PRICE_STARTER = "price_test";
  process.env.STRIPE_PRICE_ID = "price_49"; // the earlier plan, still set in production
  process.env.SUBSCRIPTIONS_OPEN = "true";
  t.after(() => {
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_PRICE_STARTER;
    delete process.env.STRIPE_PRICE_ID;
    delete process.env.SUBSCRIPTIONS_OPEN;
  });
  const { org } = await ctx("admin", "org_checkout");
  org.stripeCustomerId = "cus_test";
  const api = stripe();
  const open = {
    id: "cs_test", mode: "subscription", client_reference_id: org.id, status: "open",
    expires_at: Date.now() / 1000 + 3600, url: "https://checkout.example/session", metadata: { price: "price_test" },
  };
  let history: unknown[] = [];
  const keys: string[] = [];
  const lines: unknown[] = [];
  t.mock.method(api.checkout.sessions, "list", ({ customer }: { customer: string }) => {
    assert.equal(customer, org.stripeCustomerId);
    return history;
  });
  let price: Record<string, unknown> = P29;
  const asked: string[] = [];
  t.mock.method(api.prices, "retrieve", async (id: string) => { asked.push(id); return price; });
  const expired: string[] = [];
  t.mock.method(api.checkout.sessions, "expire", async (id: string) => { expired.push(id); return { ...open, id, status: "expired" }; });
  t.mock.method(api.subscriptions, "list", async () => ({ data: [] }));
  t.mock.method(api.checkout.sessions, "create", async (params: { line_items: unknown }, opts: { idempotencyKey: string }) => {
    keys.push(opts.idempotencyKey);
    lines.push(params.line_items);
    return open;
  });
  await Promise.all([checkoutUrl(org), checkoutUrl(org)]);
  assert.deepEqual(keys, ["checkout-org_checkout-first", "checkout-org_checkout-first"]);
  assert.deepEqual(lines[0], [{ price: "price_test", quantity: 1 }]);
  assert.deepEqual([...new Set(asked)], ["price_test"], "the earlier £49 price is never used");
  // If the price in Stripe isn't £29 a month, nothing is sold.
  price = { ...P29, unit_amount: 4900 };
  await assert.rejects(checkoutUrl(org), NotForSale);
  assert.equal(keys.length, 2);
  price = P29;
  // A checkout left open at the earlier price is closed, not reused.
  history = [{ ...open, id: "cs_old", metadata: {}, url: "https://checkout.example/49" }];
  assert.equal(await checkoutUrl(org), open.url);
  assert.deepEqual(expired, ["cs_old"]);
  keys.pop();
  history = [{ ...open, client_reference_id: "another", url: "wrong" }, open];
  assert.equal(await checkoutUrl(org), open.url);
  history = [{ ...open, expires_at: 1 }];
  await assert.rejects(checkoutUrl(org), NotReady);
  history = [{ ...open, status: "complete", subscription: null }];
  await assert.rejects(checkoutUrl(org), NotReady);
  assert.equal(keys.length, 2);
  // Started at another price: closed, and a new one opened at today's.
  const expire = t.mock.method(api.checkout.sessions, "expire", async () => ({ ...open, status: "expired" }));
  history = [{ ...open, metadata: { price: "price_old" } }];
  await checkoutUrl(org);
  assert.equal(expire.mock.callCount(), 1);
  assert.equal(keys.pop(), "checkout-org_checkout-cs_test");
  history = [{ ...open, status: "expired" }];
  await checkoutUrl(org);
  assert.equal(keys[2], "checkout-org_checkout-cs_test");
  history = [{ ...open, status: "complete", subscription: "sub_test" }];
  t.mock.method(api.subscriptions, "retrieve", async () => ({
    id: "sub_test", status: "active", customer: org.stripeCustomerId, metadata: { org_id: org.id },
  }));
  assert.equal(await checkoutUrl(org), null);
  assert.equal(keys.length, 3);
  delete process.env.STRIPE_PRICE_STARTER;
  process.env.STRIPE_PRICE_ID = "price_team";
  await assert.rejects(checkoutUrl(org), NotForSale, "never sells the earlier plan instead");
  delete process.env.STRIPE_PRICE_ID;
  for (const status of ["incomplete", "paused"] as const) assert.ok(currentSubscription([{ status }]));
});

test("new subscriptions are paused unless opened, before Stripe is touched", async (t) => {
  process.env.STRIPE_PRICE_STARTER = "price_test";
  t.after(() => { delete process.env.SUBSCRIPTIONS_OPEN; delete process.env.STRIPE_PRICE_STARTER; });
  const { org } = lapsed(await ctx("admin", "org_paused"));
  for (const value of [undefined, "", "false", "1"]) {
    if (value === undefined) delete process.env.SUBSCRIPTIONS_OPEN;
    else process.env.SUBSCRIPTIONS_OPEN = value;
    // No Stripe key is set here, so reaching Stripe at all would fail with a different error.
    await assert.rejects(checkoutUrl(org), NotForSale);
  }
  assert.match(blockedMessage(org), /can’t add a card just yet/);
  assert.doesNotMatch(overLimitMessage("draft", {}), /subscribe/i);
  // Someone who already pays is still told how to fix their card.
  assert.match(blockedMessage({ ...org, subStatus: "past_due" }), /update your card/);
  process.env.SUBSCRIPTIONS_OPEN = "true";
  assert.match(blockedMessage(org), /Subscribe or update/);
  assert.match(overLimitMessage("draft", {}), /Subscribe in Settings/);
  // Open, but with no £29 price set up: still paused, never a fall-back to £49.
  delete process.env.STRIPE_PRICE_STARTER;
  process.env.STRIPE_PRICE_ID = "price_49";
  await assert.rejects(checkoutUrl(org), NotForSale);
  delete process.env.STRIPE_PRICE_ID;
});
