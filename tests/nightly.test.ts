import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db.ts";
import { nightly } from "../lib/nightly.ts";
import { SOURCES, type Found } from "../lib/sources.ts";

process.env.CONTACT_LOOKUP = "off";

test("one nightly run fetches every source at once, merges them into one venue each, researches and prunes", async (t) => {
  const now = new Date();
  const SOHO = { lat: 51.5137, lon: -0.1362 };
  const at = now.toISOString();
  const started: string[] = [];
  const fake = (name: string, found: Found[] | null, wait = 20) => async () => {
    started.push(name);
    await new Promise((r) => setTimeout(r, wait));
    return found;
  };
  const saved = { ...SOURCES };
  t.after(() => Object.assign(SOURCES, saved));
  Object.assign(SOURCES, {
    fsa: fake("fsa", [{ name: "Night Owl", sector: "restaurant", postcode: "W1F 8JB", ...SOHO, placeFrom: "premises", signal: { kind: "new", source: "fsa", ref: "n1", title: "New", at } }]),
    adzuna: fake("adzuna", [{ name: "Night Owl Ltd", sector: "restaurant", ...SOHO, placeFrom: "area", signal: { kind: "hiring", source: "adzuna", ref: "a1", title: "Head Chef", at } }]),
    reed: fake("reed", null),
    osm: fake("osm", null),
    ticketmaster: fake("ticketmaster", null),
    "companies-house": fake("companies-house", null),
    skiddle: async () => {
      throw new Error("down");
    },
  });

  const t0 = Date.now();
  const out = await nightly(now, { totalMs: 120_000, fetchMs: 5_000 });
  assert.ok(Date.now() - t0 < 5_000, "sources run at the same time, not one after another");
  assert.deepEqual(started.sort(), ["adzuna", "companies-house", "fsa", "osm", "reed", "ticketmaster"]);

  const by = Object.fromEntries(out.map((s) => [s.source, s]));
  assert.equal(by.fsa.found, 1);
  assert.equal(by.adzuna.found, 1);
  assert.match(by.skiddle.skipped ?? "", /did not answer/, "a failing source doesn't stop the night");
  assert.ok(by.enrich.updated >= 1, "contacts researched");
  assert.ok("prune" in by);

  const [v, ...more] = await db().venuesByKeys(["nightowl"]);
  assert.equal(more.length, 0, "one venue from two sources");
  assert.deepEqual(v.signals.map((s) => s.source).sort(), ["adzuna", "fsa"]);
  assert.ok(v.contact?.checkedAt, "researched in the same run");
});

test("event places are fetched once a week, and tried again the next night after a failure", async (t) => {
  const { SOURCES } = await import("../lib/sources.ts");
  process.env.OSM_VENUES = "weekly";
  t.after(() => delete process.env.OSM_VENUES);
  let asked = 0;
  let up = false;
  for (const n of Object.keys(SOURCES) as (keyof typeof SOURCES)[]) t.mock.method(SOURCES, n, async () => null);
  t.mock.method(SOURCES, "osm", async () => (asked++, up ? [{ name: "Weekly Hall", sector: "events", postcode: "W1F 8JB", lat: 51.5137, lon: -0.1362, placeFrom: "premises", signal: { kind: "venue", source: "osm", ref: "node/1", title: "Events venue", at: new Date().toISOString() } }] : null));
  const night = (d: number) => nightly(new Date(Date.UTC(2027, 0, d, 2)), { totalMs: 100, fetchMs: 50 });
  await night(8);
  up = true;
  await night(9);
  await night(10);
  assert.equal(asked, 2);
});
