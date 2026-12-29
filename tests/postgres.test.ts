import { test } from "node:test";
import assert from "node:assert/strict";
import { postgresDb } from "../lib/db.ts";
import type { Lead, Venue } from "../lib/types.ts";

// Runs the real Postgres store end to end. Only with TEST_DATABASE_URL set (a Neon branch, not
// production): `TEST_DATABASE_URL=... npm test`. Everything it writes is deleted at the end.
const url = process.env.TEST_DATABASE_URL;
const run = Date.now().toString(36);
const org = `org_test_${run}`;
const other = `org_test_${run}_b`;
const lead = (id: string, status: Lead["status"] = "new"): Lead => ({
  id, company: id, location: "London", roles: ["Chef"], adCount: 1, newestAd: "", sector: "hotel", score: 60, why: "", status,
});

test("postgres store", { skip: !url && "set TEST_DATABASE_URL to run" }, async () => {
  const db = postgresDb(url!);
  try {
    const o = await db.ensureOrg(org, "PG Agency");
    assert.equal(o.name, "PG Agency");
    assert.ok(Date.parse(o.trialEndsAt) > Date.now() + 13 * 86_400_000);
    assert.equal((await db.ensureOrg(org, "Renamed")).name, "PG Agency", "a set name is not overwritten");
    assert.equal((await db.getOrg("demo"))?.trialEndsAt.slice(0, 4), "9999");

    await db.updateProfile(org, { senderName: "Sam", replyTo: "a@b.co" });
    assert.equal((await db.getOrg(org))?.replyTo, "a@b.co");

    await db.setBilling(org, { customerId: `cus_${run}`, subscriptionId: "sub_1", status: "active", priceId: "price_1", periodStart: "2027-01-01T00:00:00.000Z", periodEnd: "2027-02-01T00:00:00.000Z" });
    await db.setBilling(org, { status: "past_due" });
    const billed = (await db.orgByCustomer(`cus_${run}`))!;
    assert.equal(billed.id, org);
    assert.equal(billed.subStatus, "past_due");
    assert.equal(billed.priceId, "price_1", "an unchanged price is kept");
    assert.ok((await db.subscribedOrgs()).some((o) => o.id === org));
    assert.equal(billed.periodEnd, "2027-02-01T00:00:00.000Z", "an unchanged period end is kept");
    assert.equal(billed.periodStart, "2027-01-01T00:00:00.000Z", "an unchanged period start is kept");
    await db.setBilling(org, { endsAt: "2027-02-01T00:00:00.000Z", nextPriceId: "price_2" });
    await db.setBilling(org, { status: "active" });
    const ending = (await db.getOrg(org))!;
    assert.deepEqual([ending.endsAt, ending.nextPriceId], ["2027-02-01T00:00:00.000Z", "price_2"], "kept when unchanged");
    await db.setBilling(org, { endsAt: null, nextPriceId: null });
    assert.deepEqual([(await db.getOrg(org))?.endsAt, (await db.getOrg(org))?.nextPriceId], [undefined, undefined]);
    await db.setBilling(org, { periodStart: null, periodEnd: null });
    assert.equal((await db.getOrg(org))?.periodEnd, undefined);
    assert.equal((await db.getOrg(org))?.periodStart, undefined);

    await db.upsertMember("user_1", org, "org:admin");
    await db.upsertMember("user_1", org, "org:member");
    await db.saveSearch(org, "user_1", { leads: [lead("a"), lead("b")], selected: "a" });
    assert.deepEqual((await db.getSearch(org, "user_1")).leads.map((l) => l.id), ["a", "b"]);
    // The chat state kept beside the list: quick replies, the last change.
    const quick = [{ label: "Send it", send: "email 1" }];
    await db.saveSearch(org, "user_1", { leads: [lead("a")], selected: "a", quick });
    const st = await db.getSearch(org, "user_1");
    assert.deepEqual(st.quick, quick);
    assert.equal(st.undo, undefined);
    await db.saveLead(org, lead("a", "drafted"));
    await db.saveLead(org, lead("b"));
    await db.saveLead(org, lead("a", "won"));
    assert.deepEqual((await db.pipeline(org)).map((l) => [l.id, l.status]), [["a", "won"], ["b", "new"]]);
    await db.ensureOrg(other);
    assert.deepEqual(await db.pipeline(other), [], "agencies are isolated");

    await db.addTurn(org, { at: new Date().toISOString(), user: "user_1", role: "user", text: "hi" });
    await db.addTurn(org, { at: new Date().toISOString(), user: "user_1", role: "agent", text: "hello" });
    assert.deepEqual((await db.recentTurns(org, 5)).map((t) => t.text), ["hi", "hello"]);

    const attempts = await Promise.all(Array.from({ length: 8 }, () =>
      db.reserveUsage(org, "email", new Date(0), 3)));
    assert.equal(attempts.filter(Boolean).length, 3);
    assert.equal(await db.usageSince(org, "email", new Date(0)), 3);

    await db.addUsage(org, "draft");
    await db.addUsage(org, "draft");
    assert.equal(await db.usageSince(org, "draft", new Date(Date.now() - 60_000)), 2);

    await db.suppress(org, "GM@Venue.co.uk ");
    assert.equal((await db.suppressions(org)).includes("gm@venue.co.uk"), true);
    assert.equal((await db.suppressions(other)).length, 0);

    const evt = `test:${run}`;
    assert.equal(await db.firstTime(evt), true);
    assert.equal(await db.firstTime(evt), false);
    await db.forget(evt);
    assert.equal(await db.firstTime(evt), true);
    await db.forget(evt);

    // Card-first agencies start with no trial, and a person's or card's one trial goes to one agency.
    const carded = await db.ensureOrg(`${org}_card`, "Card", true);
    assert.equal(carded.cardFirst, true);
    assert.ok(Date.parse(carded.trialEndsAt) <= Date.now() + 60_000);
    assert.equal((await db.getOrg(org))!.cardFirst, false);
    await db.setBilling(carded.id, { trialRefused: true });
    await db.setBilling(carded.id, { status: "canceled" });
    assert.equal((await db.getOrg(carded.id))!.trialRefused, true);
    await db.deleteOrg(carded.id);
    const who = `card_${run}`;
    assert.equal(await db.hadTrial(org, who), false);
    assert.deepEqual((await Promise.all([db.claimTrial(org, who), db.claimTrial(other, who)])).filter(Boolean).length, 1);
    const winner = (await db.claimTrial(org, who)) ? org : other;
    assert.equal(await db.claimTrial(winner, who), true, "safe to repeat");
    assert.equal(await db.hadTrial(winner === org ? other : org, who), true);
    for (const id of [`trial:${who}`, `trial:${who}:${winner}`]) await db.forget(id);

    const push = { endpoint: `https://fcm.googleapis.com/${run}`, keys: { p256dh: "k", auth: "a" } };
    const mine = { userId: "user_1", orgId: org };
    await db.savePush("user_1", org, push);
    await db.setDailyEmail("user_1", org, true);
    assert.deepEqual(await db.reachable(mine), [{ ...mine, dailyEmail: true, pushes: [push] }]);
    assert.ok((await db.reachable()).some((m) => m.orgId === org));
    for (let i = 0; i < 6; i++) await db.savePush("user_1", org, { ...push, endpoint: `${push.endpoint}/${i}` });
    assert.equal((await db.reachable(mine))[0].pushes.length, 5);
    await db.removePush(`${push.endpoint}/5`, "someone_else");
    assert.equal((await db.reachable(mine))[0].pushes.length, 5, "only its owner can remove a device");
    await db.removePush(`${push.endpoint}/5`);
    assert.equal((await db.reachable(mine))[0].pushes.length, 4);
    await db.removeMember("user_1", org);
    assert.deepEqual(await db.reachable(mine), []);

    // Venue store (shared by all agencies).
    const venue = (id: string, lat: number, score: number): Venue => ({
      id, name: id, nameKey: `key${run}`, sector: "hotel", lat, lon: -0.13, score, signals: [], firstSeen: "", updatedAt: "",
    });
    const near = venue(`v_${run}_a`, 51.5137, 40);
    const far = venue(`v_${run}_b`, 51.75, 90);
    await db.saveVenues([near, far]);
    await db.saveVenues([{ ...near, score: 60 }]);
    assert.deepEqual((await db.venuesByKeys([`key${run}`])).map((v) => v.id).sort(), [near.id, far.id]);
    const nearby = async () => (await db.venuesNear({ lat: 51.5137, lon: -0.13 }, 3, 10))
      .filter((v) => v.nameKey === `key${run}`);
    const first = await nearby();
    assert.deepEqual(first.map((v) => [v.id, v.score]), [[near.id, 60]]);
    first[0].score = 0;
    assert.equal((await nearby())[0].score, 60, "callers cannot mutate cached venues");
    const writer = postgresDb(url!);
    await writer.saveVenues([{ ...near, score: 60, name: "Updated" }]);
    assert.equal((await nearby())[0].name, "Updated", "same-score updates invalidate the cache");
    assert.ok((await db.venuePage(`v_${run}_a`, 5)).some((v) => v.id === far.id), "pages run in id order");
    assert.equal((await db.getVenue(near.id))?.score, 60);
    assert.equal(await db.getVenue(`v_${run}_none`), null);
    await writer.deleteVenues([near.id]);
    assert.deepEqual(await nearby(), [], "deleted venues disappear across instances");
    await db.optOut("person", `Test Person ${run}`);
    assert.ok((await db.optOuts("person")).has(`test person ${run}`));
  } finally {
    await db.deleteVenues([`v_${run}_a`, `v_${run}_b`]);
    // Opt-outs are kept forever in production; remove only this test's row.
    await (await import("@neondatabase/serverless")).neon(url!)`delete from optouts where value = ${`test person ${run}`}`;
    await db.deleteOrg(org);
    await db.deleteOrg(other);
  }
  assert.equal(await db.getOrg(org), null);
});
