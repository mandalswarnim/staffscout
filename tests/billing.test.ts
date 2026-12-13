import { test } from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { db } from "../lib/db.ts";
import { syncSubscription } from "../lib/stripe.ts";
import { access } from "../lib/billing.ts";

const sub = (over: Partial<Record<string, unknown>>) =>
  ({
    id: "sub_1",
    customer: "cus_1",
    status: "active",
    metadata: {},
    items: { data: [{ current_period_end: Math.floor(Date.parse("2027-02-01T00:00:00Z") / 1000) }] },
    ...over,
  }) as unknown as Stripe.Subscription;

test("a Stripe subscription is copied onto its agency, found by metadata or customer", async () => {
  await db().ensureOrg("org_bill", "Billing Agency");
  await syncSubscription(sub({ metadata: { org_id: "org_bill" } }));
  let org = (await db().getOrg("org_bill"))!;
  assert.equal(org.stripeCustomerId, "cus_1");
  assert.equal(org.subStatus, "active");
  assert.equal(org.periodEnd, "2027-02-01T00:00:00.000Z");
  assert.equal(access(org).state, "active");

  // Later events may carry no metadata: the customer id finds the agency.
  await syncSubscription(sub({ status: "canceled" }));
  org = (await db().getOrg("org_bill"))!;
  assert.equal(org.subStatus, "canceled");
});

test("an unknown customer changes nothing", async () => {
  await syncSubscription(sub({ customer: "cus_unknown", id: "sub_x" }));
  assert.equal(await db().orgByCustomer("cus_unknown"), null);
});

test("deleting an agency removes its data and its members' iMessage links", async () => {
  const store = db();
  await store.ensureOrg("org_gone", "Gone");
  await store.upsertMember("user_gone", "org_gone", "org:admin");
  const code = await store.createLinkCode("user_gone", "org_gone");
  await store.consumeLinkCode(code, "u_gonehash");
  await store.saveLead("org_gone", { id: "v", company: "V", location: "London", roles: [], adCount: 1, newestAd: "", sector: "hotel", score: 50, why: "", status: "new" });
  await store.deleteOrg("org_gone");
  assert.equal(await store.getOrg("org_gone"), null);
  assert.deepEqual(await store.pipeline("org_gone"), []);
  assert.equal(await store.memberByHandle("u_gonehash"), null);
});
