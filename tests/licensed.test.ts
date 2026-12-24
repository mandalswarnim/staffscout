import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { licensed, shown, signalsOf } from "../lib/licensed.ts";
import { collect } from "../lib/collect.ts";
import { nightly } from "../lib/nightly.ts";
import { SOURCES } from "../lib/sources.ts";
import { isLead, venueToLead } from "../lib/venues.ts";
import { findLeads } from "../lib/leads.ts";
import { jobsIn } from "../lib/contacts.ts";
import type { Lead, Venue } from "../lib/types.ts";

// Job boards we have no permission to use yet: not collected, not searched, not shown or scored.

const at = new Date().toISOString();
const off = (t: TestContext) => {
  const before = process.env.LICENSED_SOURCES;
  delete process.env.LICENSED_SOURCES;
  t.after(() => { process.env.LICENSED_SOURCES = before; });
};
const venue = (signals: Venue["signals"]): Venue => ({
  id: "lic", name: "Licence Hotel", nameKey: "licence", sector: "hotel", signals, firstSeen: at, updatedAt: at, score: 80,
  lat: 51.5137, lon: -0.1362, postcode: "W1F 8JB", placeFrom: "premises",
});

test("sources are off unless named, except public registers and venues' own sites", (t) => {
  off(t);
  for (const s of ["adzuna", "reed", "skiddle", "ticketmaster"] as const) assert.equal(licensed(s), false, s);
  for (const s of ["fsa", "companies-house", "osm", "website"] as const) assert.equal(licensed(s), true, s);
  process.env.LICENSED_SOURCES = "reed, adzuna";
  assert.equal(licensed("adzuna"), true);
  assert.equal(licensed("skiddle"), false);
});

test("nothing is fetched from a source that is off, by hand or overnight", async (t) => {
  off(t);
  const asked: string[] = [];
  for (const n of Object.keys(SOURCES) as (keyof typeof SOURCES)[]) t.mock.method(SOURCES, n, async () => (asked.push(n), []));
  assert.match((await collect("adzuna")).skipped ?? "", /permission/);
  await nightly(new Date(), { totalMs: 100, fetchMs: 50 });
  assert.deepEqual(asked.sort(), ["companies-house", "fsa", "osm"]);
});

test("a stored job ad from a source that is off gives no lead, title or link", (t) => {
  off(t);
  const ad = { kind: "hiring" as const, source: "adzuna" as const, ref: "a1", title: "Secret Sous Chef", at, url: "https://www.adzuna.co.uk/1" };
  const own = { kind: "hiring" as const, source: "website" as const, ref: "chef", title: "Chef de Partie", at, url: "https://licence.co.uk/jobs" };
  assert.deepEqual(signalsOf(venue([ad, own])), [own]);
  assert.equal(isLead(venue([ad])), false);
  const lead = venueToLead(venue([ad, own]));
  assert.doesNotMatch(JSON.stringify(lead), /Secret Sous|adzuna/);
  assert.deepEqual(lead.roles, ["Chef de Partie"]);
  const saved = { ...lead, signals: [ad, own], roles: ["Secret Sous Chef"], adCount: 2, url: ad.url, why: "2 open roles (Secret Sous Chef)" } as Lead;
  assert.doesNotMatch(JSON.stringify(shown({ ...saved, signals: [ad] })), /Secret Sous|adzuna/, "one saved before it was turned off");
});

test("production never fills an empty search with sample venues or an unlicensed job board", async (t) => {
  off(t);
  const env = process.env as Record<string, string | undefined>;
  const before = env.NODE_ENV;
  env.NODE_ENV = "production";
  env.DATABASE_URL ??= "";
  const fetched = t.mock.method(globalThis, "fetch", async () => new Response("{}", { status: 500 }));
  t.after(() => { env.NODE_ENV = before; });
  // The store is asked first; production needs a database, so hand it this test's empty one.
  const { memoryDb } = await import("../lib/db.ts");
  const r = await findLeads("chef", "Uxbridge, London", false, { store: memoryDb() } as never).catch((e: Error) => e);
  if (!(r instanceof Error)) assert.deepEqual(r.leads, []);
  assert.equal(fetched.mock.calls.some((c) => String(c.arguments[0]).includes("adzuna")), false);
});

test("jobs on a venue's own site: open, dated, fillable London roles only", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  const job = (o: object) => ({ "@context": "https://schema.org", "@type": "JobPosting", datePosted: "2026-12-20", title: "Chef de Partie", ...o });
  const html = (...jobs: object[]) => `<script type="application/ld+json">${JSON.stringify(jobs)}</script>`;
  const titles = (...jobs: object[]) => jobsIn(html(...jobs), "https://ivy.co.uk/jobs", now).map((j) => j.title);
  assert.deepEqual(jobsIn(html(job({})), "https://ivy.co.uk/jobs", now), [{ title: "Chef de Partie", at: "2026-12-20T00:00:00.000Z", url: "https://ivy.co.uk/jobs" }]);
  assert.deepEqual(titles(job({ title: "Head of Marketing" })), []);
  assert.deepEqual(titles(job({ validThrough: "2026-12-21" })), [], "closed");
  assert.deepEqual(titles(job({ datePosted: undefined })), [], "no date, so we can't say it's current");
  assert.deepEqual(titles(job({ datePosted: "2026-10-01" })), [], "too old");
  const place = (address: object) => ({ jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", ...address } } });
  assert.deepEqual(titles(job(place({ addressLocality: "Leeds", postalCode: "LS1 4AP" }))), []);
  assert.deepEqual(titles(job(place({ addressLocality: "Soho", postalCode: "W1F 8JB" }))), ["Chef de Partie"]);
  assert.deepEqual(titles(job({}), job({})), ["Chef de Partie"], "listed twice, shown once");
});

test("ads saved before a source was switched off reach no page, draft, chat reply or list", async (t) => {
  const { db } = await import("../lib/db.ts");
  const brain = await import("../lib/brain.ts");
  const { dashboard } = await import("../lib/dashboard.ts");
  const { ctx } = await import("./helpers.ts");
  const c = await ctx("lic_member", "org_lic");
  const base = { location: "Soho, London", newestAd: at, sector: "hotel" as const, status: "new" as const };
  // One saved from the venue store, and one straight from a live Adzuna search, which has no signals.
  const stored: Lead = { ...base, id: "l1", company: "Stored Hotel", roles: ["Secret Chef"], adCount: 1, score: 90, why: "1 open role (Secret Chef), posted in the last 48h; new company registered",
    signals: [{ kind: "hiring", source: "adzuna", ref: "1", title: "Secret Chef", at }, { kind: "new", source: "companies-house", ref: "2", title: "New", at }] };
  const live: Lead = { ...base, id: "l2", company: "Live Hotel", roles: ["Secret Waiter"], adCount: 1, score: 80, why: "1 open role (Secret Waiter), posted in the last 48h", url: "https://www.adzuna.co.uk/1" };
  for (const l of [stored, live]) await db().saveLead("org_lic", l);
  await db().saveSearch("org_lic", "lic_member", { leads: [stored, live], undo: { kind: "search", at, label: "x", leads: [live] } });
  off(t);
  const s = await db().getSearch("org_lic", "lic_member");
  assert.doesNotMatch(JSON.stringify([s, await db().pipeline("org_lic"), await db().getLead("org_lic", "l2")]), /Secret|adzuna/);
  assert.equal(s.leads[0].why, "new company registered");
  assert.ok(s.leads[0].score < 50, "the ads no longer count towards the score");
  assert.doesNotMatch(JSON.stringify(await dashboard({ org: c.org, userId: c.userId })), /Secret|adzuna/);
  for (const n of [1, 2]) assert.doesNotMatch(JSON.stringify(await brain.run(c, { kind: "pitch", target: { n } })), /Secret|hiring for/);
});
