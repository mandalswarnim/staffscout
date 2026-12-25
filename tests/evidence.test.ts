import { test } from "node:test";
import assert from "node:assert/strict";
import { announcementsIn, jobsIn, ownSite, rankEmail, research } from "../lib/contacts.ts";
import { applyResearch } from "../lib/enrich.ts";
import { db } from "../lib/db.ts";
import { nextTile } from "../lib/nightly.ts";
import { fromAds, likelyClient, parseFsa, parseOsmVenues, recentEntries } from "../lib/sources.ts";
import { venueTransport } from "../lib/venue-fetch.ts";
import type { Venue } from "../lib/types.ts";

// Every venue here is made up. The layouts are the ones seen on real sites.
const now = Date.parse("2026-12-14T09:00:00Z"); // a Monday
const careers = "https://www.lumenrooms.co.uk/careers/";
const titles = (html: string, url = careers) => jobsIn(html, url, now).map((j) => j.title);
const events = (html: string, url = "https://www.lumenrooms.co.uk/whats-on") => announcementsIn(html, url, now).filter((s) => s.kind === "event").map((s) => [s.title, s.at.slice(0, 10)]);

test("a booking or listing site is refused by its whole domain, not by letters inside a venue's name", () => {
  for (const u of ["https://www.booking.com/x", "https://facebook.com/lumen", "https://m.facebook.com/lumen", "https://www.opentable.co.uk/r/lumen"]) assert.equal(ownSite(u), false, u);
  for (const u of ["https://www.firmdalehotels.com", "https://www.radissonhotels.com", "https://theabingdon.co.uk", "https://www.freedombarsoho.com"]) assert.equal(ownSite(u), true, u);
});

test("vacancies are read from headings, lists and plain boxes when an advert follows", () => {
  assert.deepEqual(titles("<h2>Chef de Partie</h2><p>£15 per hour, full time. Apply now.</p><h2>Our story</h2>"), ["Chef de Partie"]);
  assert.deepEqual(titles("<h1>Current vacancies</h1><ul><li>Kitchen Porter</li><li>Waiter / Waitress</li></ul>"), ["Kitchen Porter", "Waiter / Waitress"]);
  assert.deepEqual(titles("<div><span>PART TIME BAR STAFF</span></div><div>Previous experience needed. Send your CV.</div>"), ["Part time bar staff"]);
  // A line inviting anyone to write in does not cancel a real vacancy above it.
  assert.deepEqual(titles("<h3>Sous Chef</h3><p>48 hours per week, apply by email.</p><p>Nothing for you? Register your interest.</p>"), ["Sous Chef"]);
});

test("menus, forms, stories, closed roles and other cities are not vacancies", () => {
  const none = [
    "<h2>Careers</h2><p>No current vacancies.</p><h3>Chef de Partie</h3><p>Apply</p>",
    "<form><label>Position</label><select><option>Chef</option><option>Waiter</option></select> Apply</form>",
    "<h2>Meet the team</h2><h3>Head Chef</h3><p>I joined in 2019, full time.</p>",
    "<h3>Bartender</h3><p>Applications are closed.</p>",
    "<h3>Bar Staff</h3><p>Manchester. Full time, apply now.</p>",
    "<h3>Chef</h3><p>We are proud of our kitchen.</p>",
    "<p>We are always looking for talented people. Register your interest.</p>",
  ];
  for (const html of none) assert.deepEqual(titles(html), [], html);
  assert.deepEqual(titles("<h3>Chef de Partie</h3><p>Apply now</p>", "https://www.lumenrooms.co.uk/blog/careers"), []);
});

test("an event in a page's own words counts only when its date fits this year", () => {
  assert.deepEqual(events("<h3>New Year's Eve Party</h3><p>Thursday 31 December</p><p>DJs until late</p>"), [["New Year's Eve Party", "2026-12-31"]]);
  assert.deepEqual(events("<h3>Burns Night Supper Club</h3><p>9 January 2027</p>"), [["Burns Night Supper Club", "2027-01-09"]]);
  // 31 December fell on a Wednesday in 2025: last year's page.
  assert.deepEqual(events("<h3>New Year's Eve Party</h3><p>Wednesday 31 December</p>"), []);
  assert.deepEqual(events("<h3>New Year's Eve Party</h3><p>31 December</p>"), [], "no year and no weekday");
  assert.deepEqual(events("<h3>New Year's Eve Party</h3><p>Saturday 19 December</p>"), [], "someone else's date");
  assert.deepEqual(events("<h3>Winter Ball</h3><p>14 December 2026</p>"), [], "already today");
});

test("opening hours and everyday listings are not events", () => {
  assert.deepEqual(events("<h3>Opening hours</h3><p>Thursday 31 December (New Year's Eve): 9am to 6pm</p><p>Friday 1 January (New Year's Day): 10am to 6pm</p>"), []);
  assert.deepEqual(events("<p>New Year's Eve</p><p>Thursday 31 December</p><p>Closed</p>"), []);
  assert.deepEqual(events("<h3>Dinner menu</h3><p>Book now</p><p>New Year's Day</p><p>Friday 1 January</p><p>12:00 to 00:00</p>"), []);
  assert.deepEqual(events("<p>New Year's Eve Dinner · Thu 31 December 2026 →</p>"), [["New Year's Eve Dinner", "2026-12-31"]]);
  assert.deepEqual(events("<h3>Quiz party</h3><p>Tuesday 5 January</p>"), []);
  const ld = (name: string) => `<script type="application/ld+json">${JSON.stringify({ "@type": "Event", name, startDate: "2027-01-08T19:00:00Z" })}</script>`;
  assert.deepEqual(events(ld("Arsenal v Spurs screening")), []);
  assert.deepEqual(events(ld("Jazz duo")), []);
  assert.deepEqual(events(ld("Winter beer festival")), [["Winter beer festival", "2027-01-08"]]);
});

test("a first-seen date is marked, and kept when the venue is read again", () => {
  const [undated] = jobsIn("<h2>Sous Chef</h2><p>Apply now</p>", careers, now);
  const [dated] = jobsIn(`<script type="application/ld+json">{"@type":"JobPosting","title":"Sous Chef","datePosted":"2026-12-10"}</script>`, careers, now);
  assert.equal(undated.observed, true);
  assert.equal(dated.observed, undefined);
  const v: Venue = { id: "a", name: "Lumen Rooms", nameKey: "lumenrooms", sector: "restaurant", signals: [], firstSeen: "2026-12-14T09:00:00Z", updatedAt: "2026-12-14T09:00:00Z" };
  const read = (v: Venue, at: string) => applyResearch(v, { contact: { website: "https://www.lumenrooms.co.uk" }, people: [], site: { agency: false, eventStaffing: false }, jobs: [{ ...undated, at }] }, null, new Date(at));
  const again = read(read(v, "2026-12-14T09:00:00.000Z"), "2026-12-20T09:00:00.000Z");
  const job = again.signals.find((s) => s.kind === "hiring")!;
  assert.deepEqual([job.observed, job.at], [true, "2026-12-14T09:00:00.000Z"]);
  assert.equal("context" in job, false, "page text around a job is never stored");
  const [ad] = fromAds([{ id: "1", title: "Chef", company: "Lumen Rooms", location: "London", created: "", url: "https://x.test" }], "reed");
  assert.equal(ad.signal.observed, true);
});

test("a failed map area is tried again the next day, then less often, without blocking the others", async () => {
  const day = (n: number) => new Date(Date.UTC(2026, 11, 14 + n));
  const first = (await nextTile(day(0)))!;
  await first.finish(false);
  const retry = (await nextTile(day(1)))!;
  assert.equal(retry.tile, first.tile);
  await retry.finish(false);
  const other = (await nextTile(day(2)))!;
  assert.notEqual(other.tile, first.tile);
  await other.finish(true);
  const third = (await nextTile(day(3)))!;
  assert.equal(third.tile, first.tile);
  await third.finish(true);
  assert.equal((await db().osmSchedule()).find((t) => t.tile === first.tile)?.failures, 0);
});

/** Serves a made-up site and researches it as a mapped venue. */
async function read(t: any, pages: Record<string, string>, name: string, near: string, street?: string) {
  process.env.CONTACT_LOOKUP = "on";
  t.after(() => { process.env.CONTACT_LOOKUP = "off"; });
  t.mock.method(globalThis, "fetch", async (u: string) => String(u).includes("dns-query") || String(u).includes("dns.google")
    ? Response.json({ Status: 0, Answer: [{ type: 15, data: "10 mail.test." }] }) : new Response("", { status: 404 }));
  t.mock.method(venueTransport, "get", async (url: string) => {
    const u = new URL(url);
    const html = pages[u.pathname];
    return html ? new Response(`<title>${name}</title>${html}`, { headers: { "content-type": "text/html" } }) : new Response("", { status: 404 });
  });
  return research(name, { website: "https://www.lumenrooms.co.uk", mapped: true, near, street, linkedOnly: true, deep: true, timeoutMs: 12_000 });
}

test("a small London group's general inbox is used and marked as shared", async (t) => {
  const r = await read(t, { "/": "Lumen Rooms, London. Soho W1D 4DH and Hackney E8 3DP. info@lumenrooms.co.uk" }, "Lumen Rooms", "E8 3DP");
  assert.deepEqual([r.contact.email, r.contact.central], ["info@lumenrooms.co.uk", true]);
});

test("a group with sites outside London, or another branch's inbox, is not guessed at", async (t) => {
  const r = await read(t, { "/": "Lumen Rooms, London. Hackney E8 3DP and Leeds LS1 4DY. info@lumenrooms.co.uk soho@lumenrooms.co.uk" }, "Lumen Rooms", "E8 3DP");
  assert.equal(r.contact.email, undefined);
});

test("the venue's own site is kept when the map's postcode is next door, but not when it is elsewhere", async (t) => {
  const site = { "/": "Lumen Rooms, 4 James Street, London W1U 1DS. info@lumenrooms.co.uk" };
  assert.equal((await read(t, site, "Lumen Rooms", "W1U 1DU")).contact.email, "info@lumenrooms.co.uk");
  assert.equal((await read(t, site, "Lumen Rooms", "SE1 9PF")).contact.email, undefined);
});

test("the map import keeps places that could use temporary staff and can be researched", () => {
  const at = { type: "node", lat: 51.51, lon: -0.12 }, website = "https://www.lumenrooms.co.uk";
  const kept = parseOsmVenues({ elements: [
    { ...at, id: 1, tags: { name: "Lumen Rooms", amenity: "restaurant", website } },
    { ...at, id: 2, tags: { name: "Lumen Tavern", amenity: "pub" } },
    { ...at, id: 3, tags: { name: "Lumen Coffee", amenity: "cafe", website } },
    { ...at, id: 4, tags: { name: "Lumen Fried", amenity: "fast_food", website } },
    { ...at, id: 5, tags: { name: "Lumen Hotel", tourism: "hotel", website } },
  ] }).filter(likelyClient).map((f) => f.name);
  assert.deepEqual(kept, ["Lumen Rooms", "Lumen Hotel"]);
});

test("a sister venue's event, or a hotel's, is not credited to this one", () => {
  const at = (html: string, venue: string, shared = false) => announcementsIn(html, "https://www.lumenhotel.co.uk/whats-on", now, undefined, venue, shared).map((s) => s.title);
  const sister = "<h3>New Year's Eve party at The Copper Lantern</h3><p>Thursday 31 December</p>";
  assert.deepEqual(at(sister, "The Pewter Finch"), []);
  assert.equal(at(sister, "The Copper Lantern").length, 1);
  assert.deepEqual(at("<h3>Hotel New Year's Eve Gala</h3><p>31 December 2026</p>", "Lumen Bar", true), []);
  assert.equal(at("<h3>Lumen Bar New Year's Eve party</h3><p>31 December 2026</p>", "Lumen Bar", true).length, 1);
});

test("a vacancy page nobody has touched for a year, or with pay from years ago, is not a vacancy", () => {
  const page = (edited: string, pay = "£14 per hour") => titles(`<meta property="article:modified_time" content="${edited}T10:00:00Z"><h2>Kitchen Porter</h2><p>${pay}. Apply now.</p>`);
  assert.deepEqual(page("2023-06-13"), []);
  assert.deepEqual(page("2026-11-02"), ["Kitchen Porter"]);
  assert.deepEqual(page("2026-11-02", "Up to £8.00 per hour"), []);
});

test("register entries already inspected, or waiting for years, are left out", () => {
  const row = (FHRSID: number, more = {}) => ({ FHRSID, BusinessName: `Lumen Rooms ${FHRSID}`, PostCode: "W1D 4DH", AddressLine1: "12 Greek St", ...more });
  const found = parseFsa({ establishments: [row(2028585), row(2001722), row(1522904), row(1977066, { NewRatingPending: true })] }, 1);
  assert.deepEqual(recentEntries(found).map((f) => f.signal.ref), ["2028585", "2001722"]);
});

test("each date in a listing goes with its own event", () => {
  const list = "<p>Thursday 31 December</p><h3>New Year's Eve Party</h3><p>Friday 1 January</p><h3>Lantern Birthday Party</h3><p>Saturday 2 January</p><h3>Drag Brunch</h3><p>Saturday 2 January</p><h3>Pop Party</h3><p>Sunday 3 January</p><h3>Roast</h3>";
  assert.deepEqual(events(list), [["New Year's Eve Party", "2026-12-31"], ["Lantern Birthday Party", "2027-01-01"], ["Pop Party", "2027-01-02"]]);
  const twice = "<b>31</b><b>Dec</b><h3>New Year's Eve Party</h3><p>Thursday 31 December</p><b>1</b><b>Jan</b><h3>Quiz</h3><p>Friday 1 January</p>";
  assert.deepEqual(events(twice), [["New Year's Eve Party", "2026-12-31"]]);
});

test("an event beside another branch's address, or a stranger's own mailbox, is not used", () => {
  const party = "<h3>New Year's Eve: The Party</h3><p>Thursday 31 December</p><p>Copper Yard, London EC2A 3PT</p>";
  assert.equal(announcementsIn(party, "https://www.lumenrooms.co.uk/whats-on", now, "SE1 1TL", "Lumen Rooms").length, 0);
  assert.equal(announcementsIn(party, "https://www.lumenrooms.co.uk/whats-on", now, "EC2A 3PT", "Lumen Rooms").length, 1);
  assert.equal(rankEmail("robin.example@lumenrooms.co.uk", "Lumen Rooms"), 9);
  assert.ok(rankEmail("events.team@lumenrooms.co.uk", "Lumen Rooms") < 9);
});
