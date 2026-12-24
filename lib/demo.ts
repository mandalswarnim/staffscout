import { handle } from "./brain.ts";
import { memoryDb, type Search } from "./db.ts";
import { redact, sign, signed } from "./privacy.ts";
import type { Lead, Org } from "./types.ts";

// The landing page's demo: fictional sample venues, no database, no AI and no outside services, so
// it costs nothing and works even when they are down. What the visitor has done so far travels with
// their browser as a signed token; a changed, expired or missing one simply starts the demo again.

const ORG: Org = {
  id: "demo", name: "Demo Staffing", senderName: "Sam", pitch: "London hospitality and security staffing",
  proof: "", replyTo: "", outreachLive: false, trialEndsAt: "9999-12-31T00:00:00.000Z",
};
const HOUR = 3600_000;
export const DEMO_STATE_MAX = 60_000; // characters
type State = { at: number; search: Search; pipeline: Lead[] };

function open(token: unknown, now: number): State | null {
  if (typeof token !== "string" || token.length > DEMO_STATE_MAX) return null;
  const dot = token.indexOf(".");
  const text = Buffer.from(token.slice(dot + 1), "base64url").toString();
  if (dot < 1 || !signed(text, token.slice(0, dot))) return null;
  const state = JSON.parse(text) as State;
  return now - state.at < HOUR ? state : null;
}

export async function demoReply(text: string, token?: unknown, now = Date.now()): Promise<{ reply: string; state: string }> {
  const store = memoryDb();
  await store.ensureOrg("demo", ORG.name);
  const before = open(token, now);
  if (before) {
    await store.saveSearch("demo", "demo", before.search);
    for (const lead of before.pipeline) await store.saveLead("demo", lead);
  }
  const reply = await handle({ org: ORG, userId: "demo", demo: true }, redact(text), store);
  const { leads, selected, undo } = await store.getSearch("demo", "demo");
  const state = JSON.stringify({ at: now, search: { leads, selected, undo }, pipeline: await store.pipeline("demo") } satisfies State);
  return { reply, state: `${sign(state)}.${Buffer.from(state).toString("base64url")}` };
}
