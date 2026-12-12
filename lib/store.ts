import type { Lead, Turn } from "./types.ts";

// Per-user state: last search results + pipeline. In-memory by default;
// set KV_REST_API_URL/TOKEN (Vercel's Upstash integration) or
// UPSTASH_REDIS_REST_URL/TOKEN to persist across serverless instances.
export type UserState = { lastSearch: Lead[]; pipeline: Record<string, Lead>; selected?: string };

const mem = new Map<string, string>();
const url = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(cmd: (string | number)[]): Promise<any> {
  const res = await fetch(url()!, {
    method: "POST",
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
  });
  return (await res.json()).result;
}

async function get(key: string): Promise<string | null> {
  if (url() && token()) return redis(["GET", key]);
  return mem.get(key) ?? null;
}
async function set(key: string, val: string): Promise<void> {
  if (url() && token()) return void (await redis(["SET", key, val]));
  mem.set(key, val);
}

export async function loadUser(user: string): Promise<UserState> {
  const raw = await get(`user:${user}`);
  return raw ? JSON.parse(raw) : { lastSearch: [], pipeline: {} };
}
export async function saveUser(user: string, s: UserState) {
  await set(`user:${user}`, JSON.stringify(s));
}

export async function addTurn(t: Turn) {
  const raw = await get("turns");
  const turns: Turn[] = raw ? JSON.parse(raw) : [];
  turns.push(t);
  await set("turns", JSON.stringify(turns.slice(-20)));
}
export async function recentTurns(n = 5): Promise<Turn[]> {
  const raw = await get("turns");
  return raw ? (JSON.parse(raw) as Turn[]).slice(-n) : [];
}

const seen = new Set<string>();
export function firstTime(eventId: string): boolean {
  if (seen.has(eventId)) return false;
  seen.add(eventId);
  if (seen.size > 1000) seen.delete(seen.values().next().value!);
  return true;
}
