import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test, { after, beforeEach } from "node:test";
import * as actions from "../lib/act.ts";
import { access } from "../lib/billing.ts";
import { chat } from "../lib/chat/index.ts";
import { db } from "../lib/db.ts";
import { newAgency } from "../lib/new-agency.ts";
import { hashUser } from "../lib/privacy.ts";
import { checkoutUrl, NotForSale, stripe } from "../lib/stripe.ts";
import type { Lead, Org } from "../lib/types.ts";
import { ctx, lapsed } from "./helpers.ts";

// Nobody uses StaffScout without a card: no date, setting or route is a way round it.
const ENV = { SUBSCRIPTIONS_OPEN: "true", STRIPE_PRICE_STARTER: "price_29", STRIPE_PRICE_ID: "price_49", STRIPE_SECRET_KEY: "sk_test_stub" };
const clear = () => { for (const k of [...Object.keys(ENV), "BILLING_TEST_ORGS", "STRIPE_PORTAL_SWITCH_CONFIGURATION"]) delete process.env[k]; };
beforeEach(() => { clear(); Object.assign(process.env, ENV); });
after(clear);

const DAY = 864e5;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const org = async (id: string) => (await db().getOrg(id))!;
/** Joined when a trial needed no card, with days of it still to go. */
const early = (o: Org, days = 9): Org => ({ ...o, cardFirst: false, subStatus: undefined, trialEndsAt: at(days) });

test("access needs a subscription in Stripe, whatever the settings say", async () => {
  await newAgency("org_card", "Card");
  await newAgency("org_card", "Card"); // the webhook and the first page both do this
  const o = await org("org_card");
  assert.ok(Date.parse(o.trialEndsAt) <= Date.now(), "no free days of its own");
  const blocked = { ok: false, state: "blocked" }, card = { ...blocked, needsCard: true }, active = { ok: true, state: "active" };
  const failed = (daysAgo: number, subStatus = "past_due") => ({ subStatus, periodStart: at(-daysAgo), periodEnd: at(30 - daysAgo) });
  const cases: [string, Org, object][] = [
    ["new", o, card],
    ["old, with days left and no card", early(o), card],
    ["old, trial ended", lapsed({ org: o }).org, blocked],
    ["trialing", { ...o, subStatus: "trialing" }, active],
    ["active", { ...o, subStatus: "active" }, active],
    ["past_due, day 2", { ...o, ...failed(2) }, { ok: true, state: "grace", daysLeft: 5 }],
    ["past_due, day 8", { ...o, ...failed(8) }, blocked],
    ["unpaid, day 8", { ...o, ...failed(8, "unpaid") }, blocked],
    // Days left over from an early trial don't help once Stripe has said no.
    ...["canceled", "incomplete", "incomplete_expired", "paused"].map((s): [string, Org, object] => [s, { ...early(o), ...failed(2, s) }, blocked]),
  ];
  for (const open of [undefined, "false", "true"]) for (const testing of [undefined, "org_card"]) {
    for (const [k, v] of [["SUBSCRIPTIONS_OPEN", open], ["BILLING_TEST_ORGS", testing]] as const) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
    for (const [name, agency, want] of cases) assert.deepEqual(access(agency), want, `${name}; open: ${open}; test agency: ${testing}`);
  }
});

test("checkout always takes a card, and Team isn't sold until people can move between plans", async (t) => {
  const made: any[] = [];
  const api = stripe();
  t.mock.method(api.prices, "retrieve", async (id: string) => ({ active: true, currency: "gbp", unit_amount: id === "price_49" ? 4900 : 2900, recurring: { interval: "month", interval_count: 1, usage_type: "licensed" } }));
  t.mock.method(api.customers, "create", async () => ({ id: "cus_req" }));
  t.mock.method(api.subscriptions, "list", async () => ({ data: [] }));
  t.mock.method(api.checkout.sessions, "list", () => []);
  t.mock.method(api.checkout.sessions, "create", async (p: object) => { made.push(p); return { status: "open", url: "https://checkout.example", expires_at: Date.now() / 1000 + 3600 }; });
  await newAgency("org_req", "Req");
  const o = await org("org_req"), old = early(o);
  await db().claimTrial("org_req_other", hashUser("user_repeat"));

  await checkoutUrl(o, undefined, "starter", "user_req");
  await checkoutUrl(old, undefined, "starter", "user_req");
  await checkoutUrl(o, undefined, "starter", "user_repeat");
  await checkoutUrl(o); // we don't know who is asking
  assert.deepEqual(made.map((m) => m.payment_method_collection), Array(4).fill("always"));
  const trials = made.map(({ subscription_data: { trial_end, trial_period_days } }) => [trial_end, trial_period_days]);
  assert.deepEqual(trials, [[undefined, 14], [Math.floor(Date.parse(old.trialEndsAt) / 1000), undefined], [undefined, undefined], [undefined, undefined]]);

  await assert.rejects(checkoutUrl(o, undefined, "team", "user_req"), NotForSale);
  assert.equal(made.length, 4);
  process.env.STRIPE_PORTAL_SWITCH_CONFIGURATION = "bpc_switch";
  await checkoutUrl(o, undefined, "team", "user_req");
  assert.deepEqual(made[4].line_items, [{ price: "price_49", quantity: 1 }]);
  assert.equal(made[4].payment_method_collection, "always");
});

// Every action a button can ask for. findLead only looks a venue up, for pages and actions that have checked.
type Me = Parameters<typeof actions.message>[0];
const ID = "req_venue";
const CALLS: Record<string, (me: Me) => Promise<unknown>> = {
  act: (me) => actions.act(me, ID, "pitch"),
  message: (me) => actions.message(me, ID),
  keepEdits: (me) => actions.keepEdits(me, ID, { draft: "Changed." }),
  sent: (me) => actions.sent(me, ID, { draft: "Changed." }),
  remind: (me) => actions.remind(me, ID, 3),
  replied: (me) => actions.replied(me, ID, "not_interested"),
  read: (me) => actions.read(me, ID, "What are your rates?"),
  unreply: (me) => actions.unreply(me, ID),
  newContact: (me) => actions.newContact(me, ID, "new@venue.example"),
  stopEmailing: (me) => actions.stopEmailing(me, ID, "asked"),
  setStage: (me) => actions.setStage(me, ID, "won"),
};
const TEXTS = ["hotels hiring chefs", "pitch 1", "won 1", "undo", "block gm@venue.example", "any tips?"];

test("every button and chat message is refused without a card, and changes nothing", async (t) => {
  const exported = Object.entries(actions).filter(([, v]) => typeof v === "function").map(([k]) => k);
  assert.deepEqual(exported.sort(), [...Object.keys(CALLS), "findLead"].sort(), "a new action needs a call here");
  Object.assign(process.env, { LLM_BASE_URL: "https://llm.test/v1", LLM_API_KEY: "k" });
  t.after(() => { delete process.env.LLM_BASE_URL; delete process.env.LLM_API_KEY; });
  const fetched = t.mock.method(globalThis, "fetch", async () => new Response("{}", { status: 500 }));

  const me = await ctx("user_req", "org_blocked", { name: "Bright Staff" });
  const lead = {
    id: ID, company: "Venue", sector: "hotel", location: "Soho", roles: ["Chef"], adCount: 1, newestAd: "", score: 60, why: "",
    status: "contacted", contactedAt: at(-1), draft: "Hello.", contact: { email: "gm@venue.example" },
    sends: [{ at: at(-1), by: "u", subject: "Chefs", text: "Hello.", to: "gm@venue.example", reason: "hiring", followUp: 0 }],
  } as unknown as Lead;
  await db().saveLead(me.org.id, lead);
  const undo = { kind: "stage" as const, at: at(0), label: "the reply", lead };
  await db().saveSearch(me.org.id, me.userId, { ...(await db().getSearch(me.org.id, me.userId)), leads: [lead], undo });
  const state = async () => {
    const { quick: _q, ...search } = await db().getSearch(me.org.id, me.userId);
    const used = await Promise.all(["search", "draft", "chat", "sent"].map((k) => db().usageSince(me.org.id, k, new Date(0))));
    return structuredClone({ search, used, leads: await db().pipeline(me.org.id), stopped: await db().suppressions(me.org.id) });
  };
  const before = await state();
  const noCard: Me[] = [{ ...me, org: { ...me.org, subStatus: undefined } }, { ...me, org: early(me.org) }, lapsed(me), { ...me, org: { ...me.org, subStatus: "canceled" } }];
  for (const who of noCard) {
    for (const [name, call] of Object.entries(CALLS)) {
      const r = await call(who);
      assert.equal(typeof r === "object" ? (r as actions.ActResult).ok : r, false, name);
      assert.deepEqual(await state(), before, name);
    }
    for (const text of TEXTS) {
      assert.equal((await chat(who, text)).meta?.action, "blocked", text);
      assert.deepEqual(await state(), before, text);
    }
  }
  assert.equal(fetched.mock.callCount(), 0, "no AI or search is paid for");
  assert.equal(await actions.setStage(me, ID, "won"), true, "the same venue moves once there is a card");
});

test("every dashboard page and app route checks for a card, so a new one can't forget", () => {
  const files = (dir: string, name: string) => readdirSync(dir, { recursive: true }).map(String).filter((f) => f.split("/").pop() === name).map((f) => `${dir}/${f}`);
  const read = (f: string) => readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "");

  const pages = files("app/(app)/(shell)/dashboard", "page.tsx");
  assert.ok(pages.length >= 5);
  for (const f of pages) assert.match(read(f), /await memberWithAccess\(/, f);
  assert.match(read("lib/session.ts"), /if \(!access\(me\.org\)\.ok\) redirect\("\/settings\/billing"\)/);

  const ALLOWED: Record<string, string> = {
    "app/api/app/act/route.ts": "every action in lib/act.ts checks",
    "app/api/app/brain/route.ts": "chat() in lib/chat/index.ts checks",
    "app/api/app/profile/route.ts": "settings: filled in while signing up, before the card",
    "app/api/app/notify/route.ts": "settings: the daily reminder itself checks",
  };
  for (const f of Object.keys(ALLOWED)) assert.ok(existsSync(f), `${f} has gone: take it off the list`);
  for (const f of ["act", "brain"]) assert.doesNotMatch(read(`app/api/app/${f}/route.ts`), /lib\/db\.ts/, "goes only through the checked code");
  const routes = [...files("app/api/app", "route.ts"), ...files("app/api/dashboard", "route.ts")];
  assert.ok(routes.length >= 6);
  for (const f of routes) if (!ALLOWED[f]) assert.match(read(f), /if \(!access\(me\.org\)\.ok\) return/, f);
});
