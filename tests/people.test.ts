import { test } from "node:test";
import assert from "node:assert/strict";
import { extract, pairEmails, parseRobots, peopleIn, robotsAllow } from "../lib/contacts.ts";
import { askForLine, whoToAsk } from "../lib/people.ts";
import { callScript, greetingName, templatePitch } from "../lib/pitch.ts";
import { venueToLead } from "../lib/venues.ts";
import type { Lead, Venue } from "../lib/types.ts";

// The layout of a hotel group's contacts page: role, name and address with no punctuation between.
const GROUP_CONTACTS = `<section><h2>Contacts</h2>
  <p>The Soho Hotel T: +44 (0)20 7559 3000 E: soho@firmdale.com</p>
  <p>Refuel Bar &amp; Restaurant T: +44 (0)20 7559 3007 E: refuel@firmdale.com</p>
  <p>Private Events T: +44 (0)20 7287 4434 E: events@firmdale.com</p>
  <p>Hotel Sales Department E: sales@firmdale.com E: groups@firmdale.com</p>
  <h4>General Manager</h4><p>Alex Morgan</p><p>E: alexmorgan@firmdale.com</p>
  <p>US Toll Free T: 888 559 5508</p>
  <a href="https://www.linkedin.com/company/firmdale-hotels-plc/">LinkedIn</a></section>`;

test("a GM written as 'General Manager Alex Morgan E: ...' is found with their own address, and it is the one to use", () => {
  const r = extract(GROUP_CONTACTS, "www.firmdalehotels.com", "The Soho Hotel");
  assert.deepEqual(r.people, [{ name: "Alex Morgan", role: "General Manager", source: "venue website", email: "alexmorgan@firmdale.com" }]);
  assert.equal(r.email, "alexmorgan@firmdale.com", "the GM's own address over the hotel inbox");
  assert.deepEqual(r.emails.slice(0, 2), ["alexmorgan@firmdale.com", "soho@firmdale.com"], "the hotel's inbox is kept too");
  assert.equal(r.linkedin, "https://www.linkedin.com/company/firmdale-hotels-plc");
});

test("role and name in any common layout; job-ad words are never taken for a name", () => {
  const html = `<p>Head Chef Tom Baker</p><p>Maria Rossi is our General Manager</p><p>Jane Doe Assistant General Manager</p>
    <p>Talent Acquisition Manager - Priya Shah</p><h3>Bar Manager Full Time</h3><p>Restaurant Manager Job Description</p>
    <p>Welcome To General Manager</p><p>Julie Le Sauvage-Barry, General Manager</p><p>Tobacco Dock's Managing Director</p>
    <p>Employee Engagement Strategies Talent Acquisition</p>`;
  const got = peopleIn(html).map((p) => `${p.name} (${p.role})`);
  assert.deepEqual(got, ["Priya Shah (Talent Acquisition Manager)", "Maria Rossi (General Manager)", "Julie Le Sauvage-Barry (General Manager)", "Jane Doe (Assistant General Manager)"]);
});

test("a role mailbox is never given to a person, and an address belongs to the nearest name", () => {
  const people = [{ name: "Maria Rossi", role: "General Manager", source: "venue website" }, { name: "Tom Baker", role: "Head Chef", source: "venue website" }];
  const text = "General Manager Maria Rossi E: info@lumen.co.uk Head Chef Tom Baker E: tb@lumen.co.uk";
  const paired = pairEmails(people, ["info@lumen.co.uk", "tb@lumen.co.uk"], text);
  assert.equal(paired[0].email, undefined, "info@ is the venue's inbox, not Maria's");
  assert.equal(paired[1].email, "tb@lumen.co.uk");
  assert.equal(pairEmails(people, ["maria.rossi@lumen.co.uk"], "nothing nearby")[0].email, "maria.rossi@lumen.co.uk", "an address spelling the name");
});

test("directors are kept for checks but never offered as the person to ask for", () => {
  const people = [
    { name: "Ana Silva", role: "Director", source: "Companies House" },
    { name: "Tom Baker", role: "Head Chef", source: "venue website" },
    { name: "Jo Lee", role: "HR Manager", source: "venue website" },
  ];
  assert.deepEqual(whoToAsk(people).map((p) => p.name), ["Jo Lee", "Tom Baker"]);
  assert.equal(askForLine([people[0]]), "the General Manager");
  const v: Venue = { id: "v", name: "Lumen", nameKey: "lumen", sector: "restaurant", signals: [], firstSeen: "", updatedAt: "", people };
  assert.ok(!venueToLead(v).people?.some((p) => p.source === "Companies House"), "a lead never carries a director");
});

test("pitches greet the GM by name only when the email goes to their own address", () => {
  const p = { name: "Acme Staffing", senderName: "Sam", pitch: "", proof: "" };
  const base: Lead = { id: "l", company: "The Soho Hotel", location: "Soho, London", roles: [], adCount: 0, newestAd: "", sector: "hotel", score: 70, why: "", status: "new",
    people: [{ name: "Alex Morgan", role: "General Manager", source: "venue website", email: "alexmorgan@firmdale.com" }] };
  assert.equal(greetingName({ ...base, known: { email: "alexmorgan@firmdale.com" } }), "Alex");
  assert.match(templatePitch({ ...base, known: { email: "alexmorgan@firmdale.com" } }, p), /^Hi Alex, I'm Sam/);
  assert.match(templatePitch({ ...base, known: { email: "soho@firmdale.com" } }, p), /^Hi there,/, "a shared inbox gets no name");
  assert.match(callScript(base, p), /Could I speak to Alex Morgan, the General Manager\?/);
  assert.match(callScript({ ...base, people: [] }, p), /Is the General Manager in\?/);
});

test("robots.txt rules for every crawler are followed; the longest rule wins", () => {
  const { rules, sitemaps } = parseRobots(`User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /private/\nAllow: /private/contact\nDisallow: /*.pdf$\nSitemap: https://x.co.uk/sitemap.xml`);
  assert.deepEqual(sitemaps, ["https://x.co.uk/sitemap.xml"]);
  assert.equal(robotsAllow(rules, "/contact"), true, "Googlebot's block is not ours");
  assert.equal(robotsAllow(rules, "/private/team"), false);
  assert.equal(robotsAllow(rules, "/private/contact-us"), true);
  assert.equal(robotsAllow(rules, "/menu.pdf"), false);
  assert.equal(robotsAllow(parseRobots("User-agent: StaffScout\nDisallow: /\nUser-agent: *\nAllow: /").rules, "/contact"), false, "rules naming StaffScout come first");
});

test("a site named after the venue counts even when its title doesn't say so, and a page with no place clues is allowed there", async () => {
  const { domainNamed, placeless } = await import("../lib/contacts.ts");
  assert.equal(domainNamed("rules.co.uk", "Rules"), true);
  assert.equal(domainNamed("www.alexandrapalace.com", "Alexandra Palace"), true);
  assert.equal(domainNamed("baolondon.com", "Bao"), true);
  assert.equal(domainNamed("troxy.co.uk", "Troxy"), true);
  assert.equal(domainNamed("rulesrestaurantmanchester.co.uk", "Rules"), false);
  assert.equal(domainNamed("thehawksmoor.com", "Hawksmoor"), true);
  assert.equal(placeless("Say hello: hello@troxy.co.uk"), true);
  assert.equal(placeless("Find us at 1 Deansgate, M3 1AZ"), false);
});
