import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db.ts";
import { absorb } from "../lib/collect.ts";
import { act, setStage } from "../lib/act.ts";
import { dashboard } from "../lib/dashboard.ts";
import { fit, unworld, view, world } from "../lib/tiles.ts";
import { ctx } from "./helpers.ts";
import type { Found } from "../lib/sources.ts";

process.env.CONTACT_LOOKUP = "off";
const now = new Date();
const SOHO = { lat: 51.5137, lon: -0.1362 };

async function seed() {
  const found: Found[] = ["Dash Grill", "Dash Bar", "Dash Hotel"].map((name, i) => ({
    name, sector: i === 2 ? "hotel" : "restaurant", postcode: "W1F 8JB", ...SOHO, placeFrom: "premises", address: "1 Example Road",
    contact: i === 0 ? { phone: "020 7946 0001", mailDomain: "dashgrill.co.uk", checkedAt: new Date().toISOString(), website: "https://dashgrill.co.uk", email: "jobs@dashgrill.co.uk" } : i === 2 ? { email: "hr@dashhotel.co.uk" } : undefined,
    people: i === 0 ? [{ name: "Kim Park", role: "General Manager", source: "venue website" }] : undefined,
    signal: { kind: "new", url: "https://ratings.food.gov.uk/business/1", source: "fsa", ref: `d${i}`, title: "New premises", at: now.toISOString() },
  }));
  await absorb(found, found.map(() => "W1F"), now);
  return (await db().venuesByKeys(["dashgrill"]))[0];
}

test("map tiles: a point lands where the view says, and fitting frames every point", () => {
  const v = view(SOHO, 15, 320, 128);
  assert.deepEqual(v.place(SOHO), { x: 160, y: 64 }, "the centre is in the middle");
  assert.ok(v.tiles.length >= 2 && v.tiles.length <= 6);
  assert.ok(v.tiles.every((t) => t.url.startsWith("https://tile.openstreetmap.org/15/")));
  const back = unworld(world(SOHO, 14).x, world(SOHO, 14).y, 14);
  assert.ok(Math.abs(back.lat - SOHO.lat) < 1e-6 && Math.abs(back.lon - SOHO.lon) < 1e-6);
  const pts = [SOHO, { lat: 51.53, lon: -0.08 }];
  const f = fit(pts, 600, 400);
  const fv = view(f.centre, f.zoom, 600, 400);
  for (const p of pts) {
    const at = fv.place(p);
    assert.ok(at.x > 0 && at.x < 600 && at.y > 0 && at.y < 400, "every venue is on screen");
  }
});

test("dashboard: today's best venues from the store, with contacts only while the agency has access", async () => {
  const v = await seed();
  const u = await ctx("user_dash", "org_dash");
  const d = await dashboard(u);
  const grill = d.today.find((l) => l.id === v.id)!;
  assert.equal(grill.contact?.phone, "020 7946 0001");
  assert.equal(grill.contact?.email, "jobs@dashgrill.co.uk");
  assert.equal(d.today.some((l) => l.company === "Dash Bar"), false, "a venue without an email is not shown");
  assert.equal(grill.people?.[0].name, "Kim Park");
  assert.equal("known" in grill, false);

  const lapsed = { ...u, org: { ...u.org, trialEndsAt: new Date(Date.now() - 864e5).toISOString() } };
  const blocked = await dashboard(lapsed);
  const hidden = blocked.today.find((l) => l.id === v.id)!;
  assert.equal(hidden.contact, undefined);
  assert.equal(hidden.people, undefined);
});

test("dashboard buttons run the agent on that venue and move pipeline stages; a lapsed agency can't", async () => {
  const v = await seed();
  const u = await ctx("user_btn", "org_btn");
  const r = await act(u, v.id, "pitch");
  assert.equal(r.ok, true);
  assert.match(r.reply, /Draft for Dash Grill/);
  assert.match(r.reply, /Ask for Kim Park/);
  assert.equal((await db().getLead("org_btn", v.id))?.status, "drafted");
  assert.ok((await db().recentTurns("org_btn", 2)).some((t) => /^pitch \d+$/.test(t.text)), "shown in the conversation");

  assert.equal(await setStage(u, v.id, "contacted"), true);
  const contacted = await db().getLead("org_btn", v.id);
  assert.ok(contacted?.contactedAt);
  assert.equal(contacted.followUps, 0);
  assert.equal(await setStage(u, v.id, "meeting"), true);
  assert.equal((await db().getLead("org_btn", v.id))?.status, "meeting");
  assert.equal(await setStage(u, v.id, "nonsense" as never), false);
  assert.equal(await setStage(u, "not-in-pipeline", "won"), false);

  const lapsed = { ...u, org: { ...u.org, trialEndsAt: new Date(Date.now() - 864e5).toISOString() } };
  const blocked = await act(lapsed, v.id, "pitch");
  assert.equal(blocked.ok, false);
  assert.match(blocked.reply, /trial has ended/);
  assert.equal(await setStage(lapsed, v.id, "won"), false);
});

test("dashboard: an unchanged one is not sent again, and the tag never matches another member, agency or a lapsed trial", async () => {
  const { dashboardIfChanged } = await import("../lib/dashboard.ts");
  const v = await seed();
  const me = await ctx("user_tag", "org_tag");
  const first = await dashboardIfChanged(me, null);
  assert.ok(first.dash);
  assert.equal((await dashboardIfChanged(me, first.tag)).dash, null);

  assert.ok((await dashboardIfChanged(await ctx("user_tag2", "org_tag"), first.tag)).dash);
  assert.ok((await dashboardIfChanged(await ctx("user_tag", "org_tag2"), first.tag)).dash);
  const lapsed = { ...me, org: { ...me.org, trialEndsAt: new Date(Date.now() - 1000).toISOString() } };
  assert.ok((await dashboardIfChanged(lapsed, first.tag)).dash);

  await setStage(me, v.id, "contacted");
  const second = await dashboardIfChanged(me, first.tag);
  assert.equal(second.dash?.pipeline[0].status, "contacted");
  await db().deleteVenues([v.id]);
  const third = await dashboardIfChanged(me, second.tag);
  assert.equal(third.dash?.today.some((l) => l.id === v.id), false, "a removed venue goes at once");
});
