import assert from "node:assert/strict";
import test from "node:test";
import { converse } from "../lib/converse.ts";
import { db } from "../lib/db.ts";
import { ctx } from "./helpers.ts";

test("web chat applies an opt-out only to the sender's agency and redacts both stored turns", async () => {
  const member = await ctx("user_chat", "org_chat");
  const other = await ctx("user_other", "org_other");
  const address = "bookings@example.com";

  const reply = await converse(member, `block ${address}`);
  assert.ok(reply.includes(address));
  assert.equal((await db().suppressions(member.org.id)).includes(address), true);
  assert.equal((await db().suppressions(other.org.id)).includes(address), false);
  assert.deepEqual(await db().recentTurns(other.org.id, 10), []);

  const turns = await db().recentTurns(member.org.id, 10);
  assert.equal(turns.length, 2);
  assert.equal(turns.find(t => t.role === "user")?.text, "block [email]");
  assert.equal(turns.find(t => t.role === "agent")?.text, reply.replace(address, "[email]"));
});

test("expired access stops a web command before it changes the suppression list", async () => {
  const member = await ctx("user_expired", "org_expired");
  const org = { ...member.org, trialEndsAt: new Date(0).toISOString() };
  const address = "events@example.com";

  await converse({ ...member, org }, `block ${address}`);
  assert.equal((await db().suppressions(org.id)).includes(address), false);
  const turns = await db().recentTurns(org.id, 10);
  assert.equal(turns.length, 2);
  assert.ok(turns.every(t => !t.text.includes(address)));
});
