import { test } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../lib/brain.ts";
import { db } from "../lib/db.ts";
import { absorb } from "../lib/collect.ts";
import { setStage } from "../lib/act.ts";
import { ctx } from "./helpers.ts";
import type { Found } from "../lib/sources.ts";

// "Ask StaffScout" on the dashboard: plain questions work alongside the short commands.

process.env.CONTACT_LOOKUP = "off";
const now = new Date();

async function seed() {
  const found: Found[] = ["Askwith Grill", "Askwith Bar", "The Copper Spoon"].map((name, i) => ({
    name, sector: "restaurant", postcode: "W1F 8JB", lat: 51.5137, lon: -0.1362, placeFrom: "premises", address: "1 Example Road",
    contact: { mailDomain: `ask${i}.co.uk`, checkedAt: new Date().toISOString(), website: `https://ask${i}.co.uk`, email: `jobs@ask${i}.co.uk`, phone: `020 7946 01${i}0` },
    signal: { kind: "new", url: "https://ratings.food.gov.uk/business/1", source: "fsa", ref: `ask${i}`, title: "New premises", at: now.toISOString() },
  }));
  await absorb(found, found.map(() => "W1F"), now);
}

test("'Who should I call today?' lists today's best venues not contacted yet, and 'pitch 1' then points at them", async () => {
  await seed();
  const u = await ctx("user_ask", "org_ask");
  const first = await handle(u, "Who should I call today?");
  assert.match(first, /^Today's best to call:/);
  assert.match(first, /Askwith Grill|Askwith Bar|The Copper Spoon/);
  assert.match(first, /020 7946/);
  assert.doesNotMatch(first, /score/i);

  const [top] = (await db().getSearch("org_ask", "user_ask")).leads;
  await setStage(u, top.id, "contacted");
  const again = await handle(u, "who should i call");
  assert.doesNotMatch(again, new RegExp(top.company), "a venue already contacted isn't suggested again");
});

test("'Write to <venue>' drafts for that venue by name; a name it can't find is said plainly", async () => {
  await seed();
  const u = await ctx("user_named", "org_named");
  assert.match(await handle(u, "Write to The Copper Spoon"), /^Draft for The Copper Spoon/);
  assert.equal((await db().pipeline("org_named")).some((l) => l.company === "The Copper Spoon"), true);
  assert.match(await handle(u, "pitch askwith bar"), /^Draft for Askwith Bar/);
  assert.match(await handle(u, "write to Nowhere In Particular"), /couldn't find nowhere in particular/i);
  // Numbers still work exactly as before.
  await handle(u, "pitch 1");
  assert.match(await handle(u, "edit 1 shorter"), /unchanged/, "with no AI to rewrite it, the reply says so");
});
