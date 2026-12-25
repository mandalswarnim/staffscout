import { absorb, place, pruneAll, type Summary } from "./collect.ts";
import { db } from "./db.ts";
import { licensed } from "./licensed.ts";
import { enrichAll, hunterRound } from "./enrich.ts";
import type { Venue } from "./types.ts";
import { SOURCES, startBudget, type SourceName } from "./sources.ts";

// The whole night in one run (/api/cron/nightly), inside the function's 300s limit:
// 1. every source fetched at once (one shared 45s deadline),
// 2. merged into the store one source at a time, so two sources never overwrite the same venue,
// 3. contact research in rounds of 40 while time is left,
// 4. Hunter for the best venues still without an email (optional, free plan),
// 5. stale signals pruned.

/** Retry tomorrow, then back off so a single broken area cannot block the rest. */
export async function nextTile(now: Date) {
  const day = Math.floor(now.getTime() / 864e5);
  const schedule = await db().osmSchedule();
  const retry = schedule.filter(t => t.failures && t.due <= day).sort((a,b) => a.due - b.due)[0];
  const unseen = Array.from({ length: 36 }, (_, i) => (day + i) % 36)
    .find(tile => !schedule.some(t => t.tile === tile));
  const oldest = schedule.filter(t => !t.failures).sort((a,b) => a.due - b.due)[0];
  const tile = retry?.tile ?? unseen ?? oldest?.tile;
  if (tile == null) return;
  return {
    tile,
    finish(ok: boolean) {
      const failures = ok ? 0 : (retry?.failures ?? 0) + 1;
      return db().scheduleOsm(tile, day + (ok ? 36 : Math.min(7, 2 ** (failures - 1))), failures);
    },
  };
}

export async function nightly(now = new Date(), { totalMs = 270_000, fetchMs = 45_000 } = {}): Promise<Summary[]> {
  const start = Date.now();
  const left = () => totalMs - (Date.now() - start);
  startBudget(fetchMs);
  const names = (Object.keys(SOURCES) as SourceName[]).filter(licensed);
  // Default to daily tiles. Weekly mode assumes regular extract imports.
  const week = `osm:${Math.floor(now.getTime() / (7 * 864e5))}`;
  const weekly = process.env.OSM_VENUES === "weekly";
  const area = process.env.OSM_VENUES === "off" ? undefined : await nextTile(now);
  const fetched = await Promise.all(
    names.map(async (n) => {
      const t = Date.now();
      if (n === "osm" && weekly && !(await db().firstTime(week))) return { n, found: null, ms: 0, done: true };
      if (n === "osm" && !area) return { n, found: null, ms: 0, done: false };
      const found = await SOURCES[n](now, n === "osm" ? area?.tile : undefined).catch((e) => {
        console.error("source failed", n, (e as Error).message);
        return null;
      });
      if (n === "osm" && !found?.length) {
        await area?.finish(false);
        if (weekly) await db().forget(week);
      }
      return { n, found, ms: Date.now() - t, done: false };
    }),
  );

  const out: Summary[] = [];
  for (const { n, found, ms, done } of fetched) {
    if (!found) {
      out.push({ source: n, found: 0, created: 0, updated: 0, skipped: done ? "already fetched this week" : "no API key, or the source did not answer", ms });
      continue;
    }
    const t = Date.now();
    const r = await absorb(found, await place(found), now);
    if (n === "osm" && found.length) await area?.finish(true);
    out.push({ source: n, found: found.length, ...r, ms: ms + Date.now() - t });
  }

  // Research while at least a minute is left for a round and the prune, plus 30s for Hunter if set.
  const hunterMs = process.env.HUNTER_API_KEY ? 30_000 : 0;
  let rounds = 0;
  const enriched: Summary = { source: "enrich", found: 0, created: 0, updated: 0, ms: 0 };
  const forHunter: Venue[] = [];
  while (left() > 75_000 + hunterMs) {
    const r = await enrichAll(now, { limit: 40, budgetMs: Math.min(45_000, left() - 60_000), forHunter });
    rounds++;
    enriched.found += r.found;
    enriched.updated += r.updated;
    enriched.ms += r.ms;
    if (!r.updated) break;
  }
  out.push({ ...enriched, skipped: rounds ? undefined : "no time left" });
  // Hunter (optional, free plan) for the best of tonight's venues still without an email.
  out.push(
    left() > 65_000
      ? await hunterRound(forHunter, now, Math.min(30_000, left() - 60_000))
      : { source: "hunter", found: 0, created: 0, updated: 0, skipped: "no time left", ms: 0 },
  );
  out.push(await pruneAll(now, start + totalMs));
  return out;
}

/** Did the night bring anything in? False when every source failed, so the heartbeat stays silent. */
export const collected = (night: Summary[]) => night.some((s) => s.source in SOURCES && !s.skipped && s.found > 0);
