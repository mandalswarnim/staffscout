import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db.ts";
import { stillMember } from "../lib/membership.ts";
import { currentSubscription } from "../lib/stripe.ts";
import { ctx } from "./helpers.ts";

process.env.CONTACT_LOOKUP = "off";

// The member row is what a notification is sent from, so it must go when the membership does.
const removals = (t: TestContext) => {
  const store = db();
  const gone: string[] = [];
  const real = store.removeMember.bind(store);
  t.mock.method(store, "removeMember", async (u: string, o: string) => (gone.push(`${u} ${o}`), real(u, o)));
  return gone;
};

test("someone removed from the agency in Clerk is removed here, even if the webhook was lost", async (t) => {
  await ctx("user_gone", "org_m1");
  const gone = removals(t);
  assert.equal(await stillMember("user_gone", "org_m1", async () => ["org_other"]), false);
  const missing = Object.assign(new Error("Not Found"), { status: 404 });
  assert.equal(await stillMember("user_deleted", "org_m1", async () => { throw missing; }), false, "a deleted user counts as gone");
  assert.deepEqual(gone, ["user_gone org_m1", "user_deleted org_m1"]);
});

test("a current member, an unconfigured Clerk and a Clerk outage all let the message through", async (t) => {
  await ctx("user_here", "org_m2");
  const gone = removals(t);
  assert.equal(await stillMember("user_here", "org_m2", async () => ["org_m2"]), true);
  assert.equal(await stillMember("user_here", "org_m2", async () => null), true);
  const outage = Object.assign(new Error("Clerk is down"), { status: 503 });
  assert.equal(await stillMember("user_here", "org_m2", async () => { throw outage; }), true);
  assert.deepEqual(gone, []);
});

test("checkout isn't offered again while a subscription is current", () => {
  assert.ok(currentSubscription([{ status: "canceled" }, { status: "trialing" }]));
  for (const status of ["active", "past_due", "unpaid"] as const) assert.ok(currentSubscription([{ status }]));
  assert.equal(currentSubscription([{ status: "canceled" }, { status: "incomplete_expired" }]), undefined);
  assert.equal(currentSubscription([]), undefined);
});
