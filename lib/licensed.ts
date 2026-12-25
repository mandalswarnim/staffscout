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

/**
 * A saved lead without what came from a source that is off. lib/db.ts does this to every lead it
 * reads, so no page, draft, chat reply or AI prompt sees it. A lead with ads but no signals came
 * straight from a live Adzuna search.
 */
export function shown(l: Lead): Lead {
  const signals = l.signals?.filter((s) => licensed(s.source));
  const live = !l.signals?.length && (l.roles.length > 0 || l.adCount > 0) && !licensed("adzuna");
  if (!live && signals?.length === l.signals?.length) return l;
  const ads = (signals ?? []).filter((s) => s.kind === "hiring");
  const roles = [...new Set(ads.map((s) => s.title))];
  // What is left of the reason and the score once the ads are taken out of them.
  const rest = l.why.split("; ").filter((p) => !/^\d+ (open roles?|events?)\b|subcontractor$/.test(p));
  const why = [ads.length ? `${ads.length} open role${ads.length > 1 ? "s" : ""} (${roles.slice(0, 3).join(", ")})` : "", ...rest].filter(Boolean).join("; ") || "active venue";
  return { ...l, why, signals, roles, adCount: ads.length, url: ads.find((s) => s.url)?.url, subcontract: ads.length ? l.subcontract : undefined, score: Math.min(l.score, ads.length ? 60 : 40) };
}
