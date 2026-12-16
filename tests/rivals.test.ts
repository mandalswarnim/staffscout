import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db.ts";
import { absorb } from "../lib/collect.ts";
import { applyResearch } from "../lib/enrich.ts";
import { rivalReason } from "../lib/purge.ts";
import { agencySite, businessOf, companyNumberIn } from "../lib/rivals.ts";
import { fromAds, parseCompanies, type Found } from "../lib/sources.ts";
import { isLead, nameKey, scoreVenue, venueToLead } from "../lib/venues.ts";
import type { JobAd, Signal, Venue } from "../lib/types.ts";

process.env.CONTACT_LOOKUP = "off";
const now = new Date();
const iso = (days = 0) => new Date(now.getTime() - days * 864e5).toISOString();
const hiringSignal: Signal = { kind: "hiring", source: "reed", ref: "r1", title: "Event Staff", at: iso(1) };
const venue = (name: string, extra: Partial<Venue> = {}): Venue => ({
  id: nameKey(name), name, nameKey: nameKey(name), sector: "restaurant", firstSeen: iso(), updatedAt: iso(),
  signals: [{ kind: "new", source: "fsa", ref: "f1", title: "New premises", at: iso(2) }], ...extra,
});
const job = (company: string, title: string, description = ""): JobAd => ({ id: company, title, company, location: "W1F 8JB", created: iso(1), description });

test("SIC codes say what a company does; an agency code beats a hospitality one", () => {
  assert.equal(businessOf(["56101"]), "hospitality");
  assert.equal(businessOf(["56301"]), "hospitality", "nightclubs");
  assert.equal(businessOf(["82302", "93290"]), "hospitality", "conference and event venues");
  assert.equal(businessOf(["56101", "78200"]), "agency", "a temp agency that also lists catering");
  assert.equal(businessOf(["80100"]), "agency", "guarding firms");
  assert.equal(businessOf(["68100"]), "other");
  assert.equal(businessOf([]), undefined);
});

test("the company number on a venue's website is read and padded to 8 characters", () => {
  assert.equal(companyNumberIn("© 2026 Lumen Dining Ltd. Registered in England No. 1234567. VAT 123"), "01234567");
  assert.equal(companyNumberIn("Company number: 09876543"), "09876543");
  assert.equal(companyNumberIn("Registered in Scotland, company no SC123456"), "SC123456");
  assert.equal(companyNumberIn("Registered office: 1 Old Compton St, W1F"), undefined);
});

test("a staffing or guarding website is recognised; a hotel saying 'our clients' once is not", () => {
  assert.equal(agencySite("We supply temporary staff to London's best hotels and restaurants."), true);
  assert.equal(agencySite("Manned guarding and door supervision services across London."), true);
  assert.equal(agencySite("Temp shifts available. Staff cover for our clients at short notice."), true, "two weaker phrases");
  assert.equal(agencySite("Our events team looks after our clients from the first call to the last dance."), false);
  assert.equal(agencySite("Results for our clients and our business. Relationships with our clients. Anticipate our clients' needs."), false,
    "an event venue's about page (Tobacco Dock) talks about its clients");
});

test("job ads: rival agencies and unnamed-client ads are dropped; hiring event staffing firms are kept as subcontract", () => {
  const found = fromAds([
    job("Hospitality Staffing Ltd", "Waiter"),
    job("Bella Cucina", "Waiter", "Our client, a busy Italian in Soho, needs a waiter."),
    job("Prime Event Staffing Ltd", "Event Staff", "We are a leading event staffing company supplying bar and waiting staff."),
    job("Bella Cucina", "Chef de Partie"),
  ], "reed");
  assert.deepEqual(found.map((f) => [f.name, !!f.subcontract]), [["Prime Event Staffing Ltd", true], ["Bella Cucina", false]]);
});

test("Companies House: a firm with any agency code is dropped; nightclubs and event venues are collected", () => {
  const found = parseCompanies({ items: [
    { company_name: "TEMP CHEFS LONDON LTD", company_number: "1", sic_codes: ["56101", "78200"], registered_office_address: { postal_code: "W1F 8JB" } },
    { company_name: "NIGHT OWL CLUB LTD", company_number: "2", sic_codes: ["56301"], registered_office_address: { postal_code: "E1 6QL" } },
    { company_name: "GRAND HALL EVENTS LTD", company_number: "3", sic_codes: ["82302"], registered_office_address: { postal_code: "E16 1XL" } },
  ] });
  assert.deepEqual(found.map((f) => f.name), ["Night Owl Club Ltd", "Grand Hall Events Ltd"]);
  assert.deepEqual(found[0].sic, ["56301"]);
});

test("research: an agency's SIC codes or website make it a rival; an event staffing firm is a subcontract lead only while hiring", () => {
  const none = { contact: {}, people: [] };
  const rival = applyResearch(venue("Blue Door Hospitality"), none, { number: "11111111", sic: ["78109"], people: [] }, now);
  assert.equal(rival.rival, true);
  assert.equal(isLead(rival), false);

  const byWebsite = applyResearch(venue("Silver Tray"), { ...none, site: { agency: true, eventStaffing: false } }, null, now);
  assert.equal(isLead(byWebsite), false, "its own website says it supplies staff");

  const eventFirm = applyResearch(venue("Gather Crew"), { ...none, site: { agency: true, eventStaffing: true } }, null, now);
  assert.equal(eventFirm.subcontract, true);
  assert.equal(isLead(eventFirm), false, "not while it isn't hiring");
  eventFirm.signals.push(hiringSignal);
  assert.equal(isLead(eventFirm), true);
  assert.match(venueToLead(eventFirm).why, /subcontractor/);

  const hotel = applyResearch(venue("The Lumen Hotel"), none, { number: "22222222", sic: ["55100"], people: [] }, now);
  assert.equal(hotel.business, "hospitality");
  assert.equal(venueToLead(hotel).verified, true);
  assert.ok(scoreVenue(hotel) > scoreVenue(venue("The Lumen Hotel")), "confirmed hospitality scores higher");
});

test("a Companies House record alone is a lead only once its own premises are known", () => {
  const ch: Signal = { kind: "new", source: "companies-house", ref: "c1", title: "New hotel company", at: iso(3) };
  assert.equal(isLead(venue("Lumen Rooms", { signals: [ch], placeFrom: "office" })), false, "a registered office may be an accountant");
  assert.equal(isLead(venue("Lumen Rooms", { signals: [ch], placeFrom: "premises" })), true);
});

test("rivals already stored are listed for clean-up, and a removed rival is never collected again", async () => {
  assert.match(rivalReason(venue("Hospitality Staffing Ltd")) ?? "", /recruiter, agency or guarding/);
  assert.match(rivalReason(venue("Ace", { business: "agency", sic: ["78200"] })) ?? "", /78200/);
  assert.equal(rivalReason(venue("Prime Event Staffing", { subcontract: true })), undefined);
  assert.equal(rivalReason(venue("Bella Cucina")), undefined);

  await db().optOut("rival", nameKey("Silver Tray Services"));
  const f: Found = { name: "Silver Tray Services", sector: "restaurant", postcode: "W1F 8JB", placeFrom: "premises", signal: { kind: "hiring", source: "reed", ref: "st1", title: "Waiter", at: iso(1) } };
  const r = await absorb([f], ["W1F"], now);
  assert.equal(r.created, 0);
});
