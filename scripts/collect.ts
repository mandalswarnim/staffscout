// Runs the nightly collector by hand: `npm run collect -- fsa` (or adzuna, reed, companies-house,
// skiddle, enrich, prune, all). Writes to DATABASE_URL when set; otherwise to a throwaway in-memory store,
// which is handy to see what a source returns.
import { collect, pruneAll } from "../lib/collect.ts";
import { enrichAll } from "../lib/enrich.ts";
import { SOURCES, type SourceName } from "../lib/sources.ts";
import { db } from "../lib/db.ts";
import { LONDON } from "../lib/geo.ts";

const arg = process.argv[2] ?? "all";

// Import one Overpass-style object per line. The database is the checkpoint for
// research. A file offset avoids repeating a completed import after interruption.
async function importMap(path: string) {
  const { createReadStream, existsSync, readFileSync, statSync, writeFileSync, mkdirSync } = await import("node:fs");
  const { createInterface } = await import("node:readline");
  const { createHash } = await import("node:crypto");
  const { parseOsmVenues } = await import("../lib/sources.ts");
  const { outcodeOf } = await import("../lib/geo.ts");
  const { absorb } = await import("../lib/collect.ts");
  const stamp = statSync(path);
  const key = createHash("sha256").update(JSON.stringify([path, stamp.size, stamp.mtimeMs, process.env.DATABASE_URL])).digest("hex");
  mkdirSync("output", { recursive: true });
  const checkpoint = "output/osm-" + key + ".cursor";
  const skip = process.env.DATABASE_URL && existsSync(checkpoint) ? Number(readFileSync(checkpoint, "utf8")) : 0;
  const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  const elements: unknown[] = [];
  let line = 0;
  const flush = async () => {
    const found = parseOsmVenues({ elements });
    const result = await absorb(found, found.map(f => outcodeOf(f.postcode)));
    if (process.env.DATABASE_URL) writeFileSync(checkpoint, String(line));
    console.log({ line, ...result });
    elements.length = 0;
  };
  for await (const raw of lines) {
    if (++line <= skip || !raw.trim()) continue;
    elements.push(JSON.parse(raw));
    if (elements.length === 500) await flush();
  }
  if (elements.length) await flush();
  console.log("© OpenStreetMap contributors, https://www.openstreetmap.org/copyright");
}

// Repeat the no-key benchmark without a database. A single visit per website
// host avoids repeatedly requesting a chain's pages for every branch.
async function pilot(path: string) {
  if (process.env.DATABASE_URL) throw new Error("Use an isolated checkout without DATABASE_URL");
  const { readFileSync, writeFileSync, appendFileSync, existsSync } = await import("node:fs");
  const { pool } = await import("../lib/sources.ts");
  const { research } = await import("../lib/contacts.ts");
  const { applyResearch } = await import("../lib/enrich.ts");
  const { researchSource } = await import("../lib/venues.ts");
  type Venue = import("../lib/types.ts").Venue;
  process.env.OSM_LOOKUP = "off";
  process.env.LICENSED_SOURCES = "";
  delete process.env.BRAVE_STORAGE_RIGHTS;
  delete process.env.PLACES_STORAGE_RIGHTS;
  const start = "output/pilot-start.json";
  const progress = "output/pilot.ndjson";
  if (!existsSync(start)) {
    await importMap(path);
    const fsa = await collect("fsa");
    if (fsa.skipped) throw new Error(fsa.skipped);
    writeFileSync(start, JSON.stringify(await db().venuePage("", 100_000)));
  }
  const rows: Venue[] = JSON.parse(readFileSync(start, "utf8"));
  const seen = new Set<string>();
  const rank = (v: Venue) =>
    (researchSource(v) === "fsa" ? 1000 : 0) + (v.contact?.website ? 100 : 0) +
    (v.mapEmail ? 25 : 0) + (v.postcode ? 15 : 0) +
    (v.sector === "events" ? 30 : v.sector === "hotel" ? 10 : /Pub|Bar|Nightclub/.test(v.signals[0].title) ? 20 : 0);
  const queue = rows.filter(v => researchSource(v) && (v.contact?.website || researchSource(v) === "fsa"))
    .sort((a, b) => rank(b) - rank(a)).filter(v => {
      if (!v.contact?.website) return true;
      const host = new URL(v.contact.website).hostname;
      if (seen.has(host)) return false;
      seen.add(host);
      return true;
    });
  const done = new Map<string, Venue>();
  if (existsSync(progress)) {
    for (const line of readFileSync(progress, "utf8").trim().split("\n").filter(Boolean)) {
      const v: Venue = JSON.parse(line);
      done.set(v.id, v);
    }
  }
  await pool(queue, 12, async (v, i) => {
    if (done.has(v.id)) return;
    const linkedOnly = i >= 1200;
    const result = await research(v.name, {
      website: v.contact?.website, near: v.postcode, deep: true, linkedOnly, timeoutMs: linkedOnly ? 6500 : 10500,
    });
    const updated = applyResearch(v, result, null, new Date());
    appendFileSync(progress, JSON.stringify(updated) + "\n");
    done.set(v.id, updated);
    if (!(done.size % 100)) console.log(done.size, "of", queue.length);
  });
  writeFileSync("output/pilot-end.json", JSON.stringify(rows.map(v => done.get(v.id) ?? v)));
}

if (arg === "pilot") {
  await pilot(process.argv[3]);
} else if (arg === "osm-file") {
  await importMap(process.argv[3]);
  if (!process.env.DATABASE_URL) {
    const { writeFileSync } = await import("node:fs");
    writeFileSync("output/map.json", JSON.stringify(await db().venuePage("", 100_000)));
  }
} else if (arg === "backfill") {
  if (!process.env.DATABASE_URL) throw new Error("Backfill needs a persistent store");
  const rounds = Number(process.argv[3] ?? 10);
  for (let i = 0; i < rounds; i++) {
    const summary = await enrichAll();
    console.log(summary);
    if (!summary.updated) break;
  }
} else {
  const names = arg === "all" ? (Object.keys(SOURCES) as SourceName[]) : [arg as SourceName];
  for (const n of names) {
    if (n === ("prune" as SourceName)) console.log(await pruneAll());
    else if (n === ("enrich" as SourceName)) console.log(await enrichAll());
    else if (!(n in SOURCES)) console.error(`Unknown source "${n}". Use: ${Object.keys(SOURCES).join(", ")}, enrich, prune, all`);
    else console.log(await collect(n));
  }
  if (!process.env.DATABASE_URL) {
    const top = await db().venuesNear(LONDON, 30, 10);
    for (const v of top) console.log(`${v.score}\t${v.name} (${v.outcode ?? "?"})\t${v.signals.map((s) => s.kind).join(",")}`);
  }
}
