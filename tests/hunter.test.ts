import { test } from "node:test";
import assert from "node:assert/strict";
import { guesses, hunt, parseDomainSearch, shareOf, wantsHunter } from "../lib/hunter.ts";
import { applyResearch, hunterRound } from "../lib/enrich.ts";
import { db } from "../lib/db.ts";
import type { Venue } from "../lib/types.ts";

const NOW = new Date("2026-12-16T02:00:00Z");
const venue = (id: string, extra: Partial<Venue> = {}): Venue => ({
  id, name: id, nameKey: id.toLowerCase().replace(/[^a-z0-9]/g, ""), sector: "restaurant", signals: [], firstSeen: NOW.toISOString(), updatedAt: NOW.toISOString(),
  score: 80, contact: { website: `https://www.${id.toLowerCase().replace(/[^a-z0-9]/g, "")}.co.uk`, checkedAt: NOW.toISOString() }, ...extra,
});

// Mocked Hunter: answers by endpoint, and records what was asked.
function mockHunter(t: any, answers: { account?: any; search?: any; verify?: Record<string, string>; status?: number }) {
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    const u = new URL(String(url));
    asked.push(u.pathname.replace("/v2/", "") + (u.searchParams.get("email") ? ` ${u.searchParams.get("email")}` : ""));
    assert.equal((init?.headers as Record<string, string>)["X-API-KEY"], "hk_test", "the key goes in a header, not the URL");
    assert.equal(u.searchParams.get("api_key"), null);
    if (answers.status) return new Response("{}", { status: answers.status });
    if (u.pathname.endsWith("/account")) return Response.json(answers.account ?? { data: { requests: { searches: { used: 0, available: 25 }, verifications: { used: 0, available: 50 } } } });
    if (u.pathname.endsWith("/domain-search")) return Response.json(answers.search ?? { data: { emails: [] } });
    if (u.pathname.endsWith("/email-verifier")) return Response.json({ data: { status: answers.verify?.[u.searchParams.get("email")!] ?? "invalid" } });
    return new Response("", { status: 404 });
  });
  return asked;
}
function withKey(t: any) {
  process.env.HUNTER_REDISTRIBUTION_RIGHTS = "yes";
  process.env.HUNTER_API_KEY = "hk_test";
  t.after(() => { delete process.env.HUNTER_REDISTRIBUTION_RIGHTS; delete process.env.HUNTER_API_KEY; });
}

test("each night spends only its share of what is left of the free allowance", () => {
  const account = (s: [number, number], v: [number, number], reset?: string) => ({
    data: { reset_date: reset, requests: { searches: { used: s[0], available: s[1] }, verifications: { used: v[0], available: v[1] } } },
  });
  // 16 days to the 1st of January.
  assert.deepEqual(shareOf(account([0, 25], [0, 50]), NOW), { searches: 2, verifications: 4 });
  assert.deepEqual(shareOf(account([24, 25], [50, 50]), NOW), { searches: 1, verifications: 0 });
  assert.deepEqual(shareOf(account([25, 25], [10, 50]), NOW).searches, 0, "used up: nothing tonight");
  assert.deepEqual(shareOf(account([0, 25], [0, 50], "2026-12-17"), NOW), { searches: 25, verifications: 50 }, "renews tomorrow: use the rest");
  assert.deepEqual(shareOf({ data: { requests: { credits: { used: 0, available: 64 } } } }, NOW), { searches: 2, verifications: 2 }, "one pool of credits");
  assert.deepEqual(shareOf(null, NOW), { searches: 0, verifications: 0 });
});

test("a manager's likely addresses follow the domain's pattern, else the two commonest", () => {
  assert.deepEqual(guesses("María Rossi", "lumen.co.uk", "{f}{last}"), ["mrossi@lumen.co.uk"]);
  assert.deepEqual(guesses("Tom O'Neill", "lumen.co.uk"), ["tom.oneill@lumen.co.uk", "tom@lumen.co.uk"]);
  assert.deepEqual(guesses("Jo Anne Lee", "lumen.co.uk", "{first}_{l}"), ["jo_l@lumen.co.uk"], "first and last name");
  assert.deepEqual(guesses("Madonna", "lumen.co.uk"), [], "a single name is too little to guess from");
  assert.deepEqual(guesses("Ana Silva", "lumen.co.uk", "nonsense"), ["ana.silva@lumen.co.uk", "ana@lumen.co.uk"]);
});

test("Hunter's domain search gives published addresses, people and the pattern", () => {
  const r = parseDomainSearch({
    data: {
      pattern: "{first}.{last}",
      emails: [
        { value: "Jobs@Lumen.co.uk", type: "generic", verification: { status: "valid" } },
        { value: "ana.silva@lumen.co.uk", first_name: "Ana", last_name: "Silva", position: "General Manager", verification: { status: "invalid" } },
        { value: "not-an-email" },
      ],
    },
  });
  assert.equal(r.pattern, "{first}.{last}");
  assert.deepEqual(r.emails.map((e) => [e.value, e.invalid]), [["jobs@lumen.co.uk", false], ["ana.silva@lumen.co.uk", true]]);
  assert.deepEqual(parseDomainSearch(null), { emails: [], pattern: undefined });
});

test("a published hiring inbox wins; invalid, bounced and third-party addresses are never used", async (t) => {
  withKey(t);
  const asked = mockHunter(t, {
    search: {
      data: {
        emails: [
          { value: "info@lumen.co.uk" },
          { value: "careers@lumen.co.uk", verification: { status: "invalid" } },
          { value: "jobs@lumen.co.uk" },
          { value: "hello@webdesigner.com" },
          { value: "maria.rossi@lumen.co.uk", first_name: "Maria", last_name: "Rossi", position: "General Manager" },
        ],
      },
    },
  });
  const budget = { searches: 1, verifications: 2 };
  const r = await hunt(venue("Lumen"), budget, new Set(["jobs@lumen.co.uk"]));
  assert.equal(r.email, "maria.rossi@lumen.co.uk", "jobs@ bounced, careers@ is invalid: the named manager beats info@");
  assert.equal(r.via, "hunter");
  assert.deepEqual(r.people, [{ name: "Maria Rossi", role: "General Manager", source: "Hunter" }]);
  assert.deepEqual(budget, { searches: 0, verifications: 2 }, "one search, no verification needed");
  assert.deepEqual(asked, ["domain-search"]);
});

test("with nothing published, a named manager's address is used only once Hunter verifies it", async (t) => {
  withKey(t);
  const asked = mockHunter(t, { search: { data: { emails: [] } }, verify: { "maria@ember.co.uk": "valid" } });
  const v = venue("Ember", { people: [{ name: "Maria Rossi", role: "General Manager", source: "venue website" }] });
  const budget = { searches: 1, verifications: 2 };
  const r = await hunt(v, budget);
  assert.deepEqual([r.email, r.via], ["maria@ember.co.uk", "verified-guess"]);
  assert.deepEqual(asked, ["domain-search", "email-verifier maria.rossi@ember.co.uk", "email-verifier maria@ember.co.uk"]);
  assert.deepEqual(budget, { searches: 0, verifications: 0 });

  // A catch-all ("accept_all") or unknown answer is not proof: nothing is stored.
  mockHunter(t, { verify: { "maria.rossi@ember.co.uk": "accept_all", "maria@ember.co.uk": "unknown" } });
  assert.equal((await hunt(v, { searches: 1, verifications: 2 })).email, undefined);
  // An opted-out person is never guessed for.
  const none = mockHunter(t, {});
  assert.equal((await hunt(v, { searches: 1, verifications: 2 }, new Set(), new Set(["maria rossi"]))).email, undefined);
  assert.deepEqual(none, ["domain-search"]);
});

test("Hunter refusing (allowance used, or a bad key) stops it for the night", async (t) => {
  withKey(t);
  mockHunter(t, { status: 429 });
  const budget = { searches: 3, verifications: 3 };
  assert.equal((await hunt(venue("Juniper"), budget)).email, undefined);
  assert.deepEqual(budget, { searches: 0, verifications: 0 });
  delete process.env.HUNTER_API_KEY;
  const asked = mockHunter(t, {});
  assert.equal((await hunt(venue("Juniper"), { searches: 3, verifications: 3 })).email, undefined);
  assert.equal(asked.length, 0, "no key: never called");
});

test("only good venues with a website and no email, at most once every 90 days", () => {
  assert.equal(wantsHunter(venue("A"), NOW), true);
  assert.equal(wantsHunter(venue("B", { score: 40 }), NOW), false, "a weak lead");
  assert.equal(wantsHunter(venue("C", { contact: { email: "info@c.co.uk", website: "https://c.co.uk" } }), NOW), false);
  assert.equal(wantsHunter(venue("D", { contact: {} }), NOW), false, "no website, no domain to ask about");
  assert.equal(wantsHunter(venue("E", { hunterAt: "2026-11-01T00:00:00Z" }), NOW), false, "asked recently");
  assert.equal(wantsHunter(venue("F", { hunterAt: "2026-08-01T00:00:00Z" }), NOW), true);
});

test("the nightly Hunter round fills the best venues within tonight's share, and keeps what it found", async (t) => {
  assert.equal((await hunterRound([venue("Kettle Yard")], NOW)).skipped, "no API key");
  withKey(t);
  const asked = mockHunter(t, {
    account: { data: { reset_date: "2026-12-17", requests: { searches: { used: 23, available: 25 }, verifications: { used: 50, available: 50 } } } },
    search: { data: { emails: [{ value: "events@saffronlane.co.uk" }] } },
  });
  const list = [venue("Kettle Yard", { score: 70 }), venue("Saffron Lane", { score: 95 }), venue("Olive Room", { score: 85 }), venue("Weak", { score: 30 })];
  const r = await hunterRound(list, NOW);
  assert.deepEqual([r.found, r.updated], [1, 2], "two searches left tonight: the two best venues");
  assert.equal(asked.filter((a) => a === "domain-search").length, 2);
  const saffron = await db().getVenue("Saffron Lane");
  assert.deepEqual([saffron?.contact?.email, saffron?.contact?.via, saffron?.hunterAt], ["events@saffronlane.co.uk", "hunter", NOW.toISOString()]);
  assert.equal((await db().getVenue("Olive Room"))?.hunterAt, NOW.toISOString(), "asked, found nothing: not asked again for 90 days");
  assert.equal(await db().getVenue("Kettle Yard"), null, "not reached tonight");

  // Next month's research finds no email on the site: Hunter's is kept. One found on the site wins.
  const later = new Date("2027-01-20T02:00:00Z");
  const kept = applyResearch(structuredClone(saffron!), { contact: { website: "https://www.saffronlane.co.uk" }, people: [] }, null, later);
  assert.deepEqual([kept.contact?.email, kept.contact?.via], ["events@saffronlane.co.uk", "hunter"]);
  const replaced = applyResearch(structuredClone(saffron!), { contact: { website: "https://www.saffronlane.co.uk", email: "jobs@saffronlane.co.uk" }, people: [] }, null, later);
  assert.deepEqual([replaced.contact?.email, replaced.contact?.via], ["jobs@saffronlane.co.uk", undefined]);
});
