import { test } from "node:test";
import assert from "node:assert/strict";
import { chat } from "../lib/chat/index.ts";
import { resetBudget } from "../lib/chat/budget.ts";
import { sayStreamer } from "../lib/chat/ai.ts";
import { eventStream } from "../lib/chat/sse.ts";
import { sendBubbles } from "../lib/linq.ts";
import type { StreamEvent } from "../lib/chat/types.ts";
import { ctx } from "./helpers.ts";

// Streaming to the app and bubbles to iMessage. No keys, no network.

process.env.CONTACT_LOOKUP = "off";

test("sayStreamer: streams only the say value, decoding escapes, across any chunk split", () => {
  const json = JSON.stringify({ action: "answer", args: {}, say: 'Charge £18 an hour, "fair".\nThen follow up \u00e9', quick: [] });
  for (const size of [1, 2, 3, 7, 50]) {
    let out = "";
    const feed = sayStreamer((t) => (out += t));
    for (let i = 0; i < json.length; i += size) feed(json.slice(i, i + size));
    assert.equal(out, 'Charge £18 an hour, "fair".\nThen follow up é', `chunk size ${size}`);
  }
});

test("chat: the AI path emits status, then deltas, then done with the checked reply", async (t) => {
  process.env.LLM_BASE_URL = "https://llm.test/v1";
  process.env.LLM_API_KEY = "k";
  resetBudget();
  t.after(() => {
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_API_KEY;
  });
  const content = JSON.stringify({ action: "answer", args: {}, say: "Most agencies charge £16 to £20 an hour for temp chefs.\n\nWant to see who to call today?", quick: [{ label: "See who to call today", send: "who should I call today" }] });
  t.mock.method(globalThis, "fetch", async (_url: string, init?: { body?: string }) => {
    assert.equal(JSON.parse(init!.body!).stream, true);
    const chunks = content.match(/.{1,9}/gs)!.map((c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`);
    chunks.push(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 900, completion_tokens: 60 } })}\n\ndata: [DONE]\n\n`);
    return new Response(chunks.join(""), { headers: { "content-type": "text/event-stream" } });
  });
  const events: StreamEvent[] = [];
  const u = await ctx("user_stream", "org_stream");
  const r = await chat(u, "what do people usually charge for temp chefs?", { onEvent: (e) => events.push(e) });
  assert.equal(events[0].type, "status");
  const deltas = events.filter((e) => e.type === "delta").map((e) => (e as { text: string }).text).join("");
  assert.equal(deltas, "Most agencies charge £16 to £20 an hour for temp chefs.\n\nWant to see who to call today?");
  assert.equal(events.at(-1)?.type, "done");
  assert.deepEqual((events.at(-1) as { reply: unknown }).reply, r);
  assert.equal(r.parts.length, 2);
  assert.equal(r.meta?.tokensIn, 900, "usage read from the last chunk");
});

test("chat: a command emits a status line and done, with no deltas", async () => {
  const events: StreamEvent[] = [];
  const u = await ctx("user_stream_cmd", "org_stream_cmd");
  await chat(u, "hotels hiring chefs", { onEvent: (e) => events.push(e) });
  assert.deepEqual(events.map((e) => e.type), ["status", "done"]);
  assert.match((events[0] as { text: string }).text, /Looking for venues/);
});

test("eventStream: one data line per event, always ending with done or error", async () => {
  const read = async (res: Response) => (await res.text()).split("\n\n").filter(Boolean).map((l) => JSON.parse(l.replace(/^data: /, "")));
  const ok = eventStream(async (emit) => {
    emit({ type: "status", text: "On it…" });
    emit({ type: "done", reply: { parts: ["Hi"] } });
    emit({ type: "status", text: "ignored after done" });
  });
  assert.equal(ok.headers.get("content-type"), "text/event-stream; charset=utf-8");
  assert.deepEqual((await read(ok)).map((e) => e.type), ["status", "done"]);
  const failed = eventStream(async (emit) => {
    emit({ type: "status", text: "On it…" });
    throw new Error("boom");
  });
  const events = await read(failed);
  assert.deepEqual(events.map((e) => e.type), ["status", "error"]);
  assert.doesNotMatch(events[1].text, /boom/, "no internal detail to the browser");
});

test("sendBubbles: one message per bubble, typing between them, stopping at a refusal", async (t) => {
  process.env.LINQ_API_KEY = "test";
  t.after(() => delete process.env.LINQ_API_KEY);
  const calls: string[] = [];
  let refuse = false;
  t.mock.method(globalThis, "fetch", async (url: string, init?: { method?: string; body?: string }) => {
    const u = String(url);
    calls.push(u.endsWith("/typing") ? `typing ${init?.method}` : `send ${JSON.parse(init!.body!).message.parts[0].value}`);
    return new Response("{}", { status: refuse && u.endsWith("/messages") ? 500 : 200 });
  });
  assert.equal(await sendBubbles("chat_1", ["one", "two", "three"], 1), true);
  assert.deepEqual(calls, ["send one", "typing POST", "send two", "typing POST", "send three", "typing DELETE"]);
  calls.length = 0;
  refuse = true;
  assert.equal(await sendBubbles("chat_1", ["one", "two"], 1), false);
  assert.deepEqual(calls, ["send one", "typing DELETE"]);
});
