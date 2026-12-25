import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db.ts";
import { addressIn } from "../lib/contacts.ts";
import { applyResearch } from "../lib/enrich.ts";
import { handle } from "../lib/brain.ts";
import { reachable } from "../lib/venues.ts";
import { ctx } from "./helpers.ts";
import type { Venue } from "../lib/types.ts";

process.env.CONTACT_LOOKUP = "off";
const now = new Date();
const venue = (extra: Partial<Venue> = {}): Venue => ({
  id: "ready-1", name: "Lumen Rooms", nameKey: "lumenrooms", sector: "hotel", firstSeen: now.toISOString(), updatedAt: now.toISOString(),
  signals: [{ kind: "hiring", source: "reed", ref: "rr1", url: "https://jobs.example/rr1", title: "Room Attendant", at: now.toISOString() }],
  placeFrom: "premises", address: "4 Richmond Mews", postcode: "W1D 3DH", lat: 51.513, lon: -0.133,
  contact: { mailDomain: "lumenrooms.co.uk", checkedAt: now.toISOString(), website: "https://lumenrooms.co.uk", email: "jobs@lumenrooms.co.uk", phone: "020 7946 0101" }, ...extra,
});

test("a checked email, evidence and premises are required even when LEAD_NEEDS is set", () => {
  assert.equal(reachable(venue()), true);
  assert.equal(reachable(venue({ contact: { ...venue().contact, phone: undefined } })), true, "phone optional");
  assert.equal(reachable(venue({ contact: { email: "jobs@lumenrooms.co.uk", phone: "+1 404 555 0100" } })), false, "not a UK phone");
  assert.equal(reachable(venue({ contact: { phone: "020 7946 0101" } })), false, "no email");
  assert.equal(reachable(venue({ placeFrom: "area" })), false, "a job board's area is not an address");
  assert.equal(reachable(venue({ placeFrom: "office" })), false, "a registered office is not the venue");
  process.env.LEAD_NEEDS = "email";
  assert.equal(reachable(venue({ contact: { email: "jobs@lumenrooms.co.uk" }, placeFrom: "area" })), false, "cannot bypass the premises check");
  delete process.env.LEAD_NEEDS;
});

test("the venue's address is read from its own pages and placed when it had only an area", () => {
  assert.deepEqual(addressIn("<p>Contacts Hotel Services 4 Richmond Mews, London, W1D 3DH</p><p>Find us: W1D 3DH</p>"), { postcode: "W1D 3DH", street: "4 Richmond Mews" });
  const ld = `<script type="application/ld+json">{"@type":"Hotel","address":{"streetAddress":"211 Stockwell Rd","postalCode":"sw9 9sl"}}</script>`;
  assert.deepEqual(addressIn(ld), { postcode: "SW9 9SL", street: "211 Stockwell Rd" });
  assert.equal(addressIn("<p>Our sister hotel in Manchester, M1 1AA</p>"), undefined, "London addresses only");
  assert.deepEqual(addressIn("<p>T: 020 7321 3050 Whitehall Place, London SW1A 2BD</p>"), { postcode: "SW1A 2BD" }, "not the end of a phone number");
  assert.deepEqual(addressIn("<p>© 2010 Contact The River Cafe Thames Wharf, London W6 9HA</p>"), { postcode: "W6 9HA" }, "not a year");
  assert.deepEqual(addressIn("<p>E: info@x.co.uk 15 Beeston Place, London SW1W 0JW</p>"), { postcode: "SW1W 0JW", street: "15 Beeston Place" });

  const v = venue({ placeFrom: "area", address: undefined, postcode: undefined, lat: 51.51, lon: -0.13 });
  applyResearch(v, { contact: { ...venue().contact, email: "jobs@lumenrooms.co.uk", phone: "020 7946 0101" }, people: [],
    site: { agency: false, eventStaffing: false, address: { postcode: "W1D 3DH", street: "4 Richmond Mews", point: { lat: 51.5129, lon: -0.1331, outcode: "W1D" } } } }, null, now);
  assert.deepEqual([v.placeFrom, v.address, v.postcode, v.outcode], ["premises", "4 Richmond Mews", "W1D 3DH", "W1D"]);
  assert.equal(reachable(v), true);
});

test("'wrong 1' sends the venue back for research and clears the agency's saved contact", async () => {
  const v = venue({ id: "wrong-1", contact: { email: "old.gm@lumenrooms.co.uk", phone: "020 7946 0101", checkedAt: now.toISOString(), v: 3 } });
  await db().saveVenues([v]);
  const u = await ctx("user_wrong", "org_wrong");
  const lead = { id: "wrong-1", venueId: "wrong-1", company: "Lumen Rooms", location: "Soho, London", roles: [], adCount: 1, newestAd: now.toISOString(),
    sector: "hotel" as const, score: 80, why: "", status: "drafted" as const, contact: { email: "old.gm@lumenrooms.co.uk" } };
  await db().saveSearch("org_wrong", "user_wrong", { leads: [lead] });
  await db().saveLead("org_wrong", lead);
  assert.match(await handle(u, "wrong 1"), /research Lumen Rooms again tonight/);
  const after = await db().getVenue("wrong-1");
  assert.equal(after?.contact?.checkedAt, undefined, "first in tonight's research queue");
  assert.equal(after?.contact?.email, "old.gm@lumenrooms.co.uk", "kept until research finds better");
  assert.equal((await db().getLead("org_wrong", "wrong-1"))?.contact, undefined);
  assert.match(await handle(u, "wrong 9"), /no number 9 on your list/);
});
