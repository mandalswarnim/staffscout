import test from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "../lib/db.ts";
import { inbound } from "../lib/linq-inbound.ts";
import { hashUser } from "../lib/privacy.ts";

const from = "sender@example.test";
function request(event_id: string, value: string, flags: object = { is_group: false }) {
  return new Request("https://example.test", {
    method: "POST",
    body: JSON.stringify({ event_id, data: { from, chat_id: "room", parts: [{ type: "text", value }], ...flags } }),
  });
}

test("only confirmed direct chats can link, and delivery retries never repeat a command", async (t) => {
  delete process.env.LINQ_WEBHOOK_SECRET;
  delete process.env.CLERK_SECRET_KEY;
  process.env.LINQ_API_KEY = "stub";
  const store = memoryDb();
  await store.ensureOrg("org", "Agency");
  await store.upsertMember("user", "org", "org:admin");
  const code = await store.createLinkCode("user", "org");
  const sent: string[] = [];
  let fail = true;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/messages")) {
      sent.push(JSON.parse(String(init.body)).message.parts[0].value);
      if (fail) return new Response("", { status: 503 });
    }
    return new Response("");
  });
  for (const flags of [{}, { is_group: "false" }, { is_group: true }, { chat: { is_group: false }, is_group: true }]) {
    await inbound(request("invalid", "LINK " + code, flags), store);
  }
  assert.equal(await store.memberByHandle(hashUser(from)), null);
  assert.equal(sent.length, 0);
  const link = () => inbound(request("link", "LINK " + code, { chat: { is_group: false } }), store);
  assert.equal((await link()).status, 503);
  fail = false;
  assert.equal((await link()).status, 200);
  assert.match(sent[0], /connected/);
  assert.equal(sent[0], sent[1]);
  const message = () => inbound(request("message", "help"), store);
  fail = true;
  assert.equal((await message()).status, 503);
  fail = false;
  assert.equal((await message()).status, 200);
  const count = sent.length;
  assert.equal((await message()).status, 200);
  assert.equal(sent.length, count);
  assert.equal((await store.recentTurns("org", 10)).length, 2);
  t.mock.method(store, "getOrg", async () => { throw new Error("temporary"); }, { times: 1 });
  const second = () => inbound(request("next", "help"), store);
  assert.equal((await second()).status, 503);
  assert.equal((await second()).status, 200);
  assert.equal((await store.recentTurns("org", 10)).length, 4);
});

test("a concurrent delivery retries while another worker holds the event", async () => {
  const store = memoryDb();
  assert.deepEqual(await store.claimLinq("e"), {});
  assert.equal(await store.claimLinq("e"), "busy");
  await store.saveLinq("e", { remaining: ["last"] }, true);
  assert.deepEqual(await store.claimLinq("e"), { remaining: ["last"] });
  await store.saveLinq("e", null);
  assert.equal(await store.claimLinq("e"), "done");
});
