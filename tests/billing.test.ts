import { test } from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { db } from "../lib/db.ts";
import { NotReady, invoiceSubscriptionId, syncSubscription } from "../lib/stripe.ts";
import { access } from "../lib/billing.ts";

const sub = (over: Partial<Record<string, unknown>>) =>
  ({
    id: "sub_1",
    customer: "cus_1",
    status: "active",
    metadata: {},
    items: {
      data: [
        {
          current_period_start: Math.floor(Date.parse("2027-01-01T00:00:00Z") / 1000),
          current_period_end: Math.floor(Date.parse("2027-02-01T00:00:00Z") / 1000),
        },
      ],
    },
    ...over,
  }) as unknown as Stripe.Subscription;

test("a Stripe subscription is copied onto its agency, found by metadata or customer", async () => {
  await db().ensureOrg("org_bill", "Billing Agency");
  await syncSubscription(sub({ metadata: { org_id: "org_bill" } }));
  let org = (await db().getOrg("org_bill"))!;
  assert.equal(org.stripeCustomerId, "cus_1");
  assert.equal(org.subStatus, "active");
  assert.equal(org.periodStart, "2027-01-01T00:00:00.000Z");
  assert.equal(org.periodEnd, "2027-02-01T00:00:00.000Z");
  assert.equal(access(org).state, "active");

  // Later events may carry no metadata: the customer id finds the agency.
  await syncSubscription(sub({ status: "canceled" }));
  org = (await db().getOrg("org_bill"))!;
  assert.equal(org.subStatus, "canceled");
});

test("an unknown customer is not ready yet, so Stripe retries", async () => {
  await assert.rejects(syncSubscription(sub({ customer: "cus_unknown", id: "sub_x" })), NotReady);
  assert.equal(await db().orgByCustomer("cus_unknown"), null);
});

test("a subscription for a different customer than the agency's is rejected", async () => {
  await db().ensureOrg("org_mismatch", "Mismatch");
  await db().setBilling("org_mismatch", { customerId: "cus_right" });
  await assert.rejects(syncSubscription(sub({ customer: "cus_wrong", metadata: { org_id: "org_mismatch" } })), /is for cus_wrong/);
  assert.equal((await db().getOrg("org_mismatch"))?.subStatus, undefined);
});

test("the subscription id is read from an invoice in old and new API shapes", () => {
  assert.equal(invoiceSubscriptionId({ parent: { subscription_details: { subscription: "sub_new" } } } as any), "sub_new");
  assert.equal(invoiceSubscriptionId({ parent: null, subscription: "sub_old" } as any), "sub_old");
  assert.equal(invoiceSubscriptionId({ parent: null } as any), null);
});

test("deleting an agency removes its data", async () => {
  const store = db();
  await store.ensureOrg("org_gone", "Gone");
  await store.upsertMember("user_gone", "org_gone", "org:admin");
  await store.saveLead("org_gone", { id: "v", company: "V", location: "London", roles: [], adCount: 1, newestAd: "", sector: "hotel", score: 50, why: "", status: "new" });
  await store.deleteOrg("org_gone");
  assert.equal(await store.getOrg("org_gone"), null);
  assert.deepEqual(await store.pipeline("org_gone"), []);
});

test("a late event about a replaced subscription changes nothing; the price is kept with the status", async () => {
  await db().ensureOrg("org_late", "Late");
  const items = { data: [{ price: { id: "price_x" } }] };
  await syncSubscription(sub({ id: "sub_new", customer: "cus_late", metadata: { org_id: "org_late" }, items }));
  assert.equal((await db().getOrg("org_late"))?.priceId, "price_x");
  await syncSubscription(sub({ id: "sub_old", customer: "cus_late", status: "canceled", metadata: { org_id: "org_late" } }));
  const org = (await db().getOrg("org_late"))!;
  assert.equal(org.subStatus, "active");
  assert.equal(org.stripeSubscriptionId, "sub_new");
});
