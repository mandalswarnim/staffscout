import { test } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../lib/brain.ts";
import { toLeads } from "../lib/score.ts";
import { SAMPLE_ADS } from "../lib/sample.ts";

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
  const u = "u_test";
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
