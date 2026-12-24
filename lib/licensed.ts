import type { Lead, Signal, Venue } from "./types.ts";

// Sources whose terms we don't have permission to use in a paid product stay off until we do: name
// them in LICENSED_SOURCES (e.g. "adzuna,reed") once the owner has agreed in writing. Off means not
// collected, not searched, and anything already stored from them is not shown or scored; it expires
// from the store by itself within a month (prune in lib/venues.ts).
// Public registers, open data (OpenStreetMap, credited on the site) and what a venue publishes itself.
const OPEN: Signal["source"][] = ["fsa", "companies-house", "osm", "website"];

export const licensedKey = () => process.env.LICENSED_SOURCES ?? "";
export const licensed = (source: Signal["source"]): boolean =>
  OPEN.includes(source) || licensedKey().split(",").some((s) => s.trim() === source);

/** A venue's signals we may use. */
export const signalsOf = (v: Pick<Venue, "signals">): Signal[] => v.signals.filter((s) => licensed(s.source));

/** A saved lead without what came from a source that is off. */
export function shown<T extends Pick<Lead, "signals" | "roles" | "adCount" | "url" | "why">>(l: T): T {
  if (!l.signals?.some((s) => !licensed(s.source))) return l;
  const signals = l.signals.filter((s) => licensed(s.source));
  const ads = signals.filter((s) => s.kind === "hiring");
  const why = l.why.replace(/^\d+ open roles? \([^)]*\)(, posted in the last 48h)?(; )?/, "") || "active venue";
  return { ...l, why: ads.length ? l.why : why, signals, roles: [...new Set(ads.map((s) => s.title))], adCount: ads.length, url: ads.find((s) => s.url)?.url };
}
