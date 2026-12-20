import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db.ts";
import { absorb } from "../lib/collect.ts";
import { runMorning } from "../lib/morning.ts";
import { followUpDue, markStatus } from "../lib/followup.ts";
import { handle } from "../lib/brain.ts";
import { ctx } from "./helpers.ts";
import type { Lead } from "../lib/types.ts";
import type { Found } from "../lib/sources.ts";

process.env.CONTACT_LOOKUP = "off";
const DAY = 864e5;
const SOHO = { lat: 51.5137, lon: -0.1362 };

async function linked(userId: string, orgId: string) {
  const u = await ctx(userId, orgId);
  const code = await db().createLinkCode(userId, orgId);
  await db().consumeLinkCode(code, `hash_${userId}`);
  await db().setChat(userId, orgId, `chat_${userId}`);
  return u;
}
const lead = (id: string, extra: Partial<Lead> = {}): Lead => ({
  id, company: id, location: "Soho, London", roles: [], adCount: 0, newestAd: "", sector: "restaurant", score: 50, why: "", status: "new", ...extra,
});

test("follow-ups are due at 3 and 7 days after contact, and stop once the venue replies", () => {
  const now = Date.parse("2026-12-20T08:00:00Z");
  const l = markStatus(lead("x"), "contacted", new Date(now - 2 * DAY));
  assert.equal(followUpDue(l, now), null, "not yet");
  assert.equal(followUpDue(l, now + DAY), 3);
  l.followUps = 1;
  assert.equal(followUpDue(l, now + 2 * DAY), null, "one nudge at 3 days");
  assert.equal(followUpDue(l, now + 5 * DAY), 7);
  l.followUps = 2;
  assert.equal(followUpDue(l, now + 30 * DAY), null, "two nudges at most");
  assert.equal(followUpDue(markStatus(lead("y", { contactedAt: new Date(now - 9 * DAY).toISOString() }), "replied"), now), null);
});

test("morning message: new venues and due follow-ups, numbered so 'pitch 1' works; once a day", async (t) => {
  const sent: { url: string; text: string }[] = [];
  process.env.LINQ_API_KEY = "test";
  t.after(() => delete process.env.LINQ_API_KEY);
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    // Typing indicators have no body; only messages are recorded.
    if (String(url).endsWith("/messages")) sent.push({ url: String(url), text: JSON.parse(String(init.body)).message.parts[0].value });
    return new Response("{}");
  });

  const now = new Date();
  const found: Found[] = ["Morning Grill", "Dawn Bar"].map((name, i) => ({
    name, sector: "restaurant", postcode: "W1F 8JB", ...SOHO, placeFrom: "premises", contact: { email: `hello@venue${i}.co.uk`, phone: "020 7946 0101" },
    signal: { kind: "new", source: "fsa", ref: `m${i}`, title: "New premises", at: now.toISOString() },
  }));
  await absorb(found, ["W1F", "W1F"], now);
  const u = await linked("user_am", "org_am");
  await db().saveLead("org_am", lead("old-cafe", { company: "Old Cafe", status: "contacted", owner: "user_am", contactedAt: new Date(now.getTime() - 3 * DAY - 3600_000).toISOString(), followUps: 0 }));

  const r = await runMorning(now);
  const mine = sent.filter((s) => s.url.includes("chat_user_am"));
  assert.equal(mine.length, 3, "three bubbles: new venues, follow-ups, next step");
  assert.ok(r.sent >= 1);
  const text = mine.map((m) => m.text).join("\n\n");
  assert.match(mine[2].text, /Reply 1 to write to the first one/);
  assert.match(text, /Good morning/);
  assert.match(text, /1\. (Morning Grill|Dawn Bar)/);
  assert.match(text, /3\. Old Cafe: contacted 3 days ago/);
  assert.match(text, /morning off/);
  assert.equal((await db().getLead("org_am", "old-cafe"))?.followUps, 1, "the 3-day nudge is recorded");

  assert.match(await handle(u, "pitch 1"), /Draft for (Morning Grill|Dawn Bar)/, "the text's numbers are the member's list");

  await runMorning(now);
  assert.equal(sent.filter((s) => s.url.includes("chat_user_am")).length, 3, "only once a day");
});

test("no morning message when turned off, when unlinked, or when the agency has lapsed", async (t) => {
  const sent: string[] = [];
  process.env.LINQ_API_KEY = "test";
  t.after(() => delete process.env.LINQ_API_KEY);
  t.mock.method(globalThis, "fetch", async (url: string) => {
    sent.push(String(url));
    return new Response("{}");
  });
  const now = new Date();
  await absorb(
    [{ name: "Quiet Diner", contact: { email: "hello@quietdiner.co.uk", phone: "020 7946 0102" }, sector: "restaurant", postcode: "W1F 8JB", ...SOHO, placeFrom: "premises", signal: { kind: "new", source: "fsa", ref: "q-am", title: "New", at: now.toISOString() } }],
    ["W1F"],
    now,
  );

  const off = await linked("user_off", "org_off");
  assert.match(await handle(off, "morning off"), /Morning messages off/);
  const gone = await linked("user_gone", "org_gone");
  await db().unlink(gone.userId, "org_gone");
  // Lapsed: subscription cancelled and the run happens after the free trial has ended.
  await linked("user_lapsed", "org_lapsed");
  await db().setBilling("org_lapsed", { status: "canceled" });
  const lapsed = Date.parse((await db().getOrg("org_lapsed"))!.trialEndsAt) + DAY;

  await runMorning(new Date(lapsed));
  for (const who of ["chat_user_off", "chat_user_gone", "chat_user_lapsed"]) {
    assert.equal(sent.some((u) => u.includes(who)), false, who);
  }
  assert.match(await handle(off, "morning on"), /Morning messages on/);
});

test("a failed send is retried by the next run the same day", async (t) => {
  let ok = false;
  const sent: string[] = [];
  process.env.LINQ_API_KEY = "test";
  t.after(() => delete process.env.LINQ_API_KEY);
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (String(url).includes("chat_user_retry") && String(url).endsWith("/messages")) sent.push(String(url));
    return new Response("{}", { status: ok ? 200 : 500 });
  });
  const now = new Date();
  await absorb(
    [{ name: "Retry Rooms", contact: { email: "hello@retryrooms.co.uk", phone: "020 7946 0103" }, sector: "hotel", postcode: "W1F 8JB", ...SOHO, placeFrom: "premises", signal: { kind: "new", source: "fsa", ref: "r-am", title: "New", at: now.toISOString() } }],
    ["W1F"],
    now,
  );
  await linked("user_retry", "org_retry");
  await runMorning(now);
  ok = true;
  await runMorning(now);
  assert.equal(sent.length, 3, "one refused bubble (the rest held back), then the whole message the next run");
});
