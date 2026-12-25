import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "../lib/db.ts";
import { demoReply } from "../lib/demo.ts";
import { publicReady } from "../lib/ready.ts";
import { collected } from "../lib/nightly.ts";
import { ready } from "../lib/ready.ts";
import { publicAddress, safeUrl, venueFetch, venueTransport } from "../lib/venue-fetch.ts";
import { GET } from "../app/api/turns/route.ts";

test("venue connections require public unicast addresses", () => {
  for (const address of ["127.0.0.1", "10.1.2.3", "169.254.1.1", "100.64.0.1", "::1", "fe80::1", "fc00::1", "::ffff:127.0.0.1", "2001:db8::1"]) {
    assert.equal(publicAddress(address), false, address);
  }
  for (const address of ["1.1.1.1", "2606:4700:4700::1111"]) assert.equal(publicAddress(address), true);
  assert.equal(safeUrl("https://user:pass@example.org"), false);
});

test("venue redirects are checked before each hop and bodies are bounded", async (t) => {
  const calls: string[] = [];
  const signal = AbortSignal.timeout(2000);
  t.mock.method(venueTransport, "get", async (url: string) => {
    calls.push(url);
    if (url.endsWith("/ok")) return new Response("abcdef");
    const location = url.endsWith("/first") ? "/second" : "http://localhost/";
    return new Response(null, { status: 302, headers: { location } });
  });
  await assert.rejects(venueFetch("https://example.org/first", {}, signal, 3));
  assert.deepEqual(calls, ["https://example.org/first", "https://example.org/second"]);
  assert.equal((await venueFetch("https://example.org/ok", {}, signal, 3)).text, "abc");
});

test("concurrent reservations respect both shared and individual caps", async () => {
  const store = memoryDb();
  const reserve = (client: string) => store.reserveUsage("demo", "demo", new Date(0), 12, client);
  const burst = (client: string) => Promise.all(Array.from({ length: 30 }, () => reserve(client)));
  assert.equal((await burst("a")).filter(Boolean).length, 10);
  assert.equal((await burst("b")).filter(Boolean).length, 2);
  assert.equal(await store.usageSince("demo", "demo", new Date(0)), 12);
});

test("demo: each tab keeps its own signed state, with no database, AI or shared history", async (t) => {
  t.mock.method(globalThis, "fetch", async () => assert.fail("the demo called an outside service"));
  process.env.LLM_BASE_URL = "https://llm.test/v1";
  process.env.LLM_API_KEY = "k";
  t.after(() => {
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_API_KEY;
  });
  const a1 = await demoReply("hotels hiring chefs");
  const a2 = await demoReply("pitch 1", a1.state);
  assert.match(a2.reply, /^Draft for /);
  assert.match((await demoReply("pipeline", a2.state)).reply, /Your venues \(1\)/);
  assert.match((await demoReply("undo", a2.state)).reply, /^Done/, "undo works in the demo");
  const empty = (await demoReply("pipeline")).reply;
  assert.match(empty, /Nothing on your list yet/, "another tab starts afresh");
  assert.match((await demoReply("email 1", a2.state)).reply, /your own account/);

  const [mac, body] = a2.state.split(".");
  const forged = Buffer.from(Buffer.from(body, "base64url").toString().replaceAll("Hotel", "Forged")).toString("base64url");
  for (const bad of [`${mac}.${forged}`, body, "x.y", "", 7, null, "a".repeat(100_000)]) {
    assert.equal((await demoReply("pipeline", bad)).reply, empty, "a changed token is ignored");
  }
  assert.equal((await demoReply("pipeline", a2.state, Date.now() + 2 * 3600_000)).reply, empty, "an old one expires");
  assert.deepEqual(await GET().json(), { turns: [] });
});

test("readiness says what is wrong without repeating the error", async () => {
  const fail = (message: string) => ready(Date.now(), { status: async () => { throw new Error(message); } });
  assert.equal((await fail("Server error (HTTP status 402): exceeded the quota")).database, "quota used up");
  const down = await fail("connect ECONNREFUSED ep-secret-host.neon.tech");
  assert.deepEqual([down.ready, down.database], [false, "unreachable"]);
  assert.doesNotMatch(JSON.stringify(down), /secret-host/);
  const at = (hours: number) => ready(Date.now(), { status: async () => ({ venuesSavedAt: new Date(Date.now() - hours * 36e5).toISOString() }) });
  assert.deepEqual([(await at(8)).ready, (await at(8)).nightlyLate, (await at(40)).nightlyLate], [true, false, true]);
});

test("the public readiness check asks the database once an hour, and the heartbeat needs real results", async () => {
  let asked = 0;
  const check = (ready: boolean) => async () => (asked++, { ready });
  const t0 = Date.now();
  assert.deepEqual(await Promise.all([publicReady(t0, check(false)), publicReady(t0, check(false))]), [false, false]);
  assert.equal(await publicReady(t0 + 61_000, check(true)), true);
  for (let i = 0; i < 20; i++) await publicReady(t0 + 62_000 + i * 60_000, check(true));
  assert.equal(asked, 2);
  const row = { source: "fsa", found: 0, created: 0, updated: 0, ms: 1 };
  assert.equal(collected([{ ...row, skipped: "down" }, { ...row, source: "enrich", found: 9 }]), false);
  assert.equal(collected([{ ...row, found: 3 }]), true);
});
