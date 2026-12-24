import type { Lead, Signal, Venue } from "./types.ts";
import type { Found } from "./sources.ts";
import { fitsRole, normaliseRole, ROLE_ALIASES } from "./jobs.ts";
import { chainOf, notAClient, slug } from "./score.ts";
import { whoToAsk } from "./people.ts";
import { ukPhone } from "./contacts.ts";
import { businessOf } from "./rivals.ts";
import { AREAS, km, LONDON, type Point } from "./geo.ts";
import { signalOf, type Kind } from "./overview.ts";
import { licensedKey, signalsOf } from "./licensed.ts";

// The venue store: one record per real venue, merged from every source, scored on what it shows.

/** Name used to recognise the same venue across sources: "The Copper Kettle Ltd" → "copperkettle". */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\b(t\/a|trading as)\b.*$/, "")
    .replace(/\b(the|ltd|limited|plc|llp|group|uk|london|co)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

const RANK = { premises: 3, area: 2, office: 1 } as const;
const placeRank = (p?: Venue["placeFrom"]) => (p ? RANK[p] : 0);
const has = (p: { lat?: number; lon?: number }): p is Point => p.lat != null && p.lon != null;

/** The stored venue a find belongs to, among venues with the same name key; null for a new venue. */
export function match(f: Found, candidates: Venue[], outcode?: string): Venue | null {
  if (!candidates.length) return null;
  if (outcode) {
    const same = candidates.find((v) => v.outcode === outcode);
    if (same) return same;
  }
  if (has(f)) {
    // Job boards and registered offices give rough places, so allow more distance for them.
    const near = candidates
      .filter(has)
      .map((v) => ({ v, d: km(f, v as Point) }))
      .filter(({ v, d }) => d < (f.placeFrom === "premises" && v.placeFrom === "premises" ? 0.5 : 3))
      .sort((a, b) => a.d - b.d)[0];
    if (near) return near.v;
  }
  // A rough place and only one venue of that name in London: the same one.
  const rough = f.placeFrom !== "premises" || !has(f);
  if (rough && candidates.length === 1) return candidates[0];
  // No place at all: the venue we filed it under last time, so it isn't duplicated nightly.
  if (!has(f) && !outcode) return candidates.find((v) => !has(v) && !v.outcode) ?? null;
  return null;
}

export function newVenue(f: Found, taken: Set<string>, now: Date): Venue {
  const base = `${slug(f.name).slice(0, 32)}-${(f.postcode?.split(" ")[0] ?? "ldn").toLowerCase()}`;
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  taken.add(id);
  return { id, name: f.name, nameKey: nameKey(f.name), sector: f.sector ?? "other", signals: [], firstSeen: now.toISOString(), updatedAt: now.toISOString() };
}

/** Adds a find to a venue: new signals, a better place, missing contact details and people. */
export function merge(v: Venue, f: Found, outcode: string | undefined, now: Date): Venue {
  const known = v.signals.find((s) => s.source === f.signal.source && s.ref === f.signal.ref);
  if (known) Object.assign(known, { title: f.signal.title, url: f.signal.url ?? known.url }, known.kind === "venue" ? { at: f.signal.at } : {}); // keep the first-seen date; a standing venue is refreshed
  else v.signals.push(f.signal);
  if (placeRank(f.placeFrom) > placeRank(v.placeFrom) && (has(f) || f.postcode)) {
    Object.assign(v, { address: f.address, postcode: f.postcode, lat: f.lat, lon: f.lon, placeFrom: f.placeFrom, outcode });
  } else {
    v.outcode ??= outcode;
    v.postcode ??= f.postcode;
    v.address ??= f.address;
  }
  if (f.contact) v.contact = { ...f.contact, ...v.contact };
  for (const p of f.people ?? []) {
    v.people ??= [];
    if (!v.people.some((q) => q.name === p.name)) v.people.push(p);
  }
  v.companyNumber ??= f.companyNumber;
  if (f.companyNumber) v.limitedCompany = true;
  if (f.sic?.length && !v.sic?.length) Object.assign(v, { sic: f.sic, business: businessOf(f.sic) });
  if (f.subcontract) v.subcontract = true;
  if (v.sector === "other" && f.sector) v.sector = f.sector;
  // A register's capitals lose to a job board's "Cafe Joie".
  if (v.name === v.name.toUpperCase() && f.name !== f.name.toUpperCase()) v.name = f.name;
  v.updatedAt = now.toISOString();
  return v;
}

const DAY = 864e5;
/** Drops stale signals: ads after 30 days, new-venue flags after 120, events once they're over. */
export function prune(v: Venue, now = Date.now()): Venue | null {
  const keep = (s: Signal) => {
    const age = (now - Date.parse(s.at)) / DAY;
    // A standing event venue is seen again each week; one gone from the map for 45 days is dropped.
    return s.kind === "hiring" ? age <= 30 : s.kind === "new" ? age <= 120 : s.kind === "venue" ? age <= 45 : age <= 1;
  };
  const signals = v.signals.filter(keep);
  return signals.length ? { ...v, signals } : null;
}

const hiring = (v: Venue) => signalsOf(v).filter((s) => s.kind === "hiring");
const upcoming = (v: Venue, now: number) => signalsOf(v).filter((s) => s.kind === "event" && Date.parse(s.at) >= now - DAY);
const opened = (v: Venue) => signalsOf(v).filter((s) => s.kind === "new");
const places = (v: Venue) => signalsOf(v).filter((s) => s.kind === "venue");

/**
 * Is this a workplace to offer staff to?
 * - Never another staffing, recruitment or guarding business (by name, SIC codes or its website).
 * - An event staffing firm only while it advertises for staff (supplied as a subcontractor).
 * - A Companies House record alone only once research found the venue's own premises: a
 *   registered office could be an accountant's address.
 */
export function isLead(v: Venue): boolean {
  if (v.rival) return false;
  if (v.subcontract) return hiring(v).length > 0;
  if (notAClient(v.name) || v.business === "agency") return false;
  const signals = signalsOf(v);
  return signals.some((s) => s.source !== "companies-house") || (signals.length > 0 && v.placeFrom === "premises");
}

/**
 * Ready to work: a lead with what an agency needs to act today. By default an email, a UK phone
 * number and the venue's own address (not a job board's area or a registered office).
 * LEAD_NEEDS (e.g. "email" or "email,phone") lowers the bar.
 */
export function reachable(v: Venue): boolean {
  if (!isLead(v)) return false;
  const needs = (process.env.LEAD_NEEDS ?? "email,phone,address").split(",").map((n) => n.trim());
  if (needs.includes("email") && !v.contact?.email) return false;
  if (needs.includes("phone") && !ukPhone(v.contact?.phone)) return false;
  if (needs.includes("address") && !(v.placeFrom === "premises" && (v.address || v.postcode))) return false;
  return true;
}

// Roles a venue type usually needs, for venues with no ads (new, or busy with events).
const SECTOR_ROLES: Record<Lead["sector"], string[]> = {
  hotel: ["chef", "porter", "waiter", "bartender", "housekeeping", "events", "security"],
  restaurant: ["chef", "porter", "waiter", "bartender"],
  events: ["events", "security", "bartender", "waiter"],
  security: ["security", "bartender"],
  other: [],
};

export function fitsVenue(v: Venue, role: string): boolean {
  if (role === "any") return true;
  if (hiring(v).some((s) => fitsRole(s.title, role))) return true;
  return (opened(v).length > 0 || upcoming(v, Date.now()).length > 0) && SECTOR_ROLES[v.sector].includes(role);
}

// ---------- What the store keeps beside each venue, so lists and counts never read every record ----------

/** Raise when isLead, reachable, fitsVenue or signalOf change: stored rows are then worked out again. */
const FACTS_VERSION = 2;
/** Rows saved under other rules (or before these columns existed) no longer match this key. */
export const factsKey = () => `${FACTS_VERSION}:${process.env.LEAD_NEEDS ?? ""}:${licensedKey()}`;

export type VenueFacts = {
  lead: boolean;
  ready: boolean;
  roles: string[]; // the roles this venue fits (fitsVenue)
  kind: Kind | null; // why it needs staff, and since when (signalOf)
  at: string | null;
  londonKm: number | null;
};

export function factsOf(v: Venue): VenueFacts {
  const s = signalOf(v);
  return {
    lead: isLead(v),
    ready: reachable(v),
    roles: Object.keys(ROLE_ALIASES).filter((role) => fitsVenue(v, role)),
    kind: s?.kind ?? null,
    at: s && Number.isFinite(Date.parse(s.at)) ? new Date(s.at).toISOString() : null, // one bad date must not break a read
    londonKm: has(v) ? km(LONDON, v) : null,
  };
}

/** How badly a venue seems to need staff right now, 0-99. */
export function scoreVenue(v: Venue, now = Date.now()): number {
  const ads = hiring(v);
  const events = upcoming(v, now);
  let score = ads.length ? 30 : 20;
  score += Math.min(ads.length, 6) * 8;
  score += Math.min(new Set(ads.map((s) => normaliseRole(s.title)).filter(Boolean)).size, 3) * 5;
  const newest = Math.max(0, ...ads.map((s) => Date.parse(s.at)));
  const age = (now - newest) / DAY;
  if (ads.length) score += age < 2 ? 12 : age < 7 ? 6 : 0;
  if (opened(v).some((s) => s.source === "fsa")) score += 18; // opening, or under a new owner
  else if (opened(v).length) score += 8;
  score += Math.min(events.length, 5) * 3;
  if (places(v).length) score += 4; // a conference centre, wedding or music venue: always books event staff
  score += v.sector === "hotel" || v.sector === "events" ? 8 : v.sector === "security" ? 6 : 0;
  if (v.contact?.phone || v.contact?.email) score += 4;
  // A named GM or hiring manager with their own address: the agency can go straight to them.
  const named = whoToAsk(v.people);
  if (named.some((p) => p.email)) score += 6;
  else if (named.length) score += 3;
  if (chainOf(v.name)) score -= 25;
  // Confirmed at Companies House as a hotel, restaurant, bar, club, caterer or event venue.
  if (v.business === "hospitality") score += 8;
  return Math.max(0, Math.min(99, Math.round(score)));
}

export function whyOf(v: Venue, now = Date.now()): string {
  const ads = hiring(v);
  const titles = [...new Set(ads.map((s) => s.title))];
  const parts: string[] = [];
  if (ads.length) {
    const fresh = ads.some((s) => now - Date.parse(s.at) < 2 * DAY);
    parts.push(`${ads.length} open role${ads.length > 1 ? "s" : ""} (${titles.slice(0, 3).join(", ")})${fresh ? ", posted in the last 48h" : ""}`);
  }
  if (v.subcontract) parts.unshift("event staffing firm hiring now: supply them as a subcontractor");
  if (opened(v).some((s) => s.source === "fsa")) parts.push("new on the food hygiene register, awaiting its first inspection");
  else if (opened(v).length) parts.push("new company registered");
  const events = upcoming(v, now);
  if (events.length) parts.push(`${events.length} event${events.length > 1 ? "s" : ""} in the next month`);
  const place = places(v)[0];
  if (place) parts.push(place.title.toLowerCase());
  return parts.join("; ") || "active venue";
}

/** "Soho" when the venue is near a known area, else the postcode district, else London. */
function areaLabel(v: Venue): string {
  const hit = has(v)
    ? Object.entries(AREAS)
        .map(([n, a]) => [n, km(v as Point, a)] as const)
        .filter(([, d]) => d < 1.2)
        .sort((a, b) => a[1] - b[1])[0]
    : Object.entries(AREAS).find(([, a]) => v.outcode === a.outcode);
  const name = hit?.[0].replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return `${name ?? v.outcode ?? "London"}, London`;
}

export function venueToLead(v: Venue, now = Date.now()): Lead {
  const ads = hiring(v);
  const newest = signalsOf(v).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  return {
    id: v.id,
    venueId: v.id,
    company: v.name,
    location: areaLabel(v),
    roles: [...new Set(ads.map((s) => s.title.trim()))],
    adCount: ads.length,
    newestAd: (ads[0] ?? newest)?.at ?? v.updatedAt,
    sector: v.sector,
    score: scoreVenue(v, now),
    why: whyOf(v, now),
    url: ads.find((s) => s.url)?.url,
    status: "new",
    postcode: v.postcode,
    lat: v.lat,
    lon: v.lon,
    signals: signalsOf(v).slice(-10),
    people: whoToAsk(v.people),
    known: v.contact,
    limitedCompany: v.limitedCompany,
    ...(v.business === "hospitality" ? { verified: true } : {}),
    ...(v.subcontract ? { subcontract: true } : {}),
  };
}
