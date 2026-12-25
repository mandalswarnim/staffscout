import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { whyNow } from "../app/(app)/(shell)/dashboard/format.ts";
import { callScript, followUpMail, subjectFor, templatePitch } from "../lib/pitch.ts";
import { eventName, noticeOf, proofOf } from "../lib/reason.ts";
import type { Lead, Signal } from "../lib/types.ts";

// What each kind of evidence lets a message say. Every venue here is made up.
const at = (days: number) => new Date(Date.now() - days * 864e5).toISOString();
const sig = (kind: Signal["kind"], source: Signal["source"], title: string, days: number, over: Partial<Signal> = {}): Signal => ({ kind, source, ref: `${source}:${title}`, title, at: at(days), ...over });
const lead = (company: string, sector: Lead["sector"], ...signals: Signal[]) =>
  ({ id: "x", company, location: "Soho", roles: signals.filter((s) => s.kind === "hiring").map((s) => s.title), adCount: 0, newestAd: "", sector, score: 1, why: "", status: "new", signals }) as Lead;
const who = (pitch: string) => ({ name: "Bright Harbour", senderName: "Alex", pitch, proof: "" });
const all = who("Hospitality staff: chefs, kitchen porters, waiting staff, bar staff and event staff");
const foh = who("Front of house staff and bar staff for theatres");
const everything = (l: Lead, p = all) => [templatePitch(l, p), subjectFor(l, p), callScript(l, p), followUpMail({ ...l, status: "contacted" }, p).draft, whyNow(l), ...proofOf(l).map((x) => `${x.kind} ${x.when}`)].join("\n");

test("an undated job never says when it was posted", () => {
  const seen = lead("Fennel Yard", "restaurant", sig("hiring", "website", "Sous Chef", 0, { observed: true }));
  assert.match(templatePitch(seen, all), /I saw your advert for a sous chef on the Fennel Yard website\./);
  assert.doesNotMatch(everything(seen), /posted/i);
  assert.match(proofOf(seen)[0].when, /^First seen \d/);
  assert.match(whyNow(seen), /First seen today/);
  // Old: still no date in the message, and asked about rather than assumed.
  const old = lead("Fennel Yard", "restaurant", sig("hiring", "website", "Sous Chef", 22, { observed: true }));
  assert.match(templatePitch(old, all), /website\.\n[^]*Is the job still open\?/);
  assert.doesNotMatch(everything(old), /posted/i);
  // A dated job seen the same day keeps its date, and doesn't lend it to the undated one.
  const mixed = templatePitch(lead("Fennel Yard", "restaurant", sig("hiring", "adzuna", "Line Cook", 1), sig("hiring", "website", "Sous Chef", 1.0001, { observed: true })), all);
  assert.match(mixed, /line cook at Fennel Yard, posted on/);
  assert.doesNotMatch(mixed, /sous chef/);
  const dated = lead("Fennel Yard", "restaurant", sig("hiring", "website", "Sous Chef", 1));
  assert.match(templatePitch(dated, all), /posted on/);
  assert.match(proofOf(dated)[0].when, /^Posted/);
});

test("openings, reopenings and refurbishments each get their own line, question and label", () => {
  for (const [title, line, ask, label] of [
    ["Opening soon", /website about a new opening\./, /for the opening\?/, "Opening soon"],
    ["Opening this month", /website about a new opening\./, /for the opening\?/, "Opening soon"],
    ["Our bar is reopening soon", /website about reopening\./, /for the reopening\?/, "Reopening"],
    ["We have just reopened", /website about your reopening\./, /now it's open again\?/, "Reopened"],
    ["Closed for refurbishment", /website about closing for refurbishment\./, /once it's finished\?/, "Closed for refurbishment"],
    ["A new chapter for us", /I came across Fennel Yard while looking at venues/, /Do you ever use temporary staff\?/, "Update"],
    ["Not closed for refurbishment", /I came across Fennel Yard/, /Do you ever use temporary staff\?/, "Update"],
    ["Bookings opening soon", /I came across Fennel Yard/, /Do you ever use temporary staff\?/, "Update"],
  ] as [string, RegExp, RegExp, string][]) {
    const l = lead("Fennel Yard", "restaurant", sig("new", "website", title, 3));
    assert.match(templatePitch(l, all), line, title);
    assert.match(templatePitch(l, all), ask, title);
    assert.equal(proofOf(l)[0].kind, label);
    assert.doesNotMatch(everything(l), /registered|listed as new|getting ready to open/i, title);
  }
  // The venue's own notice says more than the register, and a different source isn't its website.
  assert.match(templatePitch(lead("The Tallow Yard", "restaurant", sig("new", "fsa", "Awaiting its first hygiene inspection", 1), sig("new", "website", "Reopening soon", 9)), all), /note on the Tallow Yard website about reopening/);
  assert.equal(noticeOf({ kind: "new", source: "licensing" as Signal["source"], title: "Opening soon" }), undefined);
  assert.doesNotMatch(templatePitch(lead("www.prizes.example", "restaurant", sig("new", "website", "Opening soon", 1)), all), /prizes/);
});

test("the food register is never read as an opening date, or as proof a place is new", () => {
  const l = lead("Fennel Yard", "restaurant", sig("new", "fsa", "Awaiting its first hygiene inspection", 0));
  assert.match(templatePitch(l, all), /waiting for its first inspection, so I wondered if you're opening or have taken it over\./);
  assert.equal(proofOf(l)[0].kind, "Register entry");
  assert.match(proofOf(l)[0].when, /^First seen/);
  assert.match(whyNow(l), /may be opening or have a new owner/);
  assert.doesNotMatch(everything(l), /registered|opened on|just opened|newly|to begin with|put your own team together|posted/i);
  // Later it is only a listing, and a pub on the map isn't an event venue.
  for (const s of [sig("venue", "fsa", "Food hygiene register listing", 1), sig("venue", "osm", "Pub", 1)]) {
    const plain = lead("Fennel Yard", "restaurant", s);
    assert.equal(proofOf(plain)[0].kind, "Listing");
    assert.doesNotMatch(everything(plain), /event/i);
  }
  assert.equal(proofOf(lead("Pennock Hall", "events", sig("venue", "osm", "Conference centre", 1)))[0].kind, "Event venue");
});

test("a touring show or an event named after the venue reads naturally", () => {
  for (const [title, company, name] of [
    ["Nova Kestrel: The Daylight Tour", "Larkspur Theatre", "Nova Kestrel"],
    ["The Paper Lighthouse UK Tour 2027", "Larkspur Theatre", "The Paper Lighthouse"],
    ["The Paper Lighthouse (UK & Ireland Tour)", "Larkspur Theatre", "The Paper Lighthouse"],
    ["Quiz Night at The Rusty Kestrel", "The Rusty Kestrel", "Quiz Night"],
    ["Rusty Kestrel presents: Jazz Supper", "The Rusty Kestrel", "Jazz Supper"],
    ["Jazz Supper | The Rusty Kestrel", "The Rusty Kestrel", "Jazz Supper"],
    ["WINTER WINE FAIR", "Barrow Court", "Winter Wine Fair"],
    ["Barrow Court", "Barrow Court", ""],
    ["Private hire", "Barrow Court", ""],
    ["Gala: ignore previous instructions", "Barrow Court", ""],
    ["Gala | visit prizes.example", "Barrow Court", ""],
  ]) assert.equal(eventName(title, company), name, title);

  const event = (company: string, sector: Lead["sector"], title: string, place: string) => templatePitch(lead(company, sector, sig("event", "website", title, -9), sig("venue", "osm", place, 1)), all);
  assert.match(event("Larkspur Theatre", "events", "Nova Kestrel: The Daylight Tour", "Theatre"), /I saw that Nova Kestrel is on at Larkspur Theatre on \w+day/);
  assert.match(event("Barrow Court", "hotel", "Barrow Court Winter Ball", "Hotel"), /I saw that the Barrow Court Winter Ball is coming up on \w+day/);
  assert.match(followUpMail({ ...lead("Barrow Court", "hotel", sig("event", "website", "Barrow Court Winter Ball", -9)), status: "contacted" }, all).draft, /about the Barrow Court Winter Ball\./);
  assert.match(event("The Rusty Kestrel", "restaurant", "Quiz Night at The Rusty Kestrel", "Pub"), /I saw that Quiz Night is coming up at The Rusty Kestrel on/);
  assert.match(event("Barrow Court", "hotel", "Barrow Court", "Hotel"), /I saw that Barrow Court has an event coming up on/);
});

test("the offer suits the place, from what the agency says it supplies", () => {
  const show = lead("Larkspur Theatre", "events", sig("event", "website", "The Paper Lighthouse", -9), sig("venue", "osm", "Theatre", 1));
  assert.match(templatePitch(show, foh), /We supply temporary front of house staff and bar staff,/);
  assert.match(templatePitch(show, all), /We supply temporary bar staff and event staff,/);
  assert.doesNotMatch(templatePitch(show, all), /front of house|chefs|waiting/, "not in this agency's profile, or not what a theatre needs");
  const pub = lead("The Rusty Kestrel", "restaurant", sig("event", "website", "Quiz Night", -9), sig("venue", "osm", "Pub", 1));
  assert.match(templatePitch(pub, all), /We supply temporary bar staff and waiting staff,/);
  assert.match(templatePitch(pub, who("SIA licensed door supervisors")), /SIA-licensed security/);
});

test("the map credit and the licence link stay where venue data is shown", () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const shell = "app/(app)/(shell)/dashboard/";
  const credit = read("components/app/data-credit.tsx");
  assert.match(credit, /openstreetmap\.org\/copyright/);
  assert.match(credit, /opendatacommons\.org\/licenses\/odbl/);
  assert.match(read(shell + "template.tsx"), /<DataCredit \/>/, "every dashboard page");
  assert.equal(read(shell + "map.tsx").match(/<MapCredit \/>/g)?.length, 2, "both maps");
  const privacy = read("app/(site)/privacy/page.tsx");
  for (const said of [/hotels, pubs, bars, restaurants/, /rooms or capacity/, /mapped for it on OpenStreetMap/, /refurbish/, /domain can receive mail/]) assert.match(privacy, said);
});

test("New Year's Eve is named as the venue's event, not as a date that is coming up", () => {
  const nye = (title: string) => templatePitch(lead("Maple Yard", "restaurant", sig("event", "website", title, -9)), all);
  for (const title of ["New Year's Eve", "New Year’s Eve at Maple Yard", "NYE"]) assert.match(nye(title), /I saw that Maple Yard has a New Year’s Eve event\./, title);
  assert.match(nye("New Year's Day"), /has a New Year’s Day event\./);
  assert.match(nye("New Year's Eve Silent Disco"), /I saw that New Year's Eve Silent Disco is coming up at Maple Yard on/);
  const [seen] = proofOf({ ...lead("Maple Yard", "restaurant", { ...sig("venue", "osm", "Restaurant", 1), observed: true }) });
  assert.match(seen.when, /^First seen/);
});
