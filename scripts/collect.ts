// Runs the nightly collector by hand: `npm run collect -- fsa` (or adzuna, reed, companies-house,
// skiddle, enrich, prune, all). Writes to DATABASE_URL when set; otherwise to a throwaway in-memory store,
// which is handy to see what a source returns.
import { collect, pruneAll } from "../lib/collect.ts";
import { enrichAll } from "../lib/enrich.ts";
import { SOURCES, type SourceName } from "../lib/sources.ts";
import { db } from "../lib/db.ts";
import { LONDON } from "../lib/geo.ts";

const arg = process.argv[2] ?? "all";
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
