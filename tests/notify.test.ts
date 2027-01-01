import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { db } from "../lib/db.ts";
import { noteFor, runDaily } from "../lib/notify/daily.ts";
import { offFrom, offLink } from "../lib/notify/email.ts";
import { subOf } from "../lib/notify/push.ts";
import type { Channel, Note, Reach } from "../lib/notify/types.ts";
import type { Lead } from "../lib/types.ts";
import { absorb } from "../lib/collect.ts";
import { ctx } from "./helpers.ts";

const sub = (id: string) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, keys: { p256dh: "k", auth: "a" } });
const reach = async (userId: string, orgId: string) => (await db().reachable({ userId, orgId }))[0];
const tue = new Date("2026-12-22T07:00:00Z");
const mon = new Date("2026-12-21T07:00:00Z");
const contacted = (at: Date, extra: Partial<Lead> = {}) => ({ id: "l1", company: "Secret Hotel", status: "contacted", contactedAt: at.toISOString(), followUps: 0, ...extra }) as Lead;

test("only real push services are accepted as an address", () => {
  assert.ok(subOf(sub("x")));
  assert.ok(subOf({ ...sub("x"), endpoint: "https://web.push.apple.com/abc" }));
  for (const endpoint of ["http://fcm.googleapis.com/x", "https://169.254.169.254/x", "https://localhost/x", "https://fcm.googleapis.com.evil.com/x", "https://fcm.googleapis.com:8443/x", "https://evilpush.apple.com.co/x", "nope"])
    assert.equal(subOf({ ...sub("x"), endpoint }), null, endpoint);
  assert.equal(subOf(null), null);
  assert.equal(subOf({ endpoint: "https://fcm.googleapis.com/x" }), null);
});

test("a reminder holds counts only, and isn't repeated for the same follow-up", () => {
  const since = new Date(tue.getTime() - 864e5);
  const due = contacted(new Date(tue.getTime() - 3 * 864e5));
  const note = noteFor("u", [due], [{ id: "v1" }, { id: "v2" }, { id: "l1" }], tue, since)!;
  assert.equal(note.body, "2 new venues and 1 follow-up due today.", "a venue already on their list isn't new");
  assert.doesNotMatch(JSON.stringify(note), /Secret Hotel/);
  assert.equal(noteFor("u", [contacted(new Date(tue.getTime() - 5 * 864e5))], [], tue, since), null, "told about it two days ago");
  assert.equal(noteFor("u", [{ ...due, owner: "colleague" }], [], tue, since), null, "a colleague's follow-up");
  assert.equal(noteFor("u", [{ ...due, followUpAt: null }], [], tue, since), null, "asked for no reminder");
  assert.ok(noteFor("u", [contacted(new Date(mon.getTime() - 5 * 864e5))], [], mon, new Date(mon.getTime() - 3 * 864e5)), "Monday covers the weekend");
});

test("only members who asked get one, once a day, while they belong to an agency with access", async () => {
  for (const [u, o] of [["n_on", "org_n1"], ["n_silent", "org_n1"], ["n_left", "org_n1"], ["n_lapsed", "org_n2"]]) await ctx(u, o);
  await db().savePush("n_on", "org_n1", sub("on"));
  await db().savePush("n_left", "org_n1", sub("left"));
  await db().savePush("n_lapsed", "org_n2", sub("lapsed"));
  await db().setBilling("org_n1", { status: "active" });
  await db().setBilling("org_n2", { status: "canceled" });
  const now = new Date(Date.now() + 15 * 864e5);
  await absorb([{ name: "Fresh Hall", sector: "events", postcode: "W1F 8JB", lat: 51.5137, lon: -0.1362, placeFrom: "premises", address: "1 Example Road", contact: { mailDomain: "freshhall.co.uk", checkedAt: new Date().toISOString(), website: "https://freshhall.co.uk", email: "hi@freshhall.co.uk", phone: "020 7946 0009" }, signal: { kind: "new", url: "https://ratings.food.gov.uk/business/1", source: "fsa", ref: "n1", title: "New", at: new Date().toISOString() } }], ["W1F"], now);
  const got: [Reach, Note][] = [];
  let works = false;
  const fake: Channel = { name: "fake", ready: () => true, wants: (r) => r.pushes.length > 0, send: async (r, n) => (got.push([r, n]), works) };
  const opts = { channels: [fake], list: async (u: string) => (u === "n_left" ? [] : ["org_n1", "org_n2"]) };
  assert.equal((await runDaily(now, opts)).failed, 1);
  assert.equal((await runDaily(now, { ...opts, channels: [{ ...fake, send: async () => { throw new Error("Clerk is down"); } }] })).failed, 1);
  works = true;
  assert.equal((await runDaily(now, opts)).sent, 1, "a failed one is tried again");
  assert.equal((await runDaily(now, opts)).sent, 0, "but not sent twice");
  const who = new Set(got.map(([r]) => r.userId));
  assert.equal(who.has("n_on"), true);
  assert.equal(who.has("n_silent"), false);
  assert.equal(who.has("n_lapsed"), false);
  assert.equal(who.has("n_left"), false);
  assert.equal(await reach("n_left", "org_n1"), undefined, "their device is forgotten with the membership");
});

test("a device belongs to whoever turned it on last, and only they can turn it off", async () => {
  await ctx("n_a", "org_n3");
  await ctx("n_b", "org_n4");
  await db().savePush("n_a", "org_n3", sub("shared"));
  await db().savePush("n_b", "org_n4", sub("shared"));
  assert.equal((await reach("n_a", "org_n3")).pushes.length, 0);
  await db().removePush(sub("shared").endpoint, "n_a");
  assert.equal((await reach("n_b", "org_n4")).pushes.length, 1);
  for (let i = 0; i < 7; i++) await db().savePush("n_a", "org_n3", sub(`d${i}`));
  assert.equal((await reach("n_a", "org_n3")).pushes.length, 5);
  await db().savePush("n_stranger", "org_n3", sub("stranger"));
  assert.equal(await reach("n_stranger", "org_n3"), undefined);
});

test("the daily email's off link works only for the person it was sent to", () => {
  const q = new URL(offLink("user_1", "org_1")).searchParams;
  assert.deepEqual(offFrom(q), { userId: "user_1", orgId: "org_1" });
  q.set("u", "user_2");
  assert.equal(offFrom(q), null);
  assert.equal(offFrom(new URLSearchParams()), null);
});

test("the service worker stores nothing and only opens this site's pages", async () => {
  const code = readFileSync("public/sw.js", "utf8");
  assert.doesNotMatch(code, /caches|addEventListener\("fetch"|indexedDB/);
  const on: Record<string, (e: any) => void> = {};
  const opened: string[] = [];
  const self = {
    addEventListener: (n: string, f: (e: any) => void) => (on[n] = f),
    location: { origin: "https://app.test" },
    clients: { matchAll: async () => [], openWindow: async (u: string) => opened.push(u) },
  };
  vm.runInNewContext(code, { self, URL });
  for (const url of ["/dashboard/venues", "https://evil.com/x", "//evil.com/x", undefined]) {
    let done: Promise<unknown> = Promise.resolve();
    on.notificationclick({ notification: { close() {}, data: { url } }, waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  }
  assert.deepEqual(opened, ["https://app.test/dashboard/venues", ...Array(3).fill("https://app.test/dashboard")]);
});
