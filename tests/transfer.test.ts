import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryDb, postgresDb } from "../lib/db.ts";
import { scoreVenue } from "../lib/venues.ts";
import type { Venue } from "../lib/types.ts";

// The dashboard once downloaded every venue on each load and used up a month's database transfer in
// ten days. These budgets fail if that comes back. Run with `npm run test:pg` (a throwaway local
// database; `npm test` skips them). They also check that both stores give the same answers.
const url = process.env.TEST_DATABASE_URL;
const local = process.env.LOCAL_NEON;
const NOW = Date.now();
const DAY = 864e5;
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const KB = 1024;

const VENUES: Venue[] = Array.from({ length: 2000 }, (_, i) => {
  const hiring = i % 3 === 0;
  const v: Venue = {
    id: `t-${String(i).padStart(4, "0")}`, name: `Test Venue ${i}`, nameKey: `testvenue${i}`, sector: i % 4 ? "restaurant" : "hotel",
    address: `${i} Example Street`, postcode: "W1F 8JB", outcode: "W1F", placeFrom: i % 5 ? "premises" : "area",
    lat: 51.5074 + ((i % 97) - 48) / 160, lon: -0.1278 + ((i % 89) - 44) / 110,
    signals: Array.from({ length: hiring ? 1 + (i % 5) : 1 }, (_, j) => ({
      kind: hiring ? "hiring" as const : "new" as const, source: hiring ? "adzuna" as const : "fsa" as const, ref: `${i}-${j}`,
      title: hiring ? ["Sous Chef", "Waiter", "Door Supervisor", "Kitchen Porter"][(i + j) % 4] : "Awaiting first hygiene inspection",
      at: ago((i * 7 + j) % 27), url: hiring ? `https://jobs.example/${i}/${"x".repeat(100)}` : "https://ratings.food.gov.uk/business/1",
    })),
    contact: i % 2 ? { mailDomain: `venue${i}.example`, email: `jobs@venue${i}.example`, phone: "020 7946 0001", website: `https://venue${i}.example`, checkedAt: ago(1), v: 3 } : undefined,
    firstSeen: ago(i % 20), updatedAt: ago(0),
  };
  return { ...v, score: scoreVenue(v, NOW) };
});

test("dashboard reads stay within their transfer budgets, and both stores agree", { skip: !(url && local) && "run npm run test:pg" }, async () => {
  const pg = postgresDb(url!);
  const mem = memoryDb();
  const cost = async <T>(f: () => Promise<T>) => {
    const read = async () => Number(await (await fetch(`${local}/bytes`)).text());
    const before = await read();
    const value = await f();
    return { value, bytes: (await read()) - before };
  };
  const ids = (list: Venue[]) => list.map((v) => v.id);
  try {
    await Promise.all([pg.saveVenues(VENUES), mem.saveVenues(VENUES)]);
    await pg.ensureOrg("org_cost", "Cost");

    const due = await cost(() => pg.venuesToEnrich(ago(14), 40, 5));
    assert.ok(due.bytes < 120 * KB, `research queue used ${due.bytes} bytes`);
    assert.deepEqual(ids(due.value), ids(await mem.venuesToEnrich(ago(14), 40, 5)));
    const prune = await cost(() => pg.venuePage("", 500, ago(0)));
    assert.ok(prune.bytes < KB, `prune used ${prune.bytes} bytes for no due rows`);
    assert.deepEqual(prune.value, []);
    const overview = await cost(() => pg.venueOverview(NOW));
    assert.ok(overview.bytes < 10 * KB, `overview used ${overview.bytes} bytes`);
    assert.deepEqual(overview.value, await mem.venueOverview(NOW));

    const ready = await cost(() => pg.readyVenues({ limit: 45 }));
    assert.ok(ready.bytes < 120 * KB, `ready venues used ${ready.bytes} bytes`);
    assert.deepEqual(ids(ready.value), ids(await mem.readyVenues({ limit: 45 })));
    const since = ago(1.5);
    const not = ids(ready.value).slice(0, 3);
    assert.deepEqual(ids(await pg.readyVenues({ limit: 200, since, not })), ids(await mem.readyVenues({ limit: 200, since, not })));

    const unchanged = await cost(() => pg.dashRevision("org_cost", "u"));
    assert.ok(unchanged.bytes < KB, `the "has anything changed?" check used ${unchanged.bytes} bytes`);

    for (const role of ["any", "chef", "security"]) {
      for (const radiusKm of [2, 25]) {
        for (const sector of [undefined, "hotel" as const]) {
          const o = { near: { lat: 51.5136, lon: -0.1365 }, radiusKm, role, sector, limit: 30 };
          const hit = await cost(() => pg.searchVenues(o));
          const want = await mem.searchVenues(o);
          assert.ok(hit.bytes < 100 * KB, `a search used ${hit.bytes} bytes`);
          assert.deepEqual([hit.value.total, hit.value.hiring, ids(hit.value.venues)], [want.total, want.hiring, ids(want.venues)], JSON.stringify(o));
        }
      }
    }
    assert.equal((await pg.venueNamed("testvenue1999"))?.id, (await mem.venueNamed("testvenue1999"))?.id);

    // Every kind of change is noticed, by another server instance too.
    const other = postgresDb(url!);
    const rev = async () => (await pg.dashRevision("org_cost", "u")).venues;
    const top = ready.value[0];
    let last = await rev();
    const changed = async (what: string) => {
      const next = await rev();
      assert.notEqual(next, last, what);
      last = next;
    };
    await other.saveVenues([{ ...top, name: "Renamed" }]);
    await changed("an edit with the same score");
    await other.dropEmail(top.contact!.email!);
    await changed("a bounced address");
    assert.equal(ids(await pg.readyVenues({ limit: 2000 })).includes(top.id), false, "gone from the list at once");
    await other.deleteVenues([top.id]);
    await changed("a privacy objection");

    const mine = async () => (await pg.dashRevision("org_cost", "u")).mine;
    const before = await mine();
    await pg.ensureOrg("org_cost_b", "Other");
    await pg.saveLead("org_cost_b", { id: "x", company: "X", location: "", roles: [], adCount: 0, newestAd: "", sector: "other", score: 1, why: "", status: "new" });
    assert.equal(await mine(), before, "another agency's work changes nothing here");
    await pg.saveLead("org_cost", { id: "x", company: "X", location: "", roles: [], adCount: 0, newestAd: "", sector: "other", score: 1, why: "", status: "new" });
    assert.notEqual(await mine(), before);

    // Rows from before the columns existed, or written by an older deployment, are worked out once.
    const sql = (await import("@neondatabase/serverless")).neon(url!);
    await sql`update venues set facts_key = null, is_ready = false, is_lead = false`;
    const fresh = postgresDb(url!);
    const [a, b] = await Promise.all([fresh.venueOverview(NOW), fresh.readyVenues({ limit: 45 })]);
    assert.deepEqual([a.leads, b.length], [overview.value.leads - 1, 45], "filled in on first use");
    // An older deployment saves a venue after this one last checked: noticed at once, bad date and all.
    const id = b[0].id;
    const tag = (await fresh.dashRevision("org_cost", "u")).venues;
    await sql`update venues set data = jsonb_set(data #- '{contact,email}', '{signals,0,at}', '"31/12/2026"'), updated_at = now() + interval '1 second' where id = ${id}`;
    assert.notEqual((await fresh.dashRevision("org_cost", "u")).venues, tag);
    assert.equal((await sql`select is_ready from venues where id = ${id}`)[0].is_ready, false);
    assert.equal(ids(await fresh.readyVenues({ limit: 2000 })).includes(id), false);
  } finally {
    await pg.deleteVenues(VENUES.map((v) => v.id));
    await pg.deleteOrg("org_cost");
    await pg.deleteOrg("org_cost_b");
  }
});
