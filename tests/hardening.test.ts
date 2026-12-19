import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "../lib/db.ts";
import { demoReply } from "../lib/demo.ts";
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

test("demo tabs have independent searches and pipelines and no public history", async () => {
  const store = memoryDb();
  const ask = (tab: string, text: string) => demoReply(tab, text, store);
  await ask("a", "hotels hiring chefs");
  const empty = await ask("b", "pipeline");
  assert.notEqual(await ask("a", "call 1"), await ask("b", "call 1"));
  assert.notEqual(await ask("a", "pipeline"), empty);
  assert.equal(await ask("b", "pipeline"), empty);
  assert.deepEqual(await store.pipeline("demo"), []);
  assert.deepEqual(await GET().json(), { turns: [] });
});
