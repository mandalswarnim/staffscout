import { venueTransport } from "../lib/venue-fetch.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { acceptsMail, parseOverpass, research } from "../lib/contacts.ts";
import { handleResendEvent } from "../lib/bounce.ts";
import { sendEmail } from "../lib/email.ts";
import { signedBy } from "../lib/webhook.ts";
import { handle } from "../lib/brain.ts";
import { db } from "../lib/db.ts";
import { ctx } from "./helpers.ts";
import type { Venue } from "../lib/types.ts";

// DNS-over-HTTPS answers by name and record type, for mocked fetches.
type Dns = Record<string, { Status: number; Answer?: { type?: number; data?: string }[] }>;
function dnsAnswer(url: string, table: Dns): Response | null {
  if (!url.includes("dns-query")) return null;
  const q = new URL(url).searchParams;
  return Response.json(table[`${q.get("name")} ${q.get("type")}`] ?? { Status: 3 });
}
const MX = (host: string) => ({ Status: 0, Answer: [{ type: 15, data: `10 ${host}.` }] });
const html = (title: string, body: string) =>
  new Response(`<html><head><title>${title}</title></head><body>${body}</body></html>`, { headers: { "content-type": "text/html" } });

function withLookups(t: { after: (fn: () => void) => void }) {
  const before = process.env.CONTACT_LOOKUP;
  delete process.env.CONTACT_LOOKUP;
  t.after(() => {
    if (before === undefined) delete process.env.CONTACT_LOOKUP;
    else process.env.CONTACT_LOOKUP = before;
  });
}

test("a domain's mail servers decide whether it can receive email; unsure is never a no", async (t) => {
  const table: Dns = {
    "works.co.uk MX": MX("mx.works.co.uk"),
    "nullmx.co.uk MX": { Status: 0, Answer: [{ type: 15, data: "0 ." }] },
    "gone.co.uk MX": { Status: 3 },
    "aonly.co.uk MX": { Status: 0 },
    "aonly.co.uk A": { Status: 0, Answer: [{ type: 1, data: "203.0.113.7" }] },
    "parked.co.uk MX": { Status: 0 },
    "parked.co.uk A": { Status: 0 },
  };
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (String(url).includes("flaky.co.uk")) throw new Error("network down");
    return dnsAnswer(String(url), table)!;
  });
  assert.equal(await acceptsMail("works.co.uk"), true);
  assert.equal(await acceptsMail("www.works.co.uk"), true, "the www. of a site is not part of the mail domain");
  assert.equal(await acceptsMail("nullmx.co.uk"), false, "a null MX means no mail at all");
  assert.equal(await acceptsMail("gone.co.uk"), false, "no such domain");
  assert.equal(await acceptsMail("aonly.co.uk"), true, "no MX, but the domain's own address takes mail");
  assert.equal(await acceptsMail("parked.co.uk"), false, "neither mail servers nor an address");
  assert.equal(await acceptsMail("flaky.co.uk"), undefined, "a failed lookup is unsure, not a no");
});

test("research drops an address whose domain takes no mail, and never uses a bounced one", async (t) => {
  withLookups(t);
  t.mock.method(venueTransport, "get", (url: string) => fetch(url));
  const table: Dns = {
    "www.lumenhalls.com A": { Status: 0, Answer: [{ type: 1 }] },
    "lumenhalls.com MX": { Status: 0, Answer: [{ type: 15, data: "0 ." }] },
    "www.ashgrove.co.uk A": { Status: 0, Answer: [{ type: 1 }] },
    "ashgrove.co.uk MX": MX("mx.ashgrove.co.uk"),
  };
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const u = String(url);
    const dns = dnsAnswer(u, table);
    if (dns) return dns;
    if (u.startsWith("https://www.lumenhalls.com")) return html("Lumen Halls", "Lumen Halls, 12 Greek St, London W1D 4DH. jobs@lumenhalls.com");
    if (u.startsWith("https://www.ashgrove.co.uk")) return html("Ashgrove", "Ashgrove, 3 Frith St, London W1D 3JR. jobs@ashgrove.co.uk info@ashgrove.co.uk");
    return new Response("", { status: 404 });
  });
  const lumen = await research("Lumen Halls", { timeoutMs: 3000 });
  assert.equal(lumen.contact.website, "https://www.lumenhalls.com", "the website is still kept");
  assert.equal(lumen.contact.email, undefined, "an address that can't receive mail is dropped");

  const ash = await research("Ashgrove", { timeoutMs: 3000, skip: new Set(["jobs@ashgrove.co.uk"]) });
  assert.equal(ash.contact.email, "info@ashgrove.co.uk", "the bounced hiring inbox is skipped for the next best");
});

test("OpenStreetMap: the venue near its address, with its own website, UK phone and email", () => {
  const json = {
    elements: [
      { tags: { name: "Bar Termini", amenity: "bar", website: "https://www.bar-termini.com" } },
      { tags: { name: "The Nightjar", amenity: "bar", "contact:website": "https://www.barnightjar.com", phone: "+44 20 7253 4101", email: "info@barnightjar.com" } },
      { tags: { name: "Nightjar Coffee", amenity: "cafe", website: "https://www.tripadvisor.co.uk/nightjar" } },
    ],
  };
  assert.deepEqual(parseOverpass(json, "Nightjar"), {
    name: "The Nightjar",
    website: "https://www.barnightjar.com",
    phone: "+44 20 7253 4101",
    email: "info@barnightjar.com",
  });
  assert.equal(parseOverpass({ elements: [{ tags: { name: "Ember Hall", website: "https://www.opentable.co.uk/ember" } }] }, "Ember Hall")?.website, undefined, "a listing site is not the venue's own");
  assert.equal(parseOverpass({ elements: [{ tags: { name: "Ember Hall", phone: "+1 212 555 0100" } }] }, "Ember Hall")?.phone, undefined, "only UK phones");
  assert.equal(parseOverpass({ elements: [{ tags: { name: "Saffron Lane" } }] }, "Kettle Yard"), undefined, "another place nearby");
  assert.equal(parseOverpass(null, "Kettle Yard"), undefined);
});

test("nightly research asks OpenStreetMap before Google Maps when guessing finds no site", async (t) => {
  withLookups(t);
  t.mock.method(venueTransport, "get", (url: string) => fetch(url));
  process.env.GOOGLE_PLACES_API_KEY = "test";
  t.after(() => delete process.env.GOOGLE_PLACES_API_KEY);
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    const u = String(url);
    asked.push(u);
    // Every guessed domain is missing; the venue's real site has an unguessable name.
    const dns = dnsAnswer(u, { "barnightjar.com MX": MX("mx.barnightjar.com") });
    if (dns) return dns;
    if (u.includes("overpass")) {
      assert.match(String(new URLSearchParams(String(init?.body)).get("data")), /around:250,51\.526400,-0\.087900/);
      return Response.json({ elements: [{ tags: { name: "Nightjar", amenity: "bar", website: "https://www.barnightjar.com", phone: "020 7253 4101" } }] });
    }
    if (u.startsWith("https://www.barnightjar.com")) return html("Nightjar", "Nightjar, 129 City Rd, London EC1V 1JB. hello@barnightjar.com");
    if (u.includes("places.googleapis.com")) throw new Error("Google Maps should not be asked");
    return new Response("", { status: 404 });
  });
  const r = await research("Nightjar", { timeoutMs: 8000, deep: true, near: "EC1V 1JB", at: { lat: 51.5264, lon: -0.0879 } });
  assert.equal(r.contact.website, "https://www.barnightjar.com");
  assert.equal(r.contact.email, "hello@barnightjar.com");
  assert.equal(r.contact.phone, "020 7253 4101");
  assert.equal(asked.filter((u) => u.includes("places.googleapis.com")).length, 0, "Maps' allowance is kept");

  // Without the venue's own location (only a registered office), OpenStreetMap isn't asked.
  asked.length = 0;
  await research("Nightjar", { timeoutMs: 3000, deep: true, near: "EC1V 1JB" });
  assert.equal(asked.filter((u) => u.includes("overpass")).length, 0);
});

test("emails are tagged with the agency and whether they went to a venue", async (t) => {
  process.env.RESEND_API_KEY = "re_test";
  delete process.env.OUTREACH_TEST_MODE;
  const sent: any[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response("{}");
  });
  const p = { id: "org_tags", name: "A", senderName: "B", replyTo: "me@agency.co.uk" };
  await sendEmail("gm@venue.co.uk", { subject: "s", text: "t" }, { ...p, outreachLive: true });
  await sendEmail("gm@venue.co.uk", { subject: "s", text: "t" }, { ...p, outreachLive: false });
  assert.deepEqual(sent[0].tags, [{ name: "org", value: "org_tags" }, { name: "mode", value: "live" }]);
  assert.deepEqual(sent[1].tags, [{ name: "org", value: "org_tags" }, { name: "mode", value: "test" }]);
});

test("a hard bounce retires the address everywhere; soft bounces, test emails and complaints don't", async () => {
  await db().ensureOrg("org_bounce", "Bounce Agency");
  const at = new Date().toISOString();
  const venue = (id: string, email: string): Venue => ({
    id, name: id, nameKey: id, sector: "restaurant", signals: [], firstSeen: at, updatedAt: at, score: 80,
    contact: { email, phone: "020 7946 0101", checkedAt: at, v: 2 },
  });
  await db().saveVenues([venue("b-one", "jobs@deadvenue.co.uk"), venue("b-two", "Jobs@DeadVenue.co.uk"), venue("b-three", "info@fine.co.uk")]);
  const live = { org: "org_bounce", mode: "live" };

  assert.equal((await handleResendEvent({ type: "email.bounced", data: { to: ["jobs@deadvenue.co.uk"], tags: live, bounce: { type: "Transient" } } })).action, "ignored", "a full mailbox");
  assert.equal((await handleResendEvent({ type: "email.bounced", data: { to: ["jobs@deadvenue.co.uk"], tags: { ...live, mode: "test" } } })).action, "ignored", "a test email to the agency");
  assert.equal((await handleResendEvent({ type: "email.delivered", data: { to: ["jobs@deadvenue.co.uk"], tags: live } })).action, "ignored");
  assert.equal((await db().optOuts("email")).size, 0);

  const r = await handleResendEvent({
    type: "email.bounced",
    data: { to: ["jobs@deadvenue.co.uk"], tags: [{ name: "org", value: "org_bounce" }, { name: "mode", value: "live" }], bounce: { type: "Permanent" } },
  });
  assert.deepEqual(r, { action: "bounced", emails: ["jobs@deadvenue.co.uk"], venues: 2 });
  assert.ok((await db().optOuts("email")).has("jobs@deadvenue.co.uk"));
  assert.equal(await db().isSuppressed("org_bounce", "jobs@deadvenue.co.uk"), true);
  const one = await db().getVenue("b-one");
  assert.equal(one?.contact?.email, undefined);
  assert.equal(one?.contact?.phone, "020 7946 0101", "the rest of the contact stays");
  assert.equal(one?.contact?.checkedAt, undefined, "researched again tonight");
  assert.equal((await db().getVenue("b-three"))?.contact?.email, "info@fine.co.uk");

  const c = await handleResendEvent({ type: "email.complained", data: { to: "gm@fine.co.uk", tags: live } });
  assert.equal(c.action, "complained");
  assert.equal(await db().isSuppressed("org_bounce", "gm@fine.co.uk"), true, "that agency never emails it again");
  assert.ok(!(await db().optOuts("email")).has("gm@fine.co.uk"), "other agencies still may");
});

test("a live email to an address that bounced before is not sent", async (t) => {
  process.env.RESEND_API_KEY = "re_test";
  delete process.env.OUTREACH_TEST_MODE;
  const sent: any[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response("{}");
  });
  const u = await ctx("user_bounced", "org_bounced", { replyTo: "owner@agency.co.uk", outreachLive: true });
  await handle(u, "chefs");
  const lead = (await db().getSearch("org_bounced", "user_bounced")).leads[0];
  await db().saveLead("org_bounced", { ...lead, contact: { email: "gm@gonevenue.co.uk", phone: "020 7946 0102" } });
  await db().optOut("email", "GM@gonevenue.co.uk");
  assert.match(await handle(u, "email 1"), /Not sent: gm@gonevenue\.co\.uk bounced before/);
  assert.equal(sent.length, 0);
  assert.equal((await db().getLead("org_bounced", lead.id))?.contact, undefined, "the dead address is forgotten");
});

test("Resend's Svix signatures are checked", () => {
  const secret = "whsec_" + Buffer.from("resend-test-secret").toString("base64");
  const body = '{"type":"email.bounced"}';
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", Buffer.from("resend-test-secret")).update(`msg_1.${ts}.${body}`).digest("base64");
  const h = { id: "msg_1", ts, sigs: `v1,bogus v1,${sig}` };
  assert.equal(signedBy(secret, body, h), true);
  assert.equal(signedBy(secret, body + " ", h), false, "a changed body");
  assert.equal(signedBy(secret, body, h, Date.now() + 600_000), false, "a replay");
  assert.equal(signedBy(secret, body, { id: null, ts, sigs: h.sigs }), false);
});
