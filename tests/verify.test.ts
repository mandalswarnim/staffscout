import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyBeforeSend, verifyEmail } from "../lib/hunter.ts";
import { handle } from "../lib/brain.ts";
import { db } from "../lib/db.ts";
import { ctx } from "./helpers.ts";
import type { Venue } from "../lib/types.ts";

// Mocked Hunter verifier (answers by address) and Resend (records what was sent).
function mock(t: any, answers: Record<string, string | number>) {
  const checked: string[] = [];
  const sent: any[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    const u = new URL(String(url));
    if (u.hostname === "api.hunter.io") {
      const email = u.searchParams.get("email")!;
      checked.push(email);
      const a = answers[email] ?? "valid";
      return typeof a === "number" ? new Response("{}", { status: a }) : Response.json({ data: { status: a } });
    }
    if (u.hostname === "api.resend.com") {
      sent.push(JSON.parse(String(init?.body)));
      return new Response("{}");
    }
    return new Response("", { status: 404 });
  });
  return { checked, sent };
}

function env(t: any) {
  process.env.HUNTER_API_KEY = "hk_test";
  process.env.RESEND_API_KEY = "re_test";
  delete process.env.OUTREACH_TEST_MODE;
  t.after(() => delete process.env.HUNTER_API_KEY);
}

test("Hunter's verifier: valid, invalid, or unsure; no answer means not checked", async (t) => {
  env(t);
  mock(t, { "a@x.co.uk": "valid", "b@x.co.uk": "invalid", "c@x.co.uk": "accept_all", "d@x.co.uk": "unknown", "e@x.co.uk": 429 });
  assert.equal(await verifyEmail("a@x.co.uk"), "valid");
  assert.equal(await verifyEmail("b@x.co.uk"), "invalid");
  assert.equal(await verifyEmail("c@x.co.uk"), "unsure", "a catch-all domain");
  assert.equal(await verifyEmail("d@x.co.uk"), "unsure");
  assert.equal(await verifyEmail("e@x.co.uk"), null, "allowance used up");
  delete process.env.HUNTER_API_KEY;
  assert.equal(await verifyEmail("a@x.co.uk"), null, "no key");
});

test("a check from the last 90 days is reused, an older one is redone", async (t) => {
  env(t);
  const { checked } = mock(t, {});
  const now = new Date("2026-12-16T12:00:00Z");
  const recent = { email: "jobs@x.co.uk", status: "unsure" as const, at: "2026-11-01T00:00:00Z" };
  assert.deepEqual(await verifyBeforeSend("Jobs@X.co.uk", [undefined, recent], now), recent);
  assert.equal(checked.length, 0);
  const old = { ...recent, at: "2026-08-01T00:00:00Z" };
  assert.deepEqual(await verifyBeforeSend("jobs@x.co.uk", [old], now), { email: "jobs@x.co.uk", status: "valid", at: now.toISOString() });
  assert.deepEqual(checked, ["jobs@x.co.uk"]);
  assert.equal(await verifyBeforeSend("other@x.co.uk", [recent], now) && checked.length, 2, "a check of another address doesn't count");
});

/** A live agency with one lead linked to a venue in the store. */
async function setup(id: string, email: string) {
  const at = new Date().toISOString();
  const venue: Venue = {
    id: `v-${id}`, name: `Venue ${id}`, nameKey: `venue${id}`, sector: "restaurant", signals: [], firstSeen: at, updatedAt: at, score: 80,
    contact: { email, website: "https://www.venue.co.uk", checkedAt: at },
  };
  await db().saveVenues([venue]);
  const u = await ctx(`user_${id}`, `org_${id}`, { replyTo: "owner@agency.co.uk", outreachLive: true });
  await handle(u, "chefs");
  const lead = (await db().getSearch(`org_${id}`, `user_${id}`)).leads[0];
  await db().saveLead(`org_${id}`, { ...lead, venueId: venue.id, contact: { email, phone: "020 7946 0103" } });
  return { u, venue, leadId: lead.id, org: `org_${id}` };
}

test("a live email is checked first; the check is kept on the lead and shared through the venue", async (t) => {
  env(t);
  const { checked, sent } = mock(t, {});
  const { u, venue, leadId, org } = await setup("valid", "jobs@venue.co.uk");
  assert.match(await handle(u, "email 1"), /Sent to jobs@venue\.co\.uk/);
  assert.deepEqual(checked, ["jobs@venue.co.uk"]);
  assert.deepEqual(sent.map((s) => s.to), [["jobs@venue.co.uk"]]);
  assert.equal((await db().getLead(org, leadId))?.contact?.verified?.status, "valid");
  assert.equal((await db().getVenue(venue.id))?.contact?.verified?.status, "valid", "other agencies reuse it");
  await handle(u, "email 1");
  assert.equal(checked.length, 1, "checked once, not on every send");
  assert.equal(sent.length, 2);
});

test("an address Hunter says doesn't exist is not sent, and is retired for everyone", async (t) => {
  env(t);
  const { sent } = mock(t, { "gm@deadvenue.co.uk": "invalid" });
  const { u, venue, leadId, org } = await setup("invalid", "gm@deadvenue.co.uk");
  assert.match(await handle(u, "email 1"), /Not sent: gm@deadvenue\.co\.uk doesn't exist/);
  assert.equal(sent.length, 0);
  assert.ok((await db().optOuts("email")).has("gm@deadvenue.co.uk"));
  assert.equal(await db().isSuppressed(org, "gm@deadvenue.co.uk"), true);
  assert.equal((await db().getVenue(venue.id))?.contact?.email, undefined, "researched again tonight");
  assert.equal((await db().getLead(org, leadId))?.contact, undefined);
});

test("a catch-all domain, an unknown answer or no answer still sends; test mode never checks", async (t) => {
  env(t);
  const { checked, sent } = mock(t, { "info@catchall.co.uk": "accept_all", "info@down.co.uk": 500 });
  const a = await setup("catchall", "info@catchall.co.uk");
  assert.match(await handle(a.u, "email 1"), /Sent to info@catchall\.co\.uk/);
  assert.equal((await db().getLead(a.org, a.leadId))?.contact?.verified?.status, "unsure");
  const b = await setup("down", "info@down.co.uk");
  assert.match(await handle(b.u, "email 1"), /Sent to info@down\.co\.uk/, "Hunter down: sent as before");
  assert.equal((await db().getLead(b.org, b.leadId))?.contact?.verified, undefined, "nothing stored, so it is checked next time");

  const c = await setup("testmode", "info@testmode.co.uk");
  await db().updateProfile(c.org, { outreachLive: false });
  const before = checked.length;
  assert.match(await handle(await ctx("user_testmode", c.org), "email 1"), /Test mode/);
  assert.equal(checked.length, before, "no credit spent on a test email");
  assert.equal(sent.length, 3);
});
