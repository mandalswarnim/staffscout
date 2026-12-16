// Records a privacy objection: `npm run optout -- venue "Cafe Joie"` or `npm run optout -- person "Maria Rossi"`.
// Uses DATABASE_URL from .env.local, so it acts on the real store.
import { optOut } from "../lib/optout.ts";

const [kind, ...rest] = process.argv.slice(2);
const value = rest.join(" ");
if ((kind !== "venue" && kind !== "person") || !value) {
  console.error('Usage: npm run optout -- venue "Venue name"   or   npm run optout -- person "Full Name"');
  process.exit(1);
}
console.log(kind, value, await optOut(kind, value));
