import { neon } from "@neondatabase/serverless";

// Public, aggregate-only numbers for the landing page. Nothing here can identify an agency,
// a venue or a person: every figure is a count across all paying and trial agencies, with the
// demo org left out. A counter is only shown once it clears its floor, so the page never
// advertises a small number.

type StatKey = "agencies" | "searches" | "emails" | "won";
export type Stat = { key: StatKey; label: string; value: number };

const FLOORS: Record<StatKey, number> = {
  agencies: Number(process.env.STATS_MIN_AGENCIES) || 10,
  searches: Number(process.env.STATS_MIN_SEARCHES) || 1000,
  emails: Number(process.env.STATS_MIN_EMAILS) || 500,
  won: Number(process.env.STATS_MIN_WON) || 10,
};
const LABELS: Record<StatKey, string> = {
  agencies: "agencies using StaffScout",
  searches: "venue searches run",
  emails: "outreach emails sent",
  won: "contracts won",
};

// The homepage must never wait for, wake or depend on the database, so these are off until there is
// something worth showing (PUBLIC_STATS=on), and then counted once a day per instance.
const TTL_MS = 24 * 3600_000;
let cache: { at: number; stats: Stat[] } | undefined;

async function count(): Promise<Record<StatKey, number> | null> {
  const url = process.env.DATABASE_URL;
  if (!url || process.env.PUBLIC_STATS !== "on") return null;
  const sql = neon(url);
  const [row] = await sql`
    select
      (select count(*) from orgs where id <> 'demo')::int as agencies,
      (select count(*) from usage where org_id <> 'demo' and kind = 'search')::int as searches,
      (select count(*) from usage where org_id <> 'demo' and kind = 'email')::int as emails,
      (select count(*) from leads where org_id <> 'demo' and data->>'status' = 'won')::int as won`;
  return row as Record<StatKey, number>;
}

/** Counters that have cleared their floor, at most a day old. Never throws. */
export async function publicStats(now = Date.now()): Promise<Stat[]> {
  if (cache && now - cache.at < TTL_MS) return cache.stats;
  let stats: Stat[] = [];
  try {
    const c = await count();
    if (c) {
      stats = (Object.keys(FLOORS) as StatKey[])
        .filter((k) => c[k] >= FLOORS[k])
        .map((k) => ({ key: k, label: LABELS[k], value: c[k] }));
    }
  } catch {
    stats = cache?.stats ?? [];
  }
  cache = { at: now, stats };
  return stats;
}
