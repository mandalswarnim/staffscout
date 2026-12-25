import { test } from "node:test";
import assert from "node:assert/strict";
import { announcementsIn, jobsIn, allDeliverable, page, research } from "../lib/contacts.ts";
import { venueTransport } from "../lib/venue-fetch.ts";
import { memoryDb } from "../lib/db.ts";
import { applyResearch, RESEARCH_VERSION } from "../lib/enrich.ts";
import { parseOsmVenues, osmBox } from "../lib/sources.ts";
import { merge, reachable, researchSource, scoreVenue, readyUntil, prune } from "../lib/venues.ts";
import { supplyReport } from "../lib/report.ts";
import type { Venue, Signal } from "../lib/types.ts";

const day = 864e5;
const now = Date.now();
const at = new Date(now).toISOString();
const url = "https://hall.example/jobs";
const signal: Signal = { kind: "new", source: "fsa", title: "Awaiting inspection", at, url, ref: "1" };
function venue(id = "hall"): Venue {
  return {
    id, name: "Jade Hall", nameKey: "jadehall", firstSeen: at, updatedAt: at, signals: [{ ...signal }], sector: "events",
    placeFrom: "premises", address: "1 Example Road", lat: 51.51, lon: -0.12, postcode: "W1F 8JB",
    contact: { website: url, email: "jobs@hall.example", checkedAt: at, mailDomain: "hall.example" },
  };
}

test("map fixtures include hospitality, skip closed places and keep unchecked addresses out of contact", () => {
  const tags = [{ tourism: "hotel", rooms: "170" }, { amenity: "pub" }, { amenity: "bar" }, { amenity: "restaurant" },
    { amenity: "cafe" }, { amenity: "fast_food" }, { amenity: "pub", closed: "yes" },
    { tourism: "hotel", end_date: "2020-01-01" }, { amenity: "bar", disused: "yes" }];
  const elements = tags.map((t, id) => ({ id, type: "node", lat: 51.51, lon: -0.12,
    tags: { ...t, name: "Jade Hall", email: id ? "info@gmail.com" : "jobs@hall.example", website: "hall.example" } }));
  const found = parseOsmVenues({ elements });
  assert.deepEqual(found.map(f => f.signal.title), ["Hotel", "Pub", "Bar", "Restaurant", "Café", "Takeaway"]);
  assert.equal(found[1].contact?.email, undefined);
  const v = merge({ ...venue(), signals: [], contact: undefined }, found[0], "W1F", new Date());
  assert.equal(v.mapEmail, "jobs@hall.example");
  assert.equal(v.contact?.website, "https://hall.example");
  assert.equal(v.contact?.email, undefined);
  assert.equal(researchSource(v), "osm");
  assert.equal(reachable({ ...v, contact: venue().contact }), false);
  assert.ok(scoreVenue(v) > scoreVenue({ ...v, capacity: 5 }));
  assert.equal(new Set(Array.from({ length: 36 }, (_, i) => osmBox(new Date(now + i * day)))).size, 36);
});

test("dated events exclude cancellations, other branches and stale events", () => {
  const event = { "@type": "MusicEvent", name: "Winter dance", startDate: new Date(now + day).toISOString() };
  const events = [event, { ...event, name: "Cancelled", eventStatus: "https://schema.org/EventCancelled" },
    { ...event, name: "Old", startDate: "2020-01-01" }, { ...event, name: "Elsewhere", location: { address: { postalCode: "E1 7BH" } } }];
  const html = '<script type="application/ld+json">' + JSON.stringify(events) + '</script><h2>Opening hours</h2><h1>Just reopened</h1>';
  const result = announcementsIn(html, url, now, "W1F 8JB");
  assert.deepEqual(result.map(s => [s.title, s.kind, s.url]), [["Winter dance", "event", url], ["Just reopened", "new", url]]);
});

test("an undated vacancy expires even after removal and rediscovery", () => {
  const jobs = jobsIn("<h2>We're hiring a sous chef</h2><p>Send a speculative CV</p>", url, now);
  assert.equal(jobs.length, 1);
  const r = { jobs, site: { agency: false, eventStaffing: false }, people: [], contact: {} };
  const v = applyResearch(venue(), r, null, new Date(now));
  applyResearch(v, r, null, new Date(now + 15 * day));
  assert.equal(v.signals.at(-1)?.at, at);
  applyResearch(v, { ...r, jobs: [] }, null, new Date(now + 20 * day));
  applyResearch(v, r, null, new Date(now + 31 * day));
  assert.deepEqual(v.signals, [signal]);
  const later = new Date(now + 121 * day);
  merge(v, { name: v.name, signal: { ...signal, at: later.toISOString() } }, "W1F", later);
  assert.equal(prune(v, later.getTime())?.signals[0].kind, "venue");
});

test("ready needs evidence, premises and fresh checked domain, with no fail-open DNS", async t => {
  const v = venue();
  assert.ok(reachable(v));
  assert.equal(readyUntil(v, now + 22 * day), null);
  assert.equal(reachable({ ...v, address: undefined }), false);
  assert.equal(reachable({ ...v, signals: [{ ...signal, url: undefined }] }), false);
  assert.equal(reachable({ ...v, contact: { ...v.contact, email: "jobs@unrelated.example" } }), false);
  t.mock.method(globalThis, "fetch", async () => { throw Error("DNS unavailable"); });
  assert.deepEqual(await allDeliverable(["jobs@dns-outage.example"], now + 5000), []);
});

test("research takes turns across sources, including registered offices, and waits to retry failures", async () => {
  const db = memoryDb();
  const office = { ...venue("office"), placeFrom: "office" as const, signals: [{ ...signal, source: "companies-house" as const }] };
  const stalled = applyResearch(venue("stalled"), { contact: {}, people: [] }, null, new Date(now - 20 * day));
  await db.saveVenues([office, stalled, venue("fsa1"), venue("fsa2"),
    { ...venue("map"), signals: [{ ...signal, source: "osm", kind: "venue" }] }]);
  const due = await db.venuesToEnrich(new Date(now - 14 * day).toISOString(), 10, RESEARCH_VERSION);
  assert.deepEqual(due.map(v => v.id), ["office", "fsa1", "map", "fsa2"]);
});

test("sample covers only ready venues and counts each source once per venue", () => {
  const report = supplyReport(() => 0);
  for (let i = 0; i < 40; i++) report.add({ ...venue(String(i)), signals: [signal, signal] });
  report.add({ ...venue(), contact: undefined });
  assert.equal(report.sample().length, 30);
  assert.equal(report.totals.ready, 40);
  assert.equal(report.totals.bySource.fsa, 40);
  assert.equal(report.totals.excluded["awaiting research"], 1);
});

test("robots denial on redirect stops the destination request", async t => {
  const requests: string[] = [];
  t.mock.method(venueTransport, "get", async (u: string) => {
    requests.push(u);
    if (u.endsWith("robots.txt")) return new Response("User-agent: *\nDisallow: /private");
    return new Response("", { status: 301, headers: { location: "https://redirect.example/private" } });
  });
  assert.equal(await page("https://start.example/", Date.now() + 3000), null);
  assert.ok(!requests.includes("https://redirect.example/private"));
});

test("approved external careers host contributes vacancies only, never its inbox", async t => {
  process.env.CAREERS_HOSTS = "careers.example";
  t.after(() => delete process.env.CAREERS_HOSTS);
  const requests: string[] = [];
  t.mock.method(venueTransport, "get", async (u: string) => {
    requests.push(u);
    if (u.endsWith("robots.txt")) return new Response("", { status: 404 });
    const body = u.includes("careers.example") ?
      '<h1>Jade Hall</h1><p>Now hiring: bartenders</p>jobs@careers.example' :
      '<title>Jade Hall</title>London W1F 8JB<a href="https://careers.example/jobs">Vacancies</a><a href="https://blocked.example/jobs">Jobs</a>';
    return new Response(body, { headers: { "content-type": "text/html" } });
  });
  const r = await research("Jade Hall", { website: "https://jadehall.example/", near: "W1F 8JB", deep: true, linkedOnly: true });
  assert.equal(r.jobs?.[0]?.url, "https://careers.example/jobs");
  assert.equal(r.contact.email, undefined);
  assert.ok(!requests.some(u => u.includes("blocked.example")));
});
