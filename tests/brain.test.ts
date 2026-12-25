import { test } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../lib/brain.ts";
import { toLeads } from "../lib/score.ts";
import { SAMPLE_ADS } from "../lib/sample.ts";
import { ctx } from "./helpers.ts";

process.env.CONTACT_LOOKUP = "off";

test("groups ads by venue and ranks multi-role hotels first", () => {
  const leads = toLeads(SAMPLE_ADS);
  assert.equal(leads[0].company, "Riverside Grand Hotel");
  assert.equal(leads[0].adCount, 3);
});

test("filters out recruitment agencies", () => {
  const leads = toLeads([{ id: "x", title: "Chef", company: "Acme Recruitment Ltd", location: "London", created: new Date().toISOString() }]);
  assert.equal(leads.length, 0);
});

test("3-message flow: search, pitch, pipeline", async () => {
  const u = await ctx("user_flow", "org_flow");
  const r1 = await handle(u, "START");
  assert.match(r1, /StaffScout/);
  const r2 = await handle(u, "hotels hiring chefs");
  assert.match(r2, /Riverside Grand Hotel/);
  const r3 = await handle(u, "pitch 1");
  assert.match(r3, /Draft for Riverside Grand Hotel/);
  await handle(u, "sent");
  const r4 = await handle(u, "pipeline");
  assert.match(r4, /1\. Riverside Grand Hotel: contacted/);
});

test("the pipeline is shared by the agency, searches are per member", async () => {
  const a = await ctx("user_a", "org_team");
  const b = await ctx("user_b", "org_team");
  await handle(a, "hotels hiring chefs");
  await handle(a, "pitch 1");
  assert.match(await handle(b, "pipeline"), /Riverside Grand Hotel: message ready/);
  assert.match(await handle(b, "pitch 1"), /Search first/);
});

test("one agency never sees another's pipeline", async () => {
  const a = await ctx("user_x", "org_one");
  const b = await ctx("user_y", "org_two");
  await handle(a, "hotels hiring chefs");
  await handle(a, "pitch 1");
  assert.match(await handle(b, "pipeline"), /Nothing on your list yet/);
});

test("pitches use the agency's own profile", async () => {
  const c = await ctx("user_p", "org_profile", { name: "Brightside Staff", senderName: "Priya" });
  await handle(c, "hotels hiring chefs");
  assert.match(await handle(c, "pitch 1"), /I'm Priya from Brightside Staff/);
});

test("the demo uses sample data and cannot send email or block addresses", async (t) => {
  process.env.ADZUNA_APP_ID = "x";
  process.env.ADZUNA_APP_KEY = "x";
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => (calls.push(String(url)), new Response("{}")));
  const d = await ctx("demo", "demo", {}, true);
  assert.match(await handle(d, "hotels hiring chefs"), /\(sample data\)/);
  assert.match(await handle(d, "email 1"), /your own account/);
  assert.match(await handle(d, "block a@b.com"), /your own account/);
  delete process.env.ADZUNA_APP_ID;
  delete process.env.ADZUNA_APP_KEY;
  assert.ok(!calls.some((u) => u.includes("adzuna")));
});
