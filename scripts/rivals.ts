// Lists rival staffing, recruitment and guarding firms in the venue store: `npm run rivals`.
// `npm run rivals -- --apply` removes them and stops them being collected again.
// Uses DATABASE_URL from .env.local, so it acts on the real store.
import { purgeRivals } from "../lib/purge.ts";

const apply = process.argv.includes("--apply");
const rivals = await purgeRivals(apply);
for (const r of rivals) console.log(`${r.name}  (${r.why})`);
console.log(`${rivals.length} rival${rivals.length === 1 ? "" : "s"} ${apply ? "removed" : "found; run with -- --apply to remove them"}.`);
