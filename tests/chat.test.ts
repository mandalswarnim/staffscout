import { test } from "node:test";
import assert from "node:assert/strict";
import { chat, expand } from "../lib/chat/index.ts";
import { forIMessage, numbered, plain } from "../lib/chat/format.ts";
import { parse } from "../lib/brain.ts";
import { db } from "../lib/db.ts";
import { ctx } from "./helpers.ts";
import type { Reply } from "../lib/chat/types.ts";

process.env.CONTACT_LOOKUP = "off";

// Tone rules every fixed reply keeps: short parts, plain words, no emojis or jargon.
const JARGON = /\b(leads?|crm|icp|cadence|outreach|as an ai)\b/i;
const EMOJI = /\p{Extended_Pictographic}/u;
function tidy(r: Reply, label: string) {
  assert.ok(r.parts.length >= 1 && r.parts.length <= 3, `${label}: 1 to 3 parts`);
  assert.ok((r.quick?.length ?? 0) <= 3, `${label}: at most 3 quick replies`);
  for (const p of r.parts) {
    assert.equal(EMOJI.test(p), false, `${label}: no emojis`);
    assert.equal(JARGON.test(p), false, `${label}: no jargon in "${p}"`);
    assert.ok((p.match(/!/g) ?? []).length <= 1, `${label}: no exclamation spam`);
    // A quoted draft is the message itself and may run longer.
    if (!p.startsWith("Draft for") && !p.startsWith("New draft")) assert.ok(p.length <= 320, `${label}: part under 320 chars (${p.length})`);
  }
  const own = r.parts.filter((p) => !p.startsWith("Draft for") && !p.startsWith("New draft"));
  assert.ok(own.filter((p) => p.includes("?")).length <= 1, `${label}: at most one question`);
}

test("chat: commands take the fast path, with no AI call, and come back as tidy replies", async (t) => {
  process.env.LLM_BASE_URL = "https://llm.test/v1";
  process.env.LLM_API_KEY = "k";
  const called: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => (called.push(String(url)), new Response("{}", { status: 500 })));
  const u = await ctx("user_chat_fast", "org_chat_fast");
  for (const text of ["help", "hotels hiring chefs", "more", "pitch 1", "edit 1 shorter", "call 1", "pipeline", "won 1", "wrong 1", "morning off", "block a@venue.co.uk", "pitch 99", "sent"]) {
    const r = await chat(u, text);
    tidy(r, text);
    assert.ok(r.meta?.action, `${text}: has an action`);
  }
  assert.equal(called.filter((c) => c.includes("llm.test") && !c.includes("chat/completions")).length, 0);
  delete process.env.LLM_BASE_URL;
  delete process.env.LLM_API_KEY;
});

test("chat: a bare number picks that quick reply and 'yes' takes the first", async () => {
  const u = await ctx("user_chat_num", "org_chat_num");
  const found = await chat(u, "hotels hiring chefs");
  assert.equal(found.quick?.[0].send, "pitch 1");
  assert.equal(found.quick?.[1].send, "pitch 2");
  const two = await chat(u, "2");
  assert.equal(two.meta?.action, "pitch");
  const second = (await db().getSearch(u.org.id, u.userId)).leads[1].company;
  assert.match(two.parts[0], new RegExp(`^Draft for ${second}`));
  await chat(u, "hotels hiring chefs");
  const yes = await chat(u, "yeah go on");
  assert.equal(yes.meta?.action, "pitch");
  assert.equal(expand("3", [{ send: "a" }]), null, "a number with no matching option is left alone");
  assert.equal((await chat(u, "nah")).meta?.action, "no");
});

test("chat: a lapsed agency gets the billing reply and nothing runs", async () => {
  const u = await ctx("user_chat_lapsed", "org_chat_lapsed");
  const lapsed = { ...u, org: { ...u.org, trialEndsAt: new Date(0).toISOString() } };
  const r = await chat(lapsed, "hotels hiring chefs");
  assert.equal(r.meta?.action, "blocked");
  assert.match(r.parts[0], /free trial has ended/);
  assert.equal((await db().getSearch(u.org.id, u.userId)).leads.length, 0);
  assert.equal(await db().usageSince(u.org.id, "search", new Date(0)), 0);
});

test("chat: both turns are stored redacted, the reply as its parts joined", async () => {
  const u = await ctx("user_chat_turns", "org_chat_turns");
  const r = await chat(u, "block gm@venue.co.uk");
  const turns = await db().recentTurns(u.org.id, 2);
  assert.equal(turns[0].text, "block [email]");
  assert.equal(turns[1].text, r.parts.join("\n\n").replace("gm@venue.co.uk", "[email]"));
});

test("chat: the demo runs commands on its own store", async () => {
  const d = await ctx("demo", "demo", {}, true);
  const r = await chat(d, "hotels hiring chefs");
  assert.equal(r.meta?.action, "search");
  assert.deepEqual(await db().recentTurns("demo", 5), []);
  assert.equal((await db().getSearch("demo", "demo")).leads.length, 0);
});

test("fast path: only command-like text; questions and chat go to the AI", () => {
  assert.equal(parse("hotels hiring chefs")?.kind, "search");
  assert.equal(parse("security in Shoreditch")?.kind, "search");
  assert.equal(parse("pitch 2")?.kind, "pitch");
  assert.equal(parse("write to The Copper Spoon")?.kind, "pitch");
  assert.equal(parse("how should I price temp chefs?"), null);
  assert.equal(parse("I need chefs for a wedding venue in Soho next month really"), null);
  assert.equal(parse("email them the shorter one"), null);
  assert.equal(parse("how should I price temp chefs?", { loose: true })?.kind, "search", "the old router still takes it when the AI is off");
});

test("iMessage: parts become bubbles, quick replies a numbered line, no markdown", () => {
  const bubbles = forIMessage({
    parts: ["**Found 3** venues:\n\n- One\n- Two", "Want me to write to the first one?"],
    quick: [{ label: "Write to the first one", send: "pitch 1" }, { label: "Make it shorter", send: "x" }, { label: "See more", send: "more" }],
  });
  assert.equal(bubbles.length, 2);
  assert.equal(bubbles[0], "Found 3 venues:\n\n- One\n- Two");
  assert.match(bubbles[1], /\n\nReply 1 to write to the first one, 2 to make it shorter or 3 to see more\.$/);
  assert.equal(numbered([{ label: "Send it", send: "" }]), "Reply 1 to send it.");
  assert.equal(forIMessage({ parts: ["a", "b", "c", "d"] }).length, 3);
  assert.equal(plain("# Hi\n`code` and [site](https://x.co.uk)"), "Hi\ncode and site (https://x.co.uk)");
});

test("parse: chatty sentences that look like commands are left to the AI", async () => {
  const { parse } = await import("../lib/brain.ts");
  for (const t of ["write to the first one", "write my history essay", "write something friendly for the first hotel", "mention we've got two chefs free Friday", "they need chefs"])
    assert.equal(parse(t), null, t);
  assert.equal(parse("write to Copper Spoon")?.kind, "pitch");
  assert.equal(parse("chefs in soho")?.kind, "search");
});
