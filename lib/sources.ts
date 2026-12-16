import type { Contact, JobAd, Lead, Person, Signal, Venue } from "./types.ts";
import { adzuna, fitsRole, normaliseRole, queryFor, ROLE_ALIASES } from "./jobs.ts";
import { notAClient, sectorOf } from "./score.ts";
import { cleanPostcode, LONDON, placeCentre, type Point } from "./geo.ts";
import { nameKey as nameKeyOf } from "./venues.ts";

// The nightly collector's sources. Each returns what it found about venues, or null when its key
// is missing (the source is then skipped). Parsers are separate pure functions so tests need no network.

export type Found = {
  name: string;
  sector?: Lead["sector"];
  address?: string;
  postcode?: string;
  lat?: number;
  lon?: number;
  placeFrom?: Venue["placeFrom"];
  area?: string; // free-text place ("Soho, Central London") to geocode when there is no point
  companyNumber?: string;
  contact?: Contact;
  people?: Person[];
  signal: Signal;
};

export type SourceName = Signal["source"];

// One search per role an agency can fill (security needs both of its usual titles).
const ROLE_QUERIES = [...Object.keys(ROLE_ALIASES).filter((r) => r !== "security").map(queryFor), "security officer", "door supervisor"];

const titleCase = (s: string) =>
  s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'&(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()) : s;

const daysAgo = (n: number, now = new Date()) => new Date(now.getTime() - n * 864e5);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

// A collector run must finish inside the function's 60s limit, so each source stops asking after
// this long and keeps what it has; the rest comes the next night.
const BUDGET_MS = 40_000;
let until = Infinity;
export function startBudget(ms = BUDGET_MS) {
  until = Date.now() + ms;
}
const outOfTime = () => Date.now() > until - 1000;

async function getJson(url: string, init: RequestInit = {}, timeoutMs = 15000): Promise<any | null> {
  if (outOfTime()) return null;
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(Math.min(timeoutMs, Math.max(1000, until - Date.now()))) });
    if (!res.ok) {
      console.warn("source status", new URL(url).hostname, res.status);
      return null;
    }
    return await res.json();
  } catch (e) {
    console.warn("source failed", new URL(url).hostname, (e as Error).message);
    return null;
  }
}

/** Runs tasks a few at a time, so free APIs are not hammered. */
export async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

// ---------- Hiring: job ads ----------
export function fromAds(ads: JobAd[], source: "adzuna" | "reed"): Found[] {
  return ads
    .filter((a) => !notAClient(a.company) && normaliseRole(a.title) && normaliseRole(a.title) !== "any")
    .filter((a) => fitsRole(a.title, normaliseRole(a.title)!))
    .map((a) => ({
      name: a.company.trim(),
      sector: sectorOf(a.company, [a.title]),
      lat: a.lat,
      lon: a.lon,
      placeFrom: "area" as const,
      area: a.location,
      signal: { kind: "hiring" as const, source, ref: a.id, title: a.title.trim(), at: a.created, url: a.url },
    }));
}

export async function collectAdzuna(): Promise<Found[] | null> {
  if (!process.env.ADZUNA_APP_ID || !process.env.ADZUNA_APP_KEY) return null;
  const pages = ROLE_QUERIES.flatMap((q) => [1, 2].map((page) => ({ q, page })));
  const results = await pool(pages, 2, ({ q, page }) => (outOfTime() ? Promise.resolve(null) : adzuna(q, "London", 15000, page)));
  if (results.every((r) => r === null)) return null;
  return fromAds(results.flatMap((r) => r ?? []), "adzuna");
}

// Reed's dates are dd/mm/yyyy.
const reedDate = (d?: string) => {
  const m = d?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}T00:00:00.000Z` : new Date().toISOString();
};

export function parseReed(json: any): JobAd[] {
  return (json?.results ?? []).map(
    (r: any): JobAd => ({
      id: String(r.jobId),
      title: r.jobTitle ?? "",
      company: r.employerName ?? "Unknown",
      location: r.locationName ?? "London",
      created: reedDate(r.date),
      url: r.jobUrl,
      salary: r.minimumSalary ? `£${Math.round(r.minimumSalary)}` : undefined,
    }),
  );
}

export async function collectReed(): Promise<Found[] | null> {
  const key = process.env.REED_API_KEY;
  if (!key) return null;
  const auth = { headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}` } };
  const results = await pool(ROLE_QUERIES, 2, (q) =>
    getJson(
      `https://www.reed.co.uk/api/1.0/search?${new URLSearchParams({ keywords: q, locationName: "London", distanceFromLocation: "15", resultsToTake: "100" })}`,
      auth,
    ),
  );
  if (results.every((r) => r === null)) return null;
  // Reed only gives a place name, which the collector geocodes.
  return fromAds(results.flatMap(parseReed), "reed");
}

// ---------- New premises: food hygiene register ----------
// A business "awaiting inspection" has registered with the council but not yet been inspected:
// usually a venue that has just opened or is about to, or has changed hands.
const FSA_TYPES: Record<number, Lead["sector"]> = { 1: "restaurant", 7843: "restaurant", 7842: "hotel" };

// Clubs and canteens that never hire agency staff: sports, youth, community and members' clubs.
export const NOT_A_VENUE =
  /\b(youth|cricket|golf|bowls?|tennis|rugby|football|hockey|rowing|sailing|squash|church|school|college|scouts?|guides|community|social club|members'? club|working men|british legion|domino|allotment|nursery|care home|hospital)\b/i;
const NIGHTCLUB = /\bnight ?club\b|\bnightlife\b/i;

export function parseFsa(json: any, typeId: number): Found[] {
  return (json?.establishments ?? []).flatMap((e: any): Found[] => {
    if (NOT_A_VENUE.test(String(e.BusinessName ?? ""))) return [];
    const lat = Number(e.geocode?.latitude);
    const lon = Number(e.geocode?.longitude);
    const address = [e.AddressLine1, e.AddressLine2, e.AddressLine3, e.AddressLine4].filter(Boolean).map(titleCase).join(", ");
    if (!e.BusinessName) return [];
    return [
      {
        name: titleCase(String(e.BusinessName).trim()),
        sector: NIGHTCLUB.test(e.BusinessName) ? "security" : FSA_TYPES[typeId] ?? "other",
        address: address || undefined,
        postcode: cleanPostcode(e.PostCode),
        lat: Number.isFinite(lat) && lat ? lat : undefined,
        lon: Number.isFinite(lon) && lon ? lon : undefined,
        placeFrom: "premises",
        contact: e.Phone ? { phone: String(e.Phone) } : undefined,
        signal: {
          kind: "new",
          source: "fsa",
          ref: String(e.FHRSID),
          title: "New premises, awaiting its first hygiene inspection",
          at: new Date().toISOString(), // the register has no opening date; kept from the first night we see it
          url: `https://ratings.food.gov.uk/business/${e.FHRSID}`,
        },
      },
    ];
  });
}

export async function collectFsa(centre: Point = LONDON, miles = 15): Promise<Found[] | null> {
  const found: Found[] = [];
  let ok = false;
  for (const typeId of Object.keys(FSA_TYPES).map(Number)) {
    for (let page = 1; page <= 10; page++) {
      const params = new URLSearchParams({
        latitude: String(centre.lat),
        longitude: String(centre.lon),
        maxDistanceLimit: String(miles),
        businessTypeId: String(typeId),
        ratingKey: "AwaitingInspection",
        pageSize: "200",
        pageNumber: String(page),
      });
      const json = await getJson(`https://api.ratings.food.gov.uk/Establishments?${params}`, {
        headers: { "x-api-version": "2", accept: "application/json" },
      });
      if (!json) break;
      ok = true;
      found.push(...parseFsa(json, typeId));
      if (page >= (json.meta?.totalPages ?? 1)) break;
    }
  }
  return ok ? found : null;
}

// ---------- New companies: Companies House ----------
const SIC: Record<string, { label: string; sector: Lead["sector"] }> = {
  "55100": { label: "hotel", sector: "hotel" },
  "56101": { label: "licensed restaurant", sector: "restaurant" },
  "56102": { label: "restaurant or cafe", sector: "restaurant" },
  "56210": { label: "event catering", sector: "events" },
  "56302": { label: "pub or bar", sector: "restaurant" },
  "93290": { label: "leisure or nightlife venue", sector: "events" },
};

// "SMITH, John Paul" → "John Paul Smith"
export const officerName = (n: string) => {
  const [last, first] = n.split(",").map((s) => titleCase(s.trim()));
  return first ? `${first} ${last}` : last;
};

export function parseCompanies(json: any): Found[] {
  return (json?.items ?? []).flatMap((c: any): Found[] => {
    const sic = (c.sic_codes ?? []).map((x: string) => SIC[x]).find(Boolean);
    if (!c.company_name || !sic || notAClient(c.company_name)) return [];
    const a = c.registered_office_address ?? {};
    return [
      {
        name: titleCase(String(c.company_name)),
        sector: sic.sector,
        address: [a.address_line_1, a.address_line_2, a.locality].filter(Boolean).join(", ") || undefined,
        postcode: cleanPostcode(a.postal_code),
        placeFrom: "office",
        companyNumber: c.company_number,
        signal: {
          kind: "new",
          source: "companies-house",
          ref: String(c.company_number),
          title: `New ${sic.label} company`,
          at: new Date(c.date_of_creation ?? Date.now()).toISOString(),
          url: `https://find-and-update.company-information.service.gov.uk/company/${c.company_number}`,
        },
      },
    ];
  });
}

export function parseOfficers(json: any): Person[] {
  return (json?.items ?? [])
    .filter((o: any) => !o.resigned_on && /director/.test(o.officer_role ?? "") && o.name)
    .slice(0, 3)
    .map((o: any) => ({ name: officerName(o.name), role: "Director", source: "Companies House" }));
}

export async function collectCompaniesHouse(now = new Date()): Promise<Found[] | null> {
  const key = process.env.COMPANIES_HOUSE_API_KEY;
  if (!key) return null;
  const auth = { headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}` } };
  const base = "https://api.company-information.service.gov.uk";
  const params = new URLSearchParams({
    sic_codes: Object.keys(SIC).join(","),
    incorporated_from: ymd(daysAgo(60, now)),
    company_status: "active",
    location: "London",
    size: "500",
  });
  const json = await getJson(`${base}/advanced-search/companies?${params}`, auth);
  if (!json) return null;
  const found = parseCompanies(json).slice(0, 300);
  // Directors are the people to ask for at a new venue. Companies House allows 600 calls per 5 minutes.
  await pool(found, 5, async (f) => {
    f.people = parseOfficers(await getJson(`${base}/company/${f.companyNumber}/officers?items_per_page=10`, auth));
  });
  return found;
}

/** An active company with the venue's exact (normalised) name, and its directors. */
export async function companyByName(name: string, key = nameKeyOf(name)): Promise<{ number: string; people: Person[] } | null> {
  const apiKey = process.env.COMPANIES_HOUSE_API_KEY;
  if (!apiKey || key.length < 4) return null;
  const auth = { headers: { Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}` } };
  const base = "https://api.company-information.service.gov.uk";
  const json = await getJson(`${base}/search/companies?${new URLSearchParams({ q: name, items_per_page: "5" })}`, auth, 6000);
  const hit = (json?.items ?? []).find((c: any) => c.company_status === "active" && nameKeyOf(String(c.title ?? "")) === key);
  if (!hit) return null;
  return { number: hit.company_number, people: parseOfficers(await getJson(`${base}/company/${hit.company_number}/officers?items_per_page=10`, auth, 6000)) };
}

// ---------- Events: Skiddle ----------
export function parseSkiddle(json: any): Found[] {
  return (json?.results ?? []).flatMap((e: any): Found[] => {
    const v = e.venue ?? {};
    if (!v.name) return [];
    const lat = Number(v.latitude);
    const lon = Number(v.longitude);
    return [
      {
        name: String(v.name).trim(),
        sector: NIGHTCLUB.test(`${v.name} ${v.type ?? ""}`) ? "security" : "events",
        address: [v.address, v.town].filter(Boolean).join(", ") || undefined,
        postcode: cleanPostcode(v.postcode),
        lat: Number.isFinite(lat) && lat ? lat : undefined,
        lon: Number.isFinite(lon) && lon ? lon : undefined,
        placeFrom: "premises",
        contact: v.phone ? { phone: String(v.phone) } : undefined,
        signal: {
          kind: "event",
          source: "skiddle",
          ref: String(e.id),
          title: String(e.eventname ?? "Event"),
          at: new Date(e.startdate ?? e.date ?? Date.now()).toISOString(),
          url: e.link,
        },
      },
    ];
  });
}

export async function collectSkiddle(now = new Date()): Promise<Found[] | null> {
  const key = process.env.SKIDDLE_API_KEY;
  if (!key) return null;
  const found: Found[] = [];
  let ok = false;
  for (let offset = 0; offset < 1000; offset += 100) {
    const params = new URLSearchParams({
      api_key: key,
      latitude: String(LONDON.lat),
      longitude: String(LONDON.lon),
      radius: "15",
      minDate: ymd(now),
      maxDate: ymd(daysAgo(-30, now)),
      order: "date",
      limit: "100",
      offset: String(offset),
      description: "0",
    });
    const json = await getJson(`https://www.skiddle.com/api/v1/events/search/?${params}`);
    if (!json || json.error) break;
    ok = true;
    const batch = parseSkiddle(json);
    found.push(...batch);
    if ((json.results ?? []).length < 100) break;
  }
  return ok ? found : null;
}

export const SOURCES: Record<SourceName, () => Promise<Found[] | null>> = {
  adzuna: collectAdzuna,
  reed: collectReed,
  fsa: () => collectFsa(),
  "companies-house": () => collectCompaniesHouse(),
  skiddle: () => collectSkiddle(),
};

/** Points for finds that only have a place name (job ads), one lookup per distinct name. */
export async function placeAreas(found: Found[]): Promise<void> {
  const names = [...new Set(found.filter((f) => f.lat == null && !f.postcode && f.area).map((f) => f.area!))];
  const points = new Map(await pool(names, 4, async (n) => [n, await placeCentre(n.split(/,| - /)[0])] as const));
  for (const f of found) {
    const p = f.lat == null && f.area ? points.get(f.area) : null;
    if (p) Object.assign(f, { lat: p.lat, lon: p.lon });
  }
}
