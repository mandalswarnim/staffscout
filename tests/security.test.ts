import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { parseInbound, verify } from "../lib/linq.ts";
import { hashUser, publicTurn } from "../lib/privacy.ts";
import { handle } from "../lib/brain.ts";
import { access } from "../lib/billing.ts";
import { db, normaliseCode } from "../lib/db.ts";
import { ctx } from "./helpers.ts";
import type { Org } from "../lib/types.ts";

test("webhook signature: accepts a valid one, rejects tampered, stale and unsigned", () => {
  const key = Buffer.from("test-key-test-key-test-key");
  process.env.LINQ_WEBHOOK_SECRET = "whsec_" + key.toString("base64");
  const body = '{"event_type":"message.received"}';
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", key).update(`evt_1.${ts}.${body}`).digest("base64");
  const headers = new Headers({ "webhook-id": "evt_1", "webhook-timestamp": ts, "webhook-signature": `v1,${sig}` });
  assert.equal(verify(body, headers), true);
  assert.equal(verify(body + " ", headers), false);
  assert.equal(verify(body, headers, Date.now() + 600_000), false);
  assert.equal(verify(body, new Headers()), false);
  delete process.env.LINQ_WEBHOOK_SECRET;
});

test("an iMessage handle reaches an agency only through a fresh link code", async () => {
  const store = db();
  await ctx("user_link", "org_link");
  const handle1 = hashUser("+44 7700 900000");
  assert.equal(handle1, hashUser("+447700900000"));
  assert.equal(await store.memberByHandle(handle1), null);

  assert.equal(await store.consumeLinkCode("AAAA-AAAA", handle1), null);
  const code = await store.createLinkCode("user_link", "org_link");
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.deepEqual(await store.consumeLinkCode(normaliseCode(code.toLowerCase().replace("-", "")), handle1), { userId: "user_link", orgId: "org_link" });
  assert.deepEqual(await store.memberByHandle(handle1), { userId: "user_link", orgId: "org_link" });
  assert.equal(await store.consumeLinkCode(code, hashUser("+447700900001")), null, "a code works once");

  await store.removeMember("user_link", "org_link");
  assert.equal(await store.memberByHandle(handle1), null, "leaving the agency cuts off iMessage");
});

test("access: subscription, trial, grace period, then blocked", () => {
  const now = Date.parse("2027-01-10T00:00:00Z");
  const day = 86_400_000;
  const base: Org = { id: "o", name: "", senderName: "", pitch: "", proof: "", replyTo: "", outreachLive: false, trialEndsAt: new Date(now - day).toISOString() };
  assert.deepEqual(access({ ...base, trialEndsAt: new Date(now + 3 * day).toISOString() }, now), { ok: true, state: "trial", daysLeft: 3 });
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

test("group chats are recognised so they can be ignored", () => {
  const data = { chat: { id: "c", is_group: true }, sender_handle: { handle: "+447700900000" }, parts: [] };
  assert.equal(parseInbound({ event_type: "message.received", data })?.isGroup, true);
});

test("database dates: Infinity from the driver means never, bad values don't crash", async () => {
  const { iso } = await import("../lib/db.ts");
  assert.equal(iso(Infinity), "9999-12-31T00:00:00.000Z");
  assert.equal(iso("infinity"), "9999-12-31T00:00:00.000Z");
  assert.equal(iso(new Date("2027-01-01T00:00:00Z")), "2027-01-01T00:00:00.000Z");
  assert.equal(iso("not a date"), undefined);
  assert.equal(iso(null), undefined);
});

test("relinking replaces the chat, rejects stale refreshes and unlink revokes pending codes", async () => {
  const store = db();
  const user = "user_relink";
  const org = "org_relink";
  await ctx(user, org);
  const issue = () => store.createLinkCode(user, org);
  await store.consumeLinkCode(await issue(), "old_handle", "old_chat");
  await store.consumeLinkCode(await issue(), "new_handle", "new_chat");
  assert.equal(await store.setChat(user, org, "old_chat", "old_handle"), false);
  assert.equal((await store.morningMembers()).find((m) => m.orgId === org)?.chatId, "new_chat");
  assert.equal(await store.setChat(user, org, "updated_chat", "new_handle"), true);
  const pending = await issue();
  await store.unlink(user, org);
  assert.equal(await store.consumeLinkCode(pending, "old_handle", "old_chat"), null);
  assert.equal(await store.isLinked(user, org), false);
});
