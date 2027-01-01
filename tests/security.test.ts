import { test } from "node:test";
import assert from "node:assert/strict";
import { hashUser, publicTurn } from "../lib/privacy.ts";
import { handle } from "../lib/brain.ts";
import { access } from "../lib/billing.ts";
import { db } from "../lib/db.ts";
import { ctx } from "./helpers.ts";
import type { Org } from "../lib/types.ts";

test("access: subscription, grace period, then blocked; free days of ours never open it", () => {
  const now = Date.parse("2027-01-10T00:00:00Z");
  const day = 86_400_000;
  const base: Org = { id: "o", name: "", senderName: "", pitch: "", proof: "", replyTo: "", trialEndsAt: new Date(now - day).toISOString() };
  assert.deepEqual(access({ ...base, trialEndsAt: new Date(now + 3 * day).toISOString() }, now), { ok: false, state: "blocked", needsCard: true });
  assert.equal(access({ ...base, subStatus: "active" }, now).state, "active");
  assert.equal(access({ ...base, subStatus: "trialing" }, now).state, "active");
  // A failed renewal: Stripe has started the new period (and moved its end a month ahead) but the
  // card was declined. The grace week counts from the period start, not the far-off period end.
  const renewal = (startedDaysAgo: number) => ({
    ...base,
    subStatus: "past_due",
    periodStart: new Date(now - startedDaysAgo * day).toISOString(),
    periodEnd: new Date(now + (30 - startedDaysAgo) * day).toISOString(),
  });
  assert.deepEqual(access(renewal(2), now), { ok: true, state: "grace", daysLeft: 5 });
  assert.equal(access({ ...renewal(2), subStatus: "unpaid" }, now).state, "grace");
  assert.equal(access(renewal(8), now).ok, false, "a week after a failed renewal, access stops even though the period runs on");
  // Rows synced before period_start existed fall back to the period end.
  assert.equal(access({ ...base, subStatus: "past_due", periodEnd: new Date(now - 2 * day).toISOString() }, now).state, "grace");
  assert.equal(access({ ...base, subStatus: "past_due", periodEnd: new Date(now - 8 * day).toISOString() }, now).ok, false);
  assert.equal(access({ ...base, subStatus: "canceled" }, now).ok, false);
  assert.equal(access(base, now).ok, false);
});

test("webhook events are handled once", async () => {
  assert.equal(await db().firstTime("stripe:evt_1"), true);
  assert.equal(await db().firstTime("stripe:evt_1"), false);
  await db().forget("stripe:evt_1");
  assert.equal(await db().firstTime("stripe:evt_1"), true);
});

test("role labels read naturally", async () => {
  const c = await ctx("user_labels");
  assert.match(await handle(c, "security in Shoreditch"), /hiring security staff near Shoreditch/);
  assert.match(await handle(c, "waiters"), /hiring waiting staff in/);
});

test("public turns carry no phone numbers, emails or user ids", () => {
  const id = hashUser("+447700900000");
  const out = publicTurn({
    at: "2026-01-01T00:00:00.000Z",
    user: id,
    role: "user",
    text: `call +44 7700 900000 or a.b@example.com, id ${id}`,
  });
  assert.deepEqual(Object.keys(out), ["at", "role", "text"]);
  assert.equal(out.text, "call [phone] or [email], id [id]");
});

test("database dates: Infinity from the driver means never, bad values don't crash", async () => {
  const { iso } = await import("../lib/db.ts");
  assert.equal(iso(Infinity), "9999-12-31T00:00:00.000Z");
  assert.equal(iso("infinity"), "9999-12-31T00:00:00.000Z");
  assert.equal(iso(new Date("2027-01-01T00:00:00Z")), "2027-01-01T00:00:00.000Z");
  assert.equal(iso("not a date"), undefined);
  assert.equal(iso(null), undefined);
});

