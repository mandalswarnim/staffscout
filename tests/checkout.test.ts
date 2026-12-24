import assert from "node:assert/strict";
import test from "node:test";
import { checkoutUrl, currentSubscription, NotForSale, NotReady, stripe } from "../lib/stripe.ts";
import { ctx } from "./helpers.ts";

test("admins share a checkout until Stripe confirms expiry or cancellation", async (t) => {
  process.env.STRIPE_SECRET_KEY = "sk_test_stub";
  process.env.STRIPE_PRICE_STARTER = "price_test";
  t.after(() => {
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_PRICE_STARTER;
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
  t.mock.method(api.checkout.sessions, "list", ({ customer }: { customer: string }) => {
    assert.equal(customer, org.stripeCustomerId);
    return history;
  });
  t.mock.method(api.subscriptions, "list", async () => ({ data: [] }));
  t.mock.method(api.checkout.sessions, "create", async (_params: unknown, opts: { idempotencyKey: string }) => {
    keys.push(opts.idempotencyKey);
    return open;
  });
  await Promise.all([checkoutUrl(org), checkoutUrl(org)]);
  assert.deepEqual(keys, ["checkout-org_checkout-first", "checkout-org_checkout-first"]);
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
