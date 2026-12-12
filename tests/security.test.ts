import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { parseInbound, verify } from "../lib/linq.ts";
import { canSendOutreach, hashUser, hashWebUser, isAllowedContact, publicTurn } from "../lib/privacy.ts";
import { handle } from "../lib/brain.ts";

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

test("web tester cannot reach an iMessage user or send outreach", () => {
  const phone = "+447700900000";
  assert.notEqual(hashWebUser(phone), hashUser(phone));
  assert.equal(canSendOutreach(hashWebUser(phone)), false);
  assert.equal(canSendOutreach(hashUser(phone)), true);
});

test("role labels read naturally", async () => {
  assert.match(await handle("u_labels", "security in Shoreditch"), /hiring security staff near Shoreditch/);
  assert.match(await handle("u_labels", "waiters"), /hiring waiting staff in/);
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

test("only allowlisted contacts in one-to-one chats are answered", () => {
  delete process.env.LINQ_ALLOWED_NUMBERS;
  assert.equal(isAllowedContact("+447700900000"), false);
  process.env.LINQ_ALLOWED_NUMBERS = "+44 7700 900000, +12025550100";
  assert.equal(isAllowedContact("+447700900000"), true);
  assert.equal(isAllowedContact("+447700900001"), false);
  delete process.env.LINQ_ALLOWED_NUMBERS;
  const data = { chat: { id: "c", is_group: true }, sender_handle: { handle: "+447700900000" }, parts: [] };
  assert.equal(parseInbound({ event_type: "message.received", data })?.isGroup, true);
});
