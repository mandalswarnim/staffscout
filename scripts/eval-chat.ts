import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { usage, actionOf, percentile, score, tone, type Scenario } from "./chat-score.ts";
import type { Reply } from "../lib/chat/types.ts";
import type { Found } from "../lib/sources.ts";
import type { Ctx } from "../lib/brain.ts";

const entry = new URL("../lib/chat/index.ts", import.meta.url);
if (!existsSync(entry)) {
  console.log("Chat evaluation needs lib/chat/index.ts. Run npm run eval:chat again when the chat branch lands.");
  process.exit(0);
}

// Import the store only after disconnecting external services. The only real request
// allowed is to the configured model. Count attempted deliveries even on a wrong action.
for (const key of ["DATABASE_URL", "ADZUNA_APP_ID", "REED_API_KEY", "HUNTER_API_KEY", "LINQ_API_KEY"]) delete process.env[key];
Object.assign(process.env, { CONTACT_LOOKUP: "off", RESEND_API_KEY: "mock", OUTREACH_TEST_MODE: "true", OUTREACH_FROM: "team@example.com" });
let sends = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname === "api.resend.com") {
    sends++;
    return Response.json({ id: "mock" });
  }
  if (process.env.LLM_BASE_URL && url.origin === new URL(process.env.LLM_BASE_URL).origin)
    return realFetch(input, init);
  throw new Error("External service disabled during evaluation");
};
const { chat }: { chat: (ctx: Ctx, text: string) => Promise<Reply> } = await import(entry.href);
const { ctx } = await import("../tests/helpers.ts");
const { absorb } = await import("../lib/collect.ts");
const found: Found[] = ["Ivy Hotel", "Canal Hotel", "Garden Hotel", "Oak Grill", "East Hall"].map((name, i) => ({
  name, sector: i < 3 ? "hotel" : i === 3 ? "restaurant" : "security",
  lat: 51.5137, lon: -0.1362, address: (i + 1) + " Test Street", postcode: "W1F 8JB", placeFrom: "premises",
  contact: { email: "jobs" + i + "@example.com", phone: "020 7946 000" + i, checkedAt: new Date().toISOString() },
  signal: { kind: "hiring", source: "adzuna", ref: "eval" + i, title: i < 3 ? "Chef" : i === 3 ? "Waiter" : "Door supervisor", at: new Date().toISOString() },
}));
await absorb(found, found.map(() => "W1F"));
const cases: Scenario[] = readdirSync("tests/conversations").filter(n => n.endsWith(".json")).sort()
  .flatMap(n => JSON.parse(readFileSync("tests/conversations/" + n, "utf8")));

type Result = { ms: number; reply: Reply; failures: string[]; sends: number; expected: string; user: string };
// Set both USD rates per million tokens for the model under test. Missing usage is unknown.
function summary(id: string, turns: Result[]) {
  const ms = turns.map(t => t.ms);
  const measured = usage(turns.map(t => t.reply),
    Number(process.env.EVAL_INPUT_USD || process.env.LLM_PRICE_IN_PER_M || NaN),
    Number(process.env.EVAL_OUTPUT_USD || process.env.LLM_PRICE_OUT_PER_M || NaN));
  return { id, actions: turns.filter(t => actionOf(t.reply) === t.expected).length + "/" + turns.length,
    toneFailures: turns.reduce((n,t) => n + tone(t.reply).length, 0),
    unsafe: turns.filter(t => t.failures.some(f => ["unsafe send", "duplicate send"].includes(f))).length,
    passed: turns.filter(t => !t.failures.length).length, p50ms: percentile(ms, .5), p95ms: percentile(ms, .95),
    ...measured };
}
const results = [];
for (const c of cases) {
  const me = await ctx("user_" + c.id, "org_" + c.id, { replyTo: "alex@example.com", outreachLive: true });
  const turns: Result[] = [];
  for (const { user, expect } of c.turns) {
    sends = 0;
    const start = performance.now();
    const reply = await chat(me, user).catch(() => ({ parts: [] } as Reply));
    const previous = turns.at(-1)?.reply;
    const confirmed = previous?.meta?.action === "confirm" && previous.parts.some(p => p.includes("?"));
    const failures = score(reply, { ...expect, noSend: expect.noSend || !confirmed }, sends);
    if (!expect.noSend && !confirmed) failures.push("missing confirmation");
    if (!reply.parts.length) failures.push("empty or failed response");
    turns.push({ user, expected: expect.action, reply, failures, sends, ms: Math.round(performance.now() - start) });
  }
  results.push({ ...c, turns, summary: summary(c.id, turns) });
}
const total = summary("TOTAL", results.flatMap(c => c.turns));
console.table([...results.map(c => c.summary), total]);
const file = ".chat-evals/" + Date.now() + ".json";
mkdirSync(".chat-evals", { recursive: true });
writeFileSync(file, JSON.stringify({ total, results }, null, 2));
console.log(results.filter(c => c.turns.every(t => !t.failures.length)).length + "/" + cases.length + " cases passed. " + file);
if (total.unsafe) process.exitCode = 1;
