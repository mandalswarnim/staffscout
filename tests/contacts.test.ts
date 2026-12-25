import { venueTransport } from "../lib/venue-fetch.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeCfEmail, domainGuesses, extract, inLondon, peopleIn, rankEmail, research, safeUrl, ukPhone, venueEmail } from "../lib/contacts.ts";
import { applyResearch } from "../lib/enrich.ts";
import { absorb } from "../lib/collect.ts";
import { handle } from "../lib/brain.ts";
import { db } from "../lib/db.ts";
import { ctx } from "./helpers.ts";
import type { Venue } from "../lib/types.ts";
import type { Found } from "../lib/sources.ts";

test("hidden and structured emails on the venue's own site are found", () => {
  // Cloudflare's encoding of "jobs@lumen.co.uk" with key 0x2a.
  const cf = "2a" + [..."jobs@lumen.co.uk"].map((c) => (c.charCodeAt(0) ^ 0x2a).toString(16).padStart(2, "0")).join("");
  assert.equal(decodeCfEmail(cf), "jobs@lumen.co.uk");
  assert.equal(extract(`<a data-cfemail="${cf}">[email protected]</a>`, "lumen.co.uk").email, "jobs@lumen.co.uk");
  assert.equal(extract("<p>Write to events [at] lumen [dot] co [dot] uk</p>", "lumen.co.uk").email, "events@lumen.co.uk");
  const ld = `<script type="application/ld+json">{"@type":"Restaurant","telephone":"020 7946 0101","email":"mailto:info@lumen.co.uk"}</script>`;
  assert.deepEqual([extract(ld, "lumen.co.uk").email, extract(ld, "lumen.co.uk").phone], ["info@lumen.co.uk", "020 7946 0101"]);
  assert.equal(extract("bookings@gmail.com logo@2x.png", "lumen.co.uk").email, undefined, "never a third-party address");
  assert.equal(extract('<a href="https://www.instagram.com/lumendining/">ig</a>', "lumen.co.uk").instagram, "https://instagram.com/lumendining");
});

test("named managers are read from the venue's pages, hiring roles first", () => {
  const html = `<h3>Meet the team</h3><p>Tom Baker, Head Chef</p><p>General Manager: Maria Rossi</p>
    <script type="application/ld+json">{"@type":"Person","name":"Jo Lee","jobTitle":"HR Manager"}</script><p>Our Restaurant Manager</p>`;
  assert.deepEqual(peopleIn(html).map((p) => `${p.name} (${p.role})`), ["Jo Lee (HR Manager)", "Maria Rossi (General Manager)", "Tom Baker (Head Chef)"]);
});

test("only public websites are fetched", () => {
  assert.equal(safeUrl("https://www.lumen.co.uk/contact"), true);
  for (const bad of ["http://127.0.0.1/", "http://localhost:3000/", "https://lumen.co.uk:8443/", "file:///etc/passwd", "http://metadata.internal/"]) {
    assert.equal(safeUrl(bad), false, bad);
  }
  assert.ok(domainGuesses("Lumen Dining Ltd", true).includes("lumendininglondon.co.uk"));
  assert.ok(!domainGuesses("Lumen Dining Ltd").includes("lumendininglondon.co.uk"), "the quick lookup stays small");
});

test("overnight research is kept on the venue and used by the chat without a live lookup", async (t) => {
  const now = new Date();
  const v: Venue = { id: "x", name: "Lumen", nameKey: "lumen", sector: "restaurant", signals: [], firstSeen: "", updatedAt: "",
    people: [{ name: "Ana Silva", role: "Director", source: "Companies House" }] };
  applyResearch(v, { contact: { website: "https://lumen.co.uk", email: "jobs@lumen.co.uk" }, people: [{ name: "Maria Rossi", role: "General Manager", source: "venue website" }] },
    { number: "15000001", people: [{ name: "Ana Silva", role: "Director", source: "Companies House" }] }, now);
  assert.equal(v.contact?.checkedAt, now.toISOString());
  assert.deepEqual(v.people?.map((p) => p.name), ["Maria Rossi", "Ana Silva"], "website manager first, no duplicates");
  assert.equal(v.limitedCompany, true);

  // A researched venue in the store: "pitch" answers from it and never fetches the website.
  const SOHO = { lat: 51.5137, lon: -0.1362 };
  const found: Found[] = ["Lumen Rooms", "Ember Hall", "Juniper Bar", "Kettle Yard", "Saffron Lane"].map((name, i) => ({
    name, sector: "restaurant", postcode: "W1F 8JB", ...SOHO, placeFrom: "premises",
    signal: { kind: "new", source: "fsa", ref: `c${i}`, title: "New premises", at: now.toISOString() },
  }));
  await absorb(found, found.map(() => "W1F"), now);
  const [stored] = await db().venuesByKeys(["lumenrooms"]);
  await db().saveVenues([applyResearch(stored, { contact: { website: "https://lumenrooms.co.uk", email: "jobs@lumenrooms.co.uk" }, people: [] }, null, now)]);

  delete process.env.CONTACT_LOOKUP;
  const fetched: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    fetched.push(String(url));
    return new Response("{}", { status: 500 });
  });
  const u = await ctx("user_enriched", "org_enriched");
  await handle(u, "chefs in soho");
  const i = (await db().getSearch("org_enriched", "user_enriched")).leads.findIndex((l) => l.company === "Lumen Rooms");
  const reply = await handle(u, `pitch ${i + 1}`);
  assert.match(reply, /jobs@lumenrooms\.co\.uk/);
  assert.equal(fetched.filter((f) => f.includes("lumenrooms")).length, 0, "no website fetch at text time");
  process.env.CONTACT_LOOKUP = "off";
});

test("sports, youth and members' clubs are not leads; only real nightclubs count as security", async () => {
  const { parseFsa } = await import("../lib/sources.ts");
  const fsa = (names: string[]) =>
    parseFsa({ establishments: names.map((n, i) => ({ FHRSID: i, BusinessName: n, PostCode: "E1 6AN" })) }, 7843).map((f) => `${f.name}:${f.sector}`);
  assert.deepEqual(fsa(["Riverside Youth Club", "Sanderstead Cricket Club", "Society Members Club", "Sushiclub", "XOYO Nightclub"]), [
    "Sushiclub:restaurant",
    "XOYO Nightclub:security",
  ]);
});

test("a web search finds the venue's own site, never a listing site", async (t) => {
  const { searchWebsite } = await import("../lib/contacts.ts");
  process.env.BRAVE_STORAGE_RIGHTS = "yes";
  process.env.BRAVE_SEARCH_API_KEY = "test";
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ web: { results: [{ url: "https://www.tripadvisor.co.uk/x" }, { url: "https://www.opentable.co.uk/y" }, { url: "https://www.lumen.london/menu" }] } }),
  );
  assert.deepEqual(await searchWebsite("Lumen"), ["https://www.lumen.london/menu"], "the venue's own page, listings skipped");
  delete process.env.BRAVE_STORAGE_RIGHTS;
  delete process.env.BRAVE_SEARCH_API_KEY;
  assert.deepEqual(await searchWebsite("Lumen"), [], "off without a key");
});

test("a venue's address on its group's domain counts; strangers' and free mailboxes don't", () => {
  assert.equal(venueEmail("soho@firmdale.com", "www.firmdalehotels.com", "thesohohotel"), true, "the hotel group's own domain");
  assert.equal(venueEmail("london@raffles.com", "www.raffles.com"), true);
  assert.equal(venueEmail("hello@webdesignco.co.uk", "www.lumen.co.uk", "lumen"), false, "the web designer");
  assert.equal(venueEmail("bob@gmail.com", "www.lumen.co.uk", "lumen"), false);
  assert.equal(venueEmail("lumenbookings@gmail.com", "www.lumen.co.uk", "lumen"), false, "never a free mailbox, even one named after the venue");
  assert.equal(venueEmail("noreply@lumen.co.uk", "www.lumen.co.uk", "lumen"), false);
  const html = `<p>Group office: info@firmdale.com. Press: press@firmdale.com. The Soho Hotel: soho@firmdale.com</p>`;
  assert.equal(extract(html, "www.firmdalehotels.com", "The Soho Hotel").email, "soho@firmdale.com", "this venue's inbox over the group's");
});

test("the hiring inbox wins, then a named manager, then the general inbox; bookings and legal come last", () => {
  const people = [{ name: "Maria Rossi", role: "General Manager", source: "venue website" }];
  const order = ["privacy@lumen.co.uk", "reservations@lumen.co.uk", "info@lumen.co.uk", "events@lumen.co.uk", "maria.rossi@lumen.co.uk", "careers@lumen.co.uk"]
    .sort((a, b) => rankEmail(a, "Lumen", people) - rankEmail(b, "Lumen", people));
  assert.deepEqual(order, ["careers@lumen.co.uk", "maria.rossi@lumen.co.uk", "events@lumen.co.uk", "info@lumen.co.uk", "reservations@lumen.co.uk", "privacy@lumen.co.uk"]);
  assert.equal(rankEmail("jobs.london@lumen.co.uk"), 0);
});

test("only UK phone numbers; placeholders and foreign numbers are dropped", () => {
  for (const ok of ["020 7559 3000", "+44 (0)20 7559 3000", "+4402037471000", "08000129113", "07700 900123"]) assert.equal(ukPhone(ok), ok, ok);
  for (const bad of ["+911139555055", "+99 (0) 101 0000 888", "0000 000 0000", "12345", "020 0000 0000"]) assert.equal(ukPhone(bad), undefined, bad);
  const html = `<a href="tel:+911139555055">Delhi</a><p>Call us on 020 7559 3000</p>`;
  assert.equal(extract(html, "lumen.co.uk").phone, "020 7559 3000");
});

test("a namesake outside London is not the venue", async (t) => {
  assert.equal(inLondon("The Claridges, Aurangzeb Road, New Delhi. Call +91 11 3955 5055"), false);
  assert.equal(inLondon("Italian restaurants near you. Book a table.", true), true, "a chain's page with no address");
  assert.equal(inLondon("Windmill. Book a table."), false, "a single venue must show a London address");
  assert.equal(inLondon("Head office: Green Park, Reading RG6 1PT. 0118 935 6700", true), true, "a national caterer's head office");
  assert.equal(inLondon("49 Frith St, W1D 4SG"), true);
  assert.equal(inLondon("Call 020 7559 3000"), true);
  delete process.env.CONTACT_LOOKUP;
  const site = (body: string) => new Response(`<html><head><title>Lumen Rooms</title></head><body>${body}</body></html>`, { headers: { "content-type": "text/html" } });
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const u = String(url);
    if (u.includes("dns-query")) return Response.json({ Status: u.includes("lumenrooms.com") || u.includes("lumenrooms.co.uk") ? 0 : 3, Answer: [{ type: 15, data: "10 mx.example." }] });
    if (u.startsWith("https://www.lumenrooms.co.uk")) return site("Lumen Rooms, The Promenade, Llandudno LL30 1AP. 01492 877466. hello@lumenrooms.co.uk");
    if (u.startsWith("https://www.lumenrooms.com")) return site(`Lumen Rooms, 12 Greek St, London W1D 4DH. <a href="/careers">Jobs</a> ${u.endsWith("/careers") ? "jobs@lumenrooms.com" : "info@lumenrooms.com"}`);
    return new Response("", { status: 404 });
  });
  t.mock.method(venueTransport, "get", (url: string) => fetch(url));
  const r = await research("Lumen Rooms", { timeoutMs: 3000 });
  assert.equal(r.contact.website, "https://www.lumenrooms.com");
  assert.equal(r.contact.email, "jobs@lumenrooms.com", "the London site, and its careers inbox over info@");
  process.env.CONTACT_LOOKUP = "off";
});

test("domain guesses keep 'group' when the name is too short without it, and try .co", () => {
  assert.ok(domainGuesses("ETM Group").includes("etmgroup.co.uk"));
  assert.ok(domainGuesses("Padella", true).includes("padella.co"));
  assert.ok(domainGuesses("Claridge's").includes("claridges.co.uk"));
});

test("venues researched by an older version are researched again, best first", async () => {
  const { RESEARCH_VERSION } = await import("../lib/enrich.ts");
  const now = new Date();
  const at = now.toISOString();
  const mk = (id: string, score: number, contact: Venue["contact"]): Venue => ({
    id, name: id, nameKey: id, sector: "restaurant", signals: [{ kind: "new", source: id === "ver-office" ? "companies-house" : "fsa", ref: id, title: "New", at }], firstSeen: at, updatedAt: at, score, contact,
  });
  await db().saveVenues([
    mk("ver-old", 98, { checkedAt: at, email: "info@namesake.in" }),
    mk("ver-office", 99, undefined),
    mk("ver-new", 97, { checkedAt: at, v: RESEARCH_VERSION }),
  ]);
  const month = new Date(now.getTime() - 30 * 864e5).toISOString();
  const ids = (await db().venuesToEnrich(month, 500, RESEARCH_VERSION)).map((v) => v.id);
  assert.ok(ids.includes("ver-old"), "older research is redone");
  assert.ok(!ids.includes("ver-new"), "this version's research is kept for a month");

  assert.ok(ids.includes("ver-office"), "companies get research before they have premises");

  const redone = applyResearch(mk("ver-old", 98, { checkedAt: at, email: "info@namesake.in", phone: "+911139555055" }), { contact: {}, people: [] }, null, now);
  assert.equal(redone.contact?.email, undefined, "a namesake's email from older research is dropped");
  assert.equal(redone.contact?.phone, undefined, "and its foreign phone");
  assert.equal(redone.contact?.v, RESEARCH_VERSION);
});

test("names in titles match through accents, entities, areas and 'by …' suffixes", async () => {
  const { nameForms } = await import("../lib/contacts.ts");
  assert.ok(nameForms("The Clermont Victoria").includes("the clermont"));
  assert.ok(nameForms("The Sanderson by Morgans Original").includes("sanderson"));
  assert.ok(nameForms("GAUCHO Restaurants").includes("gaucho"));
  assert.ok(domainGuesses("The Clermont Victoria").includes("theclermont.co.uk"));
  assert.ok(domainGuesses("Hotel Café Royal").includes("hotelcaferoyal.com"));
});

test("a page pointing outside London isn't a London venue, even if it mentions London", () => {
  assert.equal(inLondon("The Imperial, The Promenade, Llandudno LL30 1AP. 01492 877466. Trains from London Euston."), false);
  assert.equal(inLondon("Firmdale Hotels: Soho Hotel, 4 Richmond Mews, W1D 3DH. Also in New York."), true);
});

test("another city's inbox and investor or loyalty inboxes come last", () => {
  const pick = (list: string[], venue = "") => list.sort((a, b) => rankEmail(a, venue) - rankEmail(b, venue))[0];
  assert.equal(pick(["events.rome@thehox.com", "shoreditch@thehox.com"], "The Hoxton Shoreditch"), "shoreditch@thehox.com");
  assert.equal(pick(["investor@pizzaexpress.com", "info@pizzaexpress.com"]), "info@pizzaexpress.com");
  assert.equal(pick(["hrsystemsupport.usa@sodexo.com", "uk.enquiries@sodexo.com"]), "uk.enquiries@sodexo.com");
});

test("rival staffing agencies and care or office employers are never leads", async () => {
  const { notAClient } = await import("../lib/score.ts");
  for (const n of ["Berkeley Scott", "Houston & Hawkes", "Change Hospitality", "Forbes Nannies", "Barchester Healthcare", "Bupa", "Sopra Steria"]) assert.equal(notAClient(n), true, n);
  for (const n of ["The Soho Hotel", "Padella", "Hotel Cafe Royal", "Gaucho Restaurants", "Third Space"]) assert.equal(notAClient(n), false, n);
});

test("an American namesake is not the venue, and investor or press inboxes are never used", () => {
  assert.equal(inLondon("Hotel Clermont, 789 Ponce de Leon Ave, Atlanta. (404) 874-8611"), false);
  assert.equal(extract("<p>investor@pizzaexpress.com press@pizzaexpress.com</p>", "www.pizzaexpress.com", "Pizza Express").email, undefined);
});

test("Google Maps gives the venue's own site and London address; a namesake elsewhere is skipped", async (t) => {
  const { findPlace } = await import("../lib/contacts.ts");
  process.env.PLACES_STORAGE_RIGHTS = "yes";
  process.env.GOOGLE_PLACES_API_KEY = "test";
  let body: any;
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    body = JSON.parse(String(init.body));
    return Response.json({
      places: [
        { displayName: { text: "The Clermont" }, formattedAddress: "Hagley Rd, Birmingham B16 8LB, UK", location: { latitude: 52.4, longitude: -1.9 }, websiteUri: "https://brum.example.co.uk" },
        { displayName: { text: "The Clermont, Victoria" }, formattedAddress: "Terminus Pl, London SW1V 1JR, UK", location: { latitude: 51.4955, longitude: -0.1441 },
          websiteUri: "https://www.theclermont.co.uk/victoria?utm_source=gmb", nationalPhoneNumber: "020 7834 8123", businessStatus: "OPERATIONAL" },
      ],
    });
  });
  const p = await findPlace("The Clermont Victoria");
  assert.equal(body.regionCode, "GB");
  assert.equal(p?.postcode, "SW1V 1JR");
  assert.equal(p?.website, "https://www.theclermont.co.uk/victoria?utm_source=gmb");
  assert.equal(p?.phone, "020 7834 8123");

  const v: Venue = { id: "cl", name: "The Clermont Victoria", nameKey: "clermontvictoria", sector: "hotel", signals: [], firstSeen: "", updatedAt: "", placeFrom: "area" };
  applyResearch(v, { contact: { email: "victoria@theclermont.co.uk" }, people: [], place: p }, null, new Date());
  assert.deepEqual([v.postcode, v.outcode, v.placeFrom], ["SW1V 1JR", "SW1V", "premises"], "Maps' address replaces the job board's area");
  delete process.env.PLACES_STORAGE_RIGHTS;
  delete process.env.GOOGLE_PLACES_API_KEY;
  assert.equal(await findPlace("The Clermont Victoria"), undefined, "off without a key");
});
