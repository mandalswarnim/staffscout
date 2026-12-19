import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db.ts";
import { act, findLead, keepEdits, message, send, setStage } from "../lib/act.ts";
import { dashboard } from "../lib/dashboard.ts";
import { handle } from "../lib/brain.ts";
import { ctx } from "./helpers.ts";
import type { Lead } from "../lib/types.ts";

// One agency must never read or change another agency's pipeline by sending its lead id.

process.env.CONTACT_LOOKUP = "off";

const secretLead = (id: string): Lead =>
  ({
    id,
    company: "Private Pipeline Bar",
    location: "Soho, London",
    sector: "restaurant",
    roles: [],
    why: "test",
    score: 50,
    adCount: 0,
    status: "drafted",
    draft: "Org A's private draft.",
    contact: { email: "gm@privatepipelinebar.co.uk" },
  }) as unknown as Lead;

test("tenancy: another agency can't read, edit, move or send a lead by its id", async () => {
  const a = await ctx("user_ten_a", "org_ten_a");
  const b = await ctx("user_ten_b", "org_ten_b");
  await db().saveLead(a.org.id, secretLead("lead_ten_1"));

  assert.equal(await findLead(b, "lead_ten_1"), null);
  const m = await message(b, "lead_ten_1");
  assert.equal(m.ok, false);
  assert.equal(JSON.stringify(m).includes("private draft"), false);
  assert.equal(JSON.stringify(m).includes("privatepipelinebar"), false);
  assert.equal(await keepEdits(b, "lead_ten_1", { draft: "overwritten" }), false);
  assert.equal(await setStage(b, "lead_ten_1", "lost"), false);
  assert.equal((await send(b, "lead_ten_1", {})).ok, false);
  assert.equal((await act(b, "lead_ten_1", "pitch")).ok, false);

  const still = await db().getLead(a.org.id, "lead_ten_1");
  assert.equal(still?.draft, "Org A's private draft.");
  assert.equal(still?.status, "drafted");
  assert.equal(await db().getLead(b.org.id, "lead_ten_1"), null);

  const dash = await dashboard({ ...b, isAdmin: true });
  assert.equal(JSON.stringify(dash).includes("Private Pipeline Bar"), false);
  assert.equal((await handle(b, "pipeline")).includes("Private Pipeline Bar"), false);
});

test("access: a blocked agency's edits to a saved message are refused", async () => {
  const c = await ctx("user_ten_c", "org_ten_c");
  await db().saveLead(c.org.id, secretLead("lead_ten_2"));
  const blocked = { ...c, org: { ...c.org, trialEndsAt: new Date(0).toISOString(), subStatus: undefined } };
  assert.equal(await keepEdits(blocked, "lead_ten_2", { draft: "changed while blocked", subject: "x" }), false);
  assert.equal((await db().getLead(c.org.id, "lead_ten_2"))?.draft, "Org A's private draft.");
  assert.equal(await keepEdits(c, "lead_ten_2", { draft: "changed with access" }), true);
});
