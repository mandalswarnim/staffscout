import { test } from "node:test";
import assert from "node:assert/strict";
import { collectOsmVenues, parseOsmVenues, parseTicketmaster, SOURCES } from "../lib/sources.ts";
import { isLead, merge, prune, scoreVenue, whyOf } from "../lib/venues.ts";
import type { Venue } from "../lib/types.ts";

const now = new Date("2026-12-14T02:00:00Z"); // a Monday

test("OpenStreetMap: event places with their own address, website, phone and email", () => {
  const found = parseOsmVenues({ elements: [
    { type: "way", id: 1, center: { lat: 51.508, lon: 0.029 }, tags: { name: "ExCeL London", amenity: "exhibition_centre", "addr:street": "Royal Victoria Dock", "addr:housenumber": "1", "addr:postcode": "e16 1xl", website: "https://www.excel.london", phone: "+44 20 7069 5000" } },
    { type: "node", id: 2, lat: 51.52, lon: -0.08, tags: { name: "Fabric", amenity: "nightclub", "contact:email": "info@fabriclondon.com" } },
    { type: "node", id: 3, lat: 51.5, lon: -0.1, tags: { name: "Bella Cucina", amenity: "restaurant" } },
    { type: "node", id: 4, lat: 51.5, lon: -0.1, tags: { amenity: "events_venue" } },
  ] }, now);
  assert.deepEqual(found.map((f) => [f.name, f.sector, f.signal.title]), [["ExCeL London", "events", "Exhibition centre"], ["Fabric", "security", "Nightclub"]]);
  assert.equal(found[0].postcode, "E16 1XL");
  assert.equal(found[0].address, "1 Royal Victoria Dock");
  assert.equal(found[0].placeFrom, "premises");
  assert.deepEqual(found[0].contact, { website: "https://www.excel.london", phone: "+44 20 7069 5000" });
  assert.equal(found[1].contact?.email, "info@fabriclondon.com");
});

test("OpenStreetMap places are fetched weekly unless asked otherwise", async () => {
  process.env.OSM_VENUES = "off";
  assert.equal(await collectOsmVenues(now), null);
  delete process.env.OSM_VENUES;
  assert.equal(await collectOsmVenues(new Date("2026-12-15T02:00:00Z")), null, "not on a Tuesday");
  assert.ok("osm" in SOURCES && "ticketmaster" in SOURCES);
});

test("Ticketmaster: each event becomes a signal on its venue", () => {
  const found = parseTicketmaster({ _embedded: { events: [
    { id: "e1", name: "Big Gig", url: "https://tm/e1", dates: { start: { dateTime: "2026-12-20T19:30:00Z" } },
      _embedded: { venues: [{ name: "O2 Academy Brixton", postalCode: "SW9 9SL", address: { line1: "211 Stockwell Rd" }, city: { name: "London" }, location: { latitude: "51.465", longitude: "-0.115" } }] } },
    { id: "e2", name: "No venue" },
  ] } });
  assert.equal(found.length, 1);
  assert.deepEqual([found[0].name, found[0].postcode, found[0].signal.kind, found[0].signal.at], ["O2 Academy Brixton", "SW9 9SL", "event", "2026-12-20T19:30:00.000Z"]);
});

test("a standing event venue is a lead, refreshed each week and dropped once gone from the map", () => {
  const f = parseOsmVenues({ elements: [{ type: "node", id: 9, lat: 51.51, lon: -0.12, tags: { name: "Lumen Hall", amenity: "events_venue" } }] }, now)[0];
  const v: Venue = { id: "lumen-hall", name: "Lumen Hall", nameKey: "lumenhall", sector: "events", signals: [], firstSeen: now.toISOString(), updatedAt: now.toISOString() };
  merge(v, f, "WC2", now);
  assert.equal(isLead(v), true);
  assert.match(whyOf(v, now.getTime()), /event and private-hire venue/);
  assert.ok(scoreVenue(v, now.getTime()) > 0);
  const later = new Date(now.getTime() + 7 * 864e5);
  merge(v, { ...f, signal: { ...f.signal, at: later.toISOString() } }, "WC2", later);
  assert.equal(v.signals.length, 1);
  assert.equal(v.signals[0].at, later.toISOString(), "seen again: refreshed");
  assert.ok(prune(v, later.getTime() + 44 * 864e5));
  assert.equal(prune(v, later.getTime() + 46 * 864e5), null);
});
