import type { Venue } from "./types.ts";
import { db } from "./db.ts";
import { geocode, outcodeOf } from "./geo.ts";
import { addressOf, research, ukPhone } from "./contacts.ts";
import { dropPerson, isDirector, whoToAsk } from "./people.ts";
import { companyByName, companyByNumber, pool, startBudget, type Company } from "./sources.ts";
import { businessOf, EVENT_STAFFING } from "./rivals.ts";
import { researchSource, scoreVenue } from "./venues.ts";
import type { Summary } from "./collect.ts";
import { allowance, hunt, wantsHunter } from "./hunter.ts";

// Nightly contact research (/api/cron/collect?source=enrich): the best venues get their website,
// email, phone and named managers looked up ahead of time, so "pitch 1" answers instantly.

const RECHECK_DAYS = 14; // often enough to notice a new job on a venue's own site
// Raise when research gets better: venues researched by an older version are redone first.
export const RESEARCH_VERSION = 6;

/** Adds what research found to a venue. Website managers come before Companies House directors. */
export function applyResearch(
  v: Venue,
  r: Awaited<ReturnType<typeof research>>,
  company: Company | null,
  now: Date,
  noPeople = new Set<string>(),
): Venue {
  // Someone who objected: neither their name nor their own address is taken from the page again.
  for (const name of noPeople) {
    dropPerson(r, name, addressOf);
    dropPerson(v, name, addressOf);
  }
  // Research replaces what earlier research found (it may have been a namesake's site); a phone a
  // source gave is kept when research finds none, if it is a real UK number.
  // Retain a mapped homepage as a retry hint, never retain a failed website email.
  if (!r.contact.website && v.signals.some(s => s.source === "osm") && v.contact?.website)
    r.contact.website = v.contact.website;
  const phone = r.contact.phone ?? ukPhone(v.contact?.phone);
  // An address Hunter found or verified is kept while the venue's own pages still show none
  // (a bounce takes it off the venue, so a dead one never comes back this way).
  const kept = !r.contact.email && v.contact?.email && v.contact.via ? { email: v.contact.email, via: v.contact.via } : {};
  const email = r.contact.email ?? kept.email;
  // Hunter's send-time check stays with the address it was made for.
  const verified = v.contact?.verified && email && v.contact.verified.email === email.toLowerCase() ? { verified: v.contact.verified } : {};
  v.contact = { ...r.contact, ...kept, ...verified, ...(phone ? { phone } : {}), checkedAt: now.toISOString(), v: RESEARCH_VERSION };
  v.contact.retryAt = new Date(now.getTime() + (email || r.site ? RECHECK_DAYS : 45) * 864e5).toISOString();
  const people = [...r.people, ...(v.people ?? []).filter(isDirector), ...(company?.people ?? [])].filter((p) => !noPeople.has(p.name.toLowerCase()));
  // Managers first (best role first), Companies House directors last: they are kept for checks only.
  const unique = people.filter((p, i) => people.findIndex((q) => q.name === p.name) === i);
  v.people = [...whoToAsk(unique), ...unique.filter(isDirector)].slice(0, 5);
  // Google Maps' address is the venue's own: better than a job board's area or a registered office.
  if (r.place && v.placeFrom !== "premises") {
    Object.assign(v, { address: r.place.address, postcode: r.place.postcode ?? v.postcode, lat: r.place.lat, lon: r.place.lon, placeFrom: "premises" });
    if (r.place.postcode) v.outcode = outcodeOf(r.place.postcode);
  }
  // Else the address on the venue's own website, once its postcode is placed on the map.
  const own = r.site?.address;
  if (own?.street && v.placeFrom === "premises" && (!v.postcode || own.postcode === v.postcode)) {
    v.address ??= own.street;
    v.postcode ??= own.postcode;
  }
  if (own?.point && (v.placeFrom !== "premises" || v.lat == null || v.lon == null)) {
    Object.assign(v, { address: own.street ?? (v.placeFrom === "premises" ? v.address : undefined), postcode: own.postcode, lat: own.point.lat, lon: own.point.lon, outcode: own.point.outcode, placeFrom: "premises" });
  }
  // The jobs on its site now replace the ones seen last time.
  if (r.site) {
    v.signals = v.signals.filter((s) => s.source !== "website");
    // Remember undated observations even after a reason expires or disappears.
    const seen = v.firstObserved ??= {};
    const reasons = new Map<string, Venue["signals"][number]>();
    for (const s of r.reasons ?? []) {
      const at = s.observed ? (seen[s.ref] ??= s.at) : s.at;
      if (Date.parse(at) >= now.getTime() - 120 * 864e5) reasons.set(s.ref, { ...s, at });
    }
    for (const j of r.jobs ?? []) {
      const ref = "job:" + j.title.toLowerCase();
      const at = j.observed ? (seen[ref] ??= now.toISOString()) : j.at;
      if (Date.parse(at) >= now.getTime() - 30 * 864e5)
        reasons.set(ref, { kind: "hiring", source: "website", ref, title: j.title, ...(j.observed ? { observed: true } : {}), at, url: j.url });
    }
    v.signals.push(...[...reasons.values()].slice(0, 12));
  }
  if (company) {
    v.companyNumber ??= company.number;
    v.limitedCompany = true;
    if (company.sic?.length) {
      v.sic = company.sic;
      v.business = businessOf(company.sic);
    }
  }
  // Another staffing, recruitment or guarding business, by its SIC codes or its own website. An
  // event staffing firm is kept as a subcontract client (shown only while it advertises for staff).
  if (v.business === "agency" || r.site?.agency) {
    const events = v.subcontract || r.site?.eventStaffing || EVENT_STAFFING.test(v.name);
    v.subcontract = events || undefined;
    v.rival = !events || undefined;
  } else v.rival = undefined;
  v.score = scoreVenue(v, now.getTime());
  return v;
}

/** `forHunter`, when given, collects researched venues still worth a Hunter search (see hunterRound). */
export async function enrichAll(now = new Date(), { limit = 40, budgetMs = 45_000, forHunter }: { limit?: number; budgetMs?: number; forHunter?: Venue[] } = {}): Promise<Summary> {
  const start = Date.now();
  startBudget(budgetMs + 8000);
  const before = new Date(now.getTime() - RECHECK_DAYS * 864e5).toISOString();
  const [candidates, noVenues, noPeople, bounced] = await Promise.all([
    db().venuesToEnrich(before, limit, RESEARCH_VERSION, now.toISOString()),
    db().optOuts("venue"),
    db().optOuts("person"),
    db().optOuts("email"),
  ]);
  const venues = candidates.filter((v) => researchSource(v) && !noVenues.has(v.nameKey)).slice(0, limit);
  const done: Venue[] = [];
  await pool(venues, 6, async (v) => {
    if (Date.now() - start > budgetMs) return; // leave the rest for the next run
    const r = await research(v.name, {
        timeoutMs: 12_000,
        website: v.mapWebsite ?? v.contact?.website, mapped: !!v.mapWebsite, street: v.address,
        deep: true,
        near: v.placeFrom === "premises" ? v.postcode ?? "London" : "London",
        // Only the venue's own address is worth asking OpenStreetMap about, not a registered office.
        at: v.placeFrom === "premises" && v.lat != null && v.lon != null ? { lat: v.lat, lon: v.lon } : undefined,
        skip: bounced,
      });
    // The company number on the venue's own site is the surest match; else the one a source gave,
    // else an exact name match. Each is asked again only when its SIC codes are still unknown.
    // The postcode on the venue's own site, placed on the map (postcodes.io, free).
    if (r.site?.address && (v.placeFrom !== "premises" || v.lat == null || v.lon == null)) {
      const point = (await geocode([r.site.address.postcode])).get(r.site.address.postcode);
      if (point) r.site.address.point = point;
    }
    const number = r.site?.companyNumber ?? v.companyNumber;
    const company = number && (r.site?.companyNumber || !v.sic) ? await companyByNumber(number) : !v.sic ? await companyByName(v.name) : null;
    done.push(applyResearch(v, r, company, now, noPeople));
  });
  await db().saveVenues(done);
  // Rivals are never collected again, whichever source mentions them.
  await Promise.all(done.filter((v) => v.rival).map((v) => db().optOut("rival", v.nameKey)));
  forHunter?.push(...done.filter((v) => wantsHunter(v, now)));
  const found = done.filter((v) => v.contact?.email || v.contact?.phone).length;
  return { source: "enrich", found, created: 0, updated: done.length, ms: Date.now() - start };
}

/**
 * After the night's research: Hunter for the best venues still without an email, within tonight's
 * share of the free allowance. `candidates` come from tonight's research rounds.
 */
export async function hunterRound(candidates: Venue[], now = new Date(), budgetMs = 30_000): Promise<Summary> {
  const start = Date.now();
  const none = (skipped: string): Summary => ({ source: "hunter", found: 0, created: 0, updated: 0, skipped, ms: Date.now() - start });
  if (!process.env.HUNTER_API_KEY) return none("no API key");
  const venues = candidates.filter((v) => wantsHunter(v, now)).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  if (!venues.length) return none("no venue needs it");
  const budget = await allowance(now);
  if (!budget) return none("Hunter did not answer");
  if (budget.searches < 1) return none("tonight's share of the free allowance is used");
  const [bounced, noPeople] = await Promise.all([db().optOuts("email"), db().optOuts("person")]);
  const done: Venue[] = [];
  for (const v of venues) {
    if (budget.searches < 1 || Date.now() - start > budgetMs) break;
    const r = await hunt(v, budget, bounced, noPeople);
    v.hunterAt = now.toISOString();
    if (r.email) {
      // A guess Hunter just verified needs no second check before it is sent.
      const verified = r.via === "verified-guess" ? { verified: { email: r.email, status: "valid" as const, at: now.toISOString() } } : {};
      v.contact = { ...v.contact, email: r.email, via: r.via, ...verified };
    }
    const people = [...(v.people ?? []), ...r.people];
    v.people = people.filter((p, i) => people.findIndex((q) => q.name === p.name) === i).slice(0, 4);
    v.score = scoreVenue(v, now.getTime());
    done.push(v);
  }
  await db().saveVenues(done);
  return { source: "hunter", found: done.filter((v) => v.contact?.email).length, created: 0, updated: done.length, ms: Date.now() - start };
}
