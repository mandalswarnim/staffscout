import type { Lead, Venue } from "./types.ts";
import { signalsOf } from "./licensed.ts";

// The numbers behind the dashboard overview. Pure functions, so they're easy to test.

export type Kind = "hiring" | "new" | "event";
export type Day = { day: string; hiring: number; new: number; event: number };

const DAY = 864e5;
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
/** The London calendar day of a moment, as YYYY-MM-DD. */
export const londonDay = (t: number | string) => fmt.format(new Date(t));

/**
 * When a venue started needing staff, and why: the newest job ad if it's hiring, otherwise the
 * day StaffScout found it (a new opening, or events coming up). One entry per venue.
 */
export function signalOf(v: Venue): { kind: Kind; at: string } | null {
  const signals = signalsOf(v);
  const ads = signals.filter((s) => s.kind === "hiring").map((s) => s.at).sort();
  if (ads.length) return { kind: "hiring", at: ads[ads.length - 1] };
  if (signals.some((s) => s.kind === "new")) return { kind: "new", at: v.firstSeen };
  if (signals.some((s) => s.kind === "event")) return { kind: "event", at: v.firstSeen };
  return null;
}

/** Venues per London day for the last `days` days (oldest first), split by why they need staff. */
export function trendOf(venues: Venue[], now = Date.now(), days = 14): Day[] {
  const out: Day[] = [];
  const index = new Map<string, Day>();
  for (let i = days - 1; i >= 0; i--) {
    const d: Day = { day: londonDay(now - i * DAY), hiring: 0, new: 0, event: 0 };
    out.push(d);
    index.set(d.day, d);
  }
  for (const v of venues) {
    const s = signalOf(v);
    const d = s && index.get(londonDay(s.at));
    if (d) d[s.kind]++;
  }
  return out;
}

/** Venues StaffScout found in the last day (for "12 new venues since yesterday"). */
export const foundSince = (venues: Venue[], now = Date.now(), hours = 24) =>
  venues.filter((v) => now - Date.parse(v.firstSeen) < hours * 3600_000).length;

/** The agency's progress: what's waiting, what went out this week, and what came back. */
export function progressOf(pipeline: Lead[], now = Date.now()) {
  const week = now - 7 * DAY;
  return {
    drafted: pipeline.filter((l) => l.status === "drafted").length,
    contactedThisWeek: pipeline.filter((l) => l.contactedAt && Date.parse(l.contactedAt) >= week).length,
    replied: pipeline.filter((l) => ["replied", "meeting", "won"].includes(l.status)).length,
    won: pipeline.filter((l) => l.status === "won").length,
  };
}
export type Progress = ReturnType<typeof progressOf>;
