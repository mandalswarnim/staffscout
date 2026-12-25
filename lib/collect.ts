import { addressOf } from "./contacts.ts";
import type { Venue } from "./types.ts";
import { db } from "./db.ts";
import { districts, geocode, outcodeOf } from "./geo.ts";
import { placeAreas, SOURCES, startBudget, type Found, type SourceName } from "./sources.ts";
import { licensed } from "./licensed.ts";
import { match, merge, nameKey, newVenue, prune, scoreVenue } from "./venues.ts";

// The nightly collector (/api/cron/collect). One source per run, so each fits in a function's time limit.

export type Summary = { source: string; found: number; created: number; updated: number; skipped?: string; ms: number };

/** Fills in each find's point and postcode district, using free postcode lookups. */
export async function place(found: Found[]): Promise<(string | undefined)[]> {
  await placeAreas(found);
  const points = await geocode(found.filter((f) => f.postcode && f.lat == null).map((f) => f.postcode!));
  for (const f of found) {
    const p = f.postcode && f.lat == null ? points.get(f.postcode) : undefined;
    if (p) Object.assign(f, { lat: p.lat, lon: p.lon });
  }
  // Job boards give a point but no postcode: the nearest district is close enough to match on.
  const rough = found.map((f, i) => ({ f, i })).filter(({ f }) => !f.postcode && f.lat != null && f.signal.source !== "osm");
  const near = await districts(rough.map(({ f }) => ({ lat: f.lat!, lon: f.lon! })));
  const out = found.map((f) => outcodeOf(f.postcode));
  rough.forEach(({ i }, j) => (out[i] = near[j]));
  return out;
}

/** Keep branches of a chain together so we do not re-read every earlier branch
 * once per batch. A single unusually large chain can fill a batch on its own. */
export function* mapBatches(rows: Found[], size = 500) {
  const groups = new Map<string, Found[]>();
  for (const row of rows) {
    const key = nameKey(row.name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  let batch: Found[] = [];
  for (const group of groups.values()) {
    if (batch.length && batch.length + group.length > size) {
      yield batch;
      batch = [];
    }
    batch.push(...group);
  }
  if (batch.length) yield batch;
}

/** Merges finds into the store: the same venue from any source, any night, becomes one record. */
export async function absorb(found: Found[], outcodes: (string | undefined)[], now = new Date()): Promise<{ created: number; updated: number }> {
  // Venues and people who objected are never collected again.
  // Rival staffing and guarding firms found by research are skipped the same way.
  const [noVenues, noPeople, rivals, bounced] = await Promise.all([db().optOuts("venue"), db().optOuts("person"), db().optOuts("rival"), db().optOuts("email")]);
  const kept = found
    .map((f, i) => ({ f, outcode: outcodes[i] }))
    .filter(({ f }) => !noVenues.has(nameKey(f.name)) && !rivals.has(nameKey(f.name)))
    .map(({ f, outcode }) => ({ f: f.people ? { ...f, people: f.people.filter((p) => !noPeople.has(p.name.toLowerCase())) } : f, outcode }));
  found = kept.map((k) => k.f);
  outcodes = kept.map((k) => k.outcode);
  const keys = [...new Set(found.map((f) => nameKey(f.name)).filter((k) => k.length >= 3))];
  const stored = await db().venuesByKeys(keys);
  const byKey = new Map<string, Venue[]>();
  for (const v of stored) byKey.set(v.nameKey, [...(byKey.get(v.nameKey) ?? []), v]);
  const taken = new Set(stored.map((v) => v.id));
  const changed = new Map<string, Venue>();
  let created = 0;
  found.forEach((f, i) => {
    const key = nameKey(f.name);
    if (key.length < 3) return;
    const candidates = byKey.get(key) ?? [];
    let v = match(f, candidates, outcodes[i]);
    if (!v) {
      v = newVenue(f, taken, now);
      byKey.set(key, [...candidates, v]);
      created++;
    }
    if (f.contact?.email && (bounced.has(f.contact.email.toLowerCase()) || [...noPeople].some(name => addressOf(f.contact!.email!, name))))
      delete f.contact.email;
    merge(v, f, outcodes[i], now);
    changed.set(v.id, v);
  });
  const list = [...changed.values()];
  for (const v of list) v.score = scoreVenue(v, now.getTime());
  await db().saveVenues(list);
  return { created, updated: list.length - created };
}

export async function collect(source: SourceName, now = new Date()): Promise<Summary> {
  const start = Date.now();
  if (!licensed(source)) return { source, found: 0, created: 0, updated: 0, skipped: "off: no permission yet (LICENSED_SOURCES)", ms: 0 };
  startBudget();
  const found = await SOURCES[source]();
  if (!found) return { source, found: 0, created: 0, updated: 0, skipped: "no API key, or the source did not answer", ms: Date.now() - start };
  const outcodes = await place(found);
  const { created, updated } = await absorb(found, outcodes, now);
  return { source, found: found.length, created, updated, ms: Date.now() - start };
}

/** Drops stale signals and venues with none left, and rescores the rest. */
export async function pruneAll(now = new Date(), deadline = Infinity): Promise<Summary> {
  await db().pruneDemo();
  const start = Date.now();
  let after = "";
  let updated = 0;
  let removed = 0;
  while (Date.now() < deadline) {
    const page = await db().venuePage(after, 500, now.toISOString());
    if (!page.length) break;
    after = page[page.length - 1].id;
    const gone: string[] = [];
    const keep: Venue[] = [];
    for (const v of page) {
      const p = prune(v, now.getTime());
      if (!p) gone.push(v.id);
      else {
        const score = scoreVenue(p, now.getTime());
        if (p.signals.length !== v.signals.length || score !== v.score) keep.push({ ...p, score });
      }
    }
    await db().deleteVenues(gone);
    await db().saveVenues(keep);
    removed += gone.length;
    updated += keep.length;
  }
  return { source: "prune", found: removed, created: 0, updated, ms: Date.now() - start };
}
