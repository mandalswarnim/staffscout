import { absorb, place, pruneAll, type Summary } from "./collect.ts";
import { enrichAll } from "./enrich.ts";
import { SOURCES, startBudget, type SourceName } from "./sources.ts";

// The whole night in one run (/api/cron/nightly), inside the function's 300s limit:
// 1. every source fetched at once (one shared 45s deadline),
// 2. merged into the store one source at a time, so two sources never overwrite the same venue,
// 3. contact research in rounds of 40 while time is left,
// 4. stale signals pruned.

export async function nightly(now = new Date(), { totalMs = 270_000, fetchMs = 45_000 } = {}): Promise<Summary[]> {
  const start = Date.now();
  const left = () => totalMs - (Date.now() - start);
  startBudget(fetchMs);
  const names = Object.keys(SOURCES) as SourceName[];
  const fetched = await Promise.all(
    names.map(async (n) => {
      const t = Date.now();
      const found = await SOURCES[n]().catch((e) => {
        console.error("source failed", n, (e as Error).message);
        return null;
      });
      return { n, found, ms: Date.now() - t };
    }),
  );

  const out: Summary[] = [];
  for (const { n, found, ms } of fetched) {
    if (!found) {
      out.push({ source: n, found: 0, created: 0, updated: 0, skipped: "no API key, or the source did not answer", ms });
      continue;
    }
    const t = Date.now();
    const r = await absorb(found, await place(found), now);
    out.push({ source: n, found: found.length, ...r, ms: ms + Date.now() - t });
  }

  // Research while at least a minute is left for a round and the prune.
  let rounds = 0;
  const enriched: Summary = { source: "enrich", found: 0, created: 0, updated: 0, ms: 0 };
  while (left() > 75_000) {
    const r = await enrichAll(now, { limit: 40, budgetMs: Math.min(45_000, left() - 60_000) });
    rounds++;
    enriched.found += r.found;
    enriched.updated += r.updated;
    enriched.ms += r.ms;
    if (!r.updated) break;
  }
  out.push({ ...enriched, skipped: rounds ? undefined : "no time left" });
  out.push(await pruneAll(now));
  return out;
}
