import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeCfEmail, domainGuesses, extract, peopleIn, safeUrl } from "../lib/contacts.ts";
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
  process.env.BRAVE_SEARCH_API_KEY = "test";
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ web: { results: [{ url: "https://www.tripadvisor.co.uk/x" }, { url: "https://www.opentable.co.uk/y" }, { url: "https://www.lumen.london/menu" }] } }),
  );
  assert.equal(await searchWebsite("Lumen"), "https://www.lumen.london");
  delete process.env.BRAVE_SEARCH_API_KEY;
  assert.equal(await searchWebsite("Lumen"), undefined, "off without a key");
});
