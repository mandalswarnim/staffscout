import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db.ts";
import { absorb, pruneAll } from "../lib/collect.ts";
import { fromAds, parseCompanies, parseFsa, parseOfficers, parseReed, parseSkiddle, type Found } from "../lib/sources.ts";
import { isLead, nameKey, scoreVenue, venueToLead } from "../lib/venues.ts";
import { findLeads } from "../lib/leads.ts";
import { handle } from "../lib/brain.ts";
import { ctx } from "./helpers.ts";
import type { Venue } from "../lib/types.ts";

process.env.CONTACT_LOOKUP = "off";
const now = new Date();
const ago = (days: number) => new Date(now.getTime() - days * 864e5).toISOString();

// Soho, W1F: a venue's premises, and a point 300m away like a job board's rough location.
const SOHO = { lat: 51.5137, lon: -0.1362 };
const fsa = (name: string, ref = "1", at = ago(0)): Found => ({
  name, sector: "restaurant", postcode: "W1F 8JB", ...SOHO, placeFrom: "premises", address: "1 Old Compton St",
  signal: { kind: "new", source: "fsa", ref, title: "New premises", at },
});
const ad = (company: string, title: string, ref: string, at = ago(1), where = { lat: 51.516, lon: -0.134 }): Found =>
  fromAds([{ id: ref, title, company, location: "Soho, Central London", created: at, ...where }], "adzuna")[0];

async function stored(key: string): Promise<Venue[]> {
  return db().venuesByKeys([key]);
}

test("venue names match across sources", () => {
  assert.equal(nameKey("The Copper Kettle Ltd"), "copperkettle");
  assert.equal(nameKey("COPPER KETTLE LIMITED"), "copperkettle");
  assert.equal(nameKey("Olive & Ember"), nameKey("Olive and Ember Ltd"));
  assert.equal(nameKey("Bar Nine Ltd t/a The Nine"), "barnine");
});

test("job ads from recruiters and rivals are dropped, venue ads kept", () => {
  const found = fromAds(
    [
      { id: "1", title: "Sous Chef", company: "Brasserie Lumen", location: "Soho", created: ago(1) },
      { id: "2", title: "Chef", company: "Acme Recruitment Ltd", location: "Soho", created: ago(1) },
      { id: "3", title: "Security Officer", company: "G4S", location: "Soho", created: ago(1) },
      { id: "4", title: "Information Security Officer", company: "Bank Plc", location: "City", created: ago(1) },
    ],
    "adzuna",
  );
  assert.deepEqual(found.map((f) => f.name), ["Brasserie Lumen"]);
});

test("the same venue from the hygiene register, a job board and Companies House becomes one record", async () => {
  const ch: Found = {
    name: "LUMEN DINING LIMITED", sector: "restaurant", postcode: "EC1V 2NX", lat: 51.527, lon: -0.088, placeFrom: "office",
    companyNumber: "15000001", people: [{ name: "Ana Silva", role: "Director", source: "Companies House" }],
    signal: { kind: "new", source: "companies-house", ref: "15000001", title: "New licensed restaurant company", at: ago(20) },
  };
  await absorb([fsa("Lumen Dining")], ["W1F"], now);
  await absorb([ad("Lumen Dining Ltd", "Head Chef", "a1"), ad("Lumen Dining", "Waiter", "a2")], ["W1D", "W1D"], now);
  await absorb([ch], ["EC1V"], now);
  // Running the same night twice adds nothing.
  await absorb([fsa("Lumen Dining")], ["W1F"], now);

  const [v, ...rest] = await stored("lumendining");
  assert.equal(rest.length, 0, "one venue");
  assert.deepEqual(v.signals.map((s) => s.source).sort(), ["adzuna", "adzuna", "companies-house", "fsa"]);
  assert.equal(v.postcode, "W1F 8JB", "the premises address beats a registered office");
  assert.equal(v.placeFrom, "premises");
  assert.equal(v.people?.[0].name, "Ana Silva");
  assert.equal(v.companyNumber, "15000001");

  const lead = venueToLead(v, now.getTime());
  assert.equal(lead.adCount, 2);
  assert.match(lead.why, /2 open roles.*new on the food hygiene register/);
  assert.equal(lead.location, "Soho, London");
});

test("two branches of one name far apart stay separate", async () => {
  await absorb([{ ...fsa("Twin Grill", "t1") }], ["W1F"], now);
  await absorb([{ ...fsa("Twin Grill", "t2"), postcode: "E8 1AA", lat: 51.545, lon: -0.055 }], ["E8"], now);
  assert.equal((await stored("twingrill")).length, 2);
});

test("scores favour venues that are hiring and new; chains rank low; a registered office alone is not a lead", () => {
  const base = (signals: Venue["signals"], name = "Indie"): Venue => ({
    id: name, name, nameKey: name, sector: "restaurant", signals, firstSeen: ago(0), updatedAt: ago(0),
  });
  const hire = { kind: "hiring" as const, source: "adzuna" as const, ref: "h", title: "Chef", at: ago(1) };
  const opened = { kind: "new" as const, source: "fsa" as const, ref: "n", title: "New", at: ago(0) };
  const office = { kind: "new" as const, source: "companies-house" as const, ref: "c", title: "New", at: ago(0) };
  const t = now.getTime();
  assert.ok(scoreVenue(base([hire, opened]), t) > scoreVenue(base([hire]), t));
  assert.ok(scoreVenue(base([hire], "Premier Inn Soho"), t) < scoreVenue(base([hire]), t));
  assert.equal(isLead(base([office])), false);
  assert.equal(isLead(base([office, opened])), true);
});

test("pruning drops old ads and venues with nothing left", async () => {
  await absorb([ad("Stale Bistro", "Chef", "old", ago(45))], ["W1D"], now);
  await absorb([ad("Busy Bistro", "Chef", "old2", ago(45)), ad("Busy Bistro", "Waiter", "new2", ago(1))], ["W1D", "W1D"], now);
  await pruneAll(now);
  assert.equal((await stored("stalebistro")).length, 0);
  assert.deepEqual((await stored("busybistro"))[0].signals.map((s) => s.ref), ["new2"]);
});

test("a text search uses the venue store, and the pitch asks for the GM, never a Companies House director", async () => {
  const people = [{ name: "Priya Shah", role: "Director", source: "Companies House" }];
  const found: Found[] = ["Saffron Rooms", "Ember House", "Nightjar Kitchen", "Olive Yard", "Copper Pot"].map((n, i) => ({
    ...fsa(n, `s${i}`), people: i === 0 ? people : undefined, contact: i === 0 ? { phone: "020 7946 0000" } : undefined,
  }));
  await absorb(found, found.map(() => "W1F"), now);

  const { leads, live } = await findLeads("chef", "Soho, London", false);
  assert.equal(live, true);
  assert.ok(leads.some((l) => l.company === "Saffron Rooms" && !l.people?.length), "the director is not offered");
  assert.equal((await findLeads("housekeeping", "Soho, London", false)).leads.some((l) => l.company === "Saffron Rooms"), false,
    "restaurants don't need housekeepers");

  const u = await ctx("user_store", "org_store");
  const reply = await handle(u, "restaurants hiring chefs in soho");
  assert.match(reply, /new on the food hygiene register/);
  const i = (await db().getSearch("org_store", "user_store")).leads.findIndex((l) => l.company === "Saffron Rooms");
  const pitch = await handle(u, `pitch ${i + 1}`);
  assert.match(pitch, /Ask for the General Manager/);
  assert.doesNotMatch(pitch, /Priya Shah/);
  assert.match(pitch, /020 7946 0000/);
});

test("source parsers read each API's shape", () => {
  const f = parseFsa(
    { establishments: [{ FHRSID: 9, BusinessName: "CAFE JOIE", AddressLine1: "79 STRAND", AddressLine3: "LONDON", PostCode: "wc2r0de", geocode: { latitude: "51.51", longitude: "-0.122" } }] },
    1,
  )[0];
  assert.equal(f.name, "Cafe Joie");
  assert.equal(f.postcode, "WC2R 0DE");
  assert.equal(f.address, "79 Strand, London");
  assert.equal(f.signal.ref, "9");

  const r = parseReed({ results: [{ jobId: 5, jobTitle: "Bartender", employerName: "The Fox", locationName: "Camden", date: "03/12/2026", jobUrl: "u" }] })[0];
  assert.equal(r.created, "2026-12-03T00:00:00.000Z");
  assert.equal(r.company, "The Fox");

  const c = parseCompanies({
    items: [
      { company_name: "FOX AND HOUND BAR LTD", company_number: "1", date_of_creation: "2026-11-20", sic_codes: ["56302"], registered_office_address: { postal_code: "N1 9GU" } },
      { company_name: "SOFTWARE LTD", company_number: "2", sic_codes: ["62020"] },
    ],
  });
  assert.equal(c.length, 1);
  assert.equal(c[0].placeFrom, "office");
  assert.deepEqual(
    parseOfficers({ items: [{ name: "SMITH, John Paul", officer_role: "director" }, { name: "OLD, Gone", officer_role: "director", resigned_on: "2026-01-01" }, { name: "SEC, Co", officer_role: "secretary" }] }),
    [{ name: "John Paul Smith", role: "Director", source: "Companies House" }],
  );

  const e = parseSkiddle({ results: [{ id: 77, eventname: "NYE Party", startdate: "2026-12-31T22:00:00", venue: { name: "Fabric Nightclub", postcode: "EC1M 3HN", latitude: 51.52, longitude: -0.102, phone: "020 7336 8898" } }] })[0];
  assert.equal(e.sector, "security");
  assert.equal(e.signal.kind, "event");
  assert.equal(e.contact?.phone, "020 7336 8898");
});

test("a privacy objection removes a venue or a person and they are never collected again", async (t) => {
  const { optOut } = await import("../lib/optout.ts");
  const director = [{ name: "Sam Hale", role: "Director", source: "Companies House" }];
  await absorb([{ ...fsa("Quiet Corner", "q1"), people: director }, { ...fsa("Open Door", "o1"), people: director }], ["W1F", "W1F"], now);

  assert.deepEqual(await optOut("venue", "Quiet Corner Ltd"), { removed: 1 });
  await absorb([fsa("Quiet Corner", "q2")], ["W1F"], now);
  assert.equal((await stored("quietcorner")).length, 0, "not collected again");

  assert.deepEqual(await optOut("person", "sam hale"), { removed: 1 });
  assert.deepEqual((await stored("opendoor"))[0].people, []);
  await absorb([{ ...fsa("Open Door", "o2"), people: director }], ["W1F"], now);
  assert.deepEqual((await stored("opendoor"))[0].people, [], "the name is not added back");

  // Their own work address goes too, and tonight's research doesn't bring it back.
  const { applyResearch } = await import("../lib/enrich.ts");
  const gm = { name: "Ada Marsh", role: "General Manager", source: "venue website", email: "ada.marsh@ownaddress.co.uk" };
  const contact = { email: gm.email, emails: [gm.email, "info@ownaddress.co.uk"] };
  await absorb([{ ...fsa("Own Address", "oa1"), people: [gm], contact }], ["W1F"], now);
  await optOut("person", "Ada Marsh");
  const [cleared] = await stored("ownaddress");
  assert.equal(cleared.contact?.email, "info@ownaddress.co.uk");
  const again = applyResearch(cleared, { contact: { ...contact }, people: [{ ...gm }] }, null, now, new Set(["ada marsh"]));
  assert.doesNotMatch(JSON.stringify(again), /marsh/i);

  // An address left where their name isn't stored goes too, with the notes about it; a namesake's doesn't.
  const stray = { email: "zoe.lark@strayaddress.co.uk", via: "hunter" as const, verified: { email: "zoe.lark@strayaddress.co.uk", status: "valid" as const, at: now.toISOString() } };
  await absorb([{ ...fsa("Stray Address", "sa1"), contact: stray }, { ...fsa("Other Zoe", "oz1"), contact: { email: "zoe@otherzoe.co.uk" } }], ["W1F", "W1F"], now);
  assert.deepEqual(await optOut("person", "Zoe Lark"), { removed: 1 });
  const [gone] = await stored("strayaddress");
  assert.deepEqual([gone.contact?.email, gone.contact?.via, gone.contact?.verified], [undefined, undefined, undefined]);
  assert.equal((await stored("otherzoe"))[0].contact?.email, "zoe@otherzoe.co.uk");
  const page = applyResearch(gone, { contact: { email: stray.email, emails: [stray.email] }, people: [] }, null, now, new Set(["zoe lark"]));
  assert.doesNotMatch(JSON.stringify(page), /lark/i, "not collected again from a page without the name");

  // Nor does a live job search show a venue that objected.
  const { findLeads } = await import("../lib/leads.ts");
  t.mock.method(globalThis, "fetch", async () => Response.json({ results: [{ id: 1, title: "Mixologist", company: { display_name: "Quiet Corner" }, created: now.toISOString(), location: { display_name: "London" } }] }));
  process.env.ADZUNA_APP_ID = process.env.ADZUNA_APP_KEY = "x";
  t.after(() => { delete process.env.ADZUNA_APP_ID; delete process.env.ADZUNA_APP_KEY; });
  const live = await findLeads("bartender", "Hackney, London", false);
  assert.equal(live.leads.some((l) => l.company === "Quiet Corner"), false);
});

test("Reed ads: the workplace postcode, the brand a group advertises for, and no agency ads", async () => {
  const { brandOf, agencyAd } = await import("../lib/sources.ts");
  const ads = parseReed({
    results: [
      { jobId: 1, jobTitle: "Chef", employerName: "The Big Table", locationName: "SE100DX", date: "03/12/2026", jobUrl: "u1",
        jobDescription: "Join Our South American Adventure as a Chef At Las Iguanas, our food brings the party to life." },
      { jobId: 2, jobTitle: "Bartender", employerName: "The Fox", locationName: "Camden", date: "03/12/2026", jobUrl: "u2",
        jobDescription: "At our pub, we pour a great pint." },
      { jobId: 3, jobTitle: "Head Chef", employerName: "Hospitality Hires", locationName: "W1F 8JB", date: "03/12/2026", jobUrl: "u3",
        jobDescription: "Our client, a 5* hotel in Mayfair, is looking for a Head Chef." },
    ],
  });
  const found = fromAds(ads, "reed");
  assert.deepEqual(found.map((f) => f.name), ["Las Iguanas", "The Fox"], "the brand, not the group; the agency's ad is dropped");
  assert.equal(found[0].postcode, "SE10 0DX");
  assert.equal(found[0].placeFrom, "premises");
  assert.equal(found[1].placeFrom, "area");
  assert.equal(brandOf("At The Big Table, we run many brands.", "The Big Table"), undefined, "the employer itself");
  assert.equal(brandOf("At our hotel, guests come first.", "X"), undefined);
  assert.equal(agencyAd("We are recruiting for a busy restaurant"), true);
  assert.equal(agencyAd("Our kitchen team is growing"), false);
});

test("care, schools and other agencies seen on Reed are not leads", async () => {
  const { notAClient } = await import("../lib/score.ts");
  for (const n of ["Bright Horizons", "Cygnet", "Age UK Sutton", "The Army", "Prospero Teaching", "Office Angels", "Trinity Resource Solutions", "Capital City College Group"]) {
    assert.equal(notAClient(n), true, n);
  }
  for (const n of ["Bella Italia", "Las Iguanas", "Benugo", "The Ned", "Caravan Restaurants"]) assert.equal(notAClient(n), false, n);
});
