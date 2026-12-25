import { venueEmail, ownSite } from "./contacts.ts";
import type { Contact, JobAd, Lead, Person, Signal, Venue } from "./types.ts";
import { adzuna, fitsRole, normaliseRole, queryFor, ROLE_ALIASES } from "./jobs.ts";
import { notAClient, sectorOf } from "./score.ts";
import { cleanPostcode, LONDON, placeCentre, type Point } from "./geo.ts";
import { nameKey as nameKeyOf } from "./venues.ts";
import { businessOf, EVENT_STAFFING } from "./rivals.ts";

// The nightly collector's sources. Each returns what it found about venues, or null when its key
// is missing (the source is then skipped). Parsers are separate pure functions so tests need no network.

export type Found = {
  capacity?: number;
  name: string;
  sector?: Lead["sector"];
  address?: string;
  postcode?: string;
  lat?: number;
  lon?: number;
  placeFrom?: Venue["placeFrom"];
  area?: string; // free-text place ("Soho, Central London") to geocode when there is no point
  companyNumber?: string;
  sic?: string[];
  /** An event staffing firm advertising for staff (lib/rivals.ts). */
  subcontract?: boolean;
  contact?: Contact;
  people?: Person[];
  signal: Signal;
};

export type SourceName = Exclude<Signal["source"], "website">; // jobs on a venue's own site come from the research (lib/enrich.ts)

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
export async function pool<T, R>(items: T[], n: number, fn: (t: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

// ---------- Hiring: job ads ----------

/** An agency advertising for a client it won't name ("Our client, a 5* hotel in Mayfair..."). */
export const agencyAd = (description = "") =>
  /\b(our client|my client|on behalf of (our|a|an) |we are recruiting for|we're recruiting for|recruitment agency|recruitment consultant|temp(orary)? (agency|assignments?)|agency (staff|work|shifts))\b/i.test(description);

// Words that open an ad's first sentence without naming a venue: "At our hotel", "At The Big Table".
const NOT_A_BRAND = /^(our|the|this|these|least|last|first|times|present|night|weekends?|lunch|dinner|home|work|least|every|all|each)\b/i;

/**
 * The venue an ad is really for, when a group posts it: "The Big Table" advertises "At Las Iguanas,
 * our food...". Only a capitalised name opening the ad counts, and only if it differs from the employer.
 */
export function brandOf(description = "", employer = ""): string | undefined {
  const m = description.slice(0, 240).match(/(?:^|[.!?]\s+|\b(?:as an?|here as an?)\s+\w+(?:\s\w+)?\s+)At\s+((?:[A-Z][\w'’&-]*)(?:\s+(?:[A-Z][\w'’&-]*|&|and|of|de|la|by)){0,3})\s*,/);
  const brand = m?.[1]?.trim().replace(/\s+(and|of|de|la|by|&)$/i, "");
  if (!brand || brand.length < 3 || NOT_A_BRAND.test(brand)) return undefined;
  const key = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  return key(brand) === key(employer) || key(employer).includes(key(brand)) ? undefined : brand;
}

/** An event staffing firm advertising for its own event staff: a subcontract client, not a rival. */
export const eventStaffing = (company: string, description = "") => EVENT_STAFFING.test(company) || (EVENT_STAFFING.test(description.slice(0, 600)) && /\b(we are|we're|join) (a|an|our|the)? ?(leading |growing |busy |london'?s? )?(event|events|promo|hospitality events)/i.test(description));

export function fromAds(ads: JobAd[], source: "adzuna" | "reed"): Found[] {
  return ads
    .filter((a) => (eventStaffing(a.company, a.description) || (!notAClient(a.company) && !agencyAd(a.description))) && normaliseRole(a.title) && normaliseRole(a.title) !== "any")
    .filter((a) => fitsRole(a.title, normaliseRole(a.title)!))
    .map((a) => {
      const name = (brandOf(a.description, a.company) ?? a.company).trim();
      // Reed often gives the workplace's own postcode: as good as an address.
      const postcode = cleanPostcode(a.location);
      return {
        name,
        sector: eventStaffing(a.company, a.description) ? ("events" as const) : sectorOf(name, [a.title]),
        ...(eventStaffing(a.company, a.description) ? { subcontract: true } : {}),
        lat: a.lat,
        lon: a.lon,
        ...(postcode ? { postcode, placeFrom: "premises" as const } : { placeFrom: "area" as const, area: a.location }),
        signal: { kind: "hiring" as const, source, ref: a.id, title: a.title.trim(), ...(!a.created ? { observed: true as const } : {}), at: a.created || new Date().toISOString(), url: a.url },
      };
    })
    .filter((f) => f.subcontract || !notAClient(f.name));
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
  return m ? `${m[3]}-${m[2]}-${m[1]}T00:00:00.000Z` : "";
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
      description: r.jobDescription,
    }),
  );
}

export async function collectReed(): Promise<Found[] | null> {
  const key = process.env.REED_API_KEY;
  if (!key) return null;
  const auth = { headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}` } };
  // Two pages of 100 per role: Reed has far more London hospitality ads than one page shows.
  const pages = ROLE_QUERIES.flatMap((q) => [0, 100].map((skip) => ({ q, skip })));
  const results = await pool(pages, 2, ({ q, skip }) =>
    getJson(
      `https://www.reed.co.uk/api/1.0/search?${new URLSearchParams({ keywords: q, locationName: "London", distanceFromLocation: "15", resultsToTake: "100", resultsToSkip: String(skip) })}`,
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
    if (e.NewRatingPending === true) return []; // inspected already: the rating is on its way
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
          title: "Awaiting its first hygiene inspection",
          observed: true,
          at: new Date().toISOString(), // the register has no opening date; kept from the first night we see it
          url: `https://ratings.food.gov.uk/business/${e.FHRSID}`,
        },
      },
    ];
  });
}

/**
 * Some places wait years for a first inspection, so waiting does not mean new. Register numbers are
 * given out in order: on 25 December 2026, numbers 100,000 below the newest had been in use since
 * about mid-2025. Anything older than that is dropped.
 */
export function recentEntries(found: Found[], span = 100_000): Found[] {
  const newest = found.reduce((max, f) => Math.max(max, Number(f.signal.ref) || 0), 0);
  return found.filter((f) => Number(f.signal.ref) >= newest - span);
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
  return ok ? recentEntries(found) : null;
}

// ---------- New companies: Companies House ----------
const SIC: Record<string, { label: string; sector: Lead["sector"] }> = {
  "55100": { label: "hotel", sector: "hotel" },
  "56101": { label: "licensed restaurant", sector: "restaurant" },
  "56102": { label: "restaurant or cafe", sector: "restaurant" },
  "56210": { label: "event catering", sector: "events" },
  "56301": { label: "nightclub or licensed club", sector: "security" },
  "56302": { label: "pub or bar", sector: "restaurant" },
  "55201": { label: "hostel", sector: "hotel" },
  "55900": { label: "serviced accommodation", sector: "hotel" },
  "82301": { label: "exhibition or fair organiser", sector: "events" },
  "82302": { label: "conference organiser", sector: "events" },
  "90040": { label: "arts or music venue", sector: "events" },
  "93110": { label: "stadium or sports venue", sector: "events" },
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
    // A staffing or guarding firm that also lists a hospitality code is still a rival.
    if (!c.company_name || !sic || notAClient(c.company_name) || businessOf(c.sic_codes) === "agency") return [];
    const a = c.registered_office_address ?? {};
    return [
      {
        name: titleCase(String(c.company_name)),
        sector: sic.sector,
        address: [a.address_line_1, a.address_line_2, a.locality].filter(Boolean).join(", ") || undefined,
        postcode: cleanPostcode(a.postal_code),
        placeFrom: "office",
        companyNumber: c.company_number,
        sic: c.sic_codes,
        signal: {
          kind: "new",
          source: "companies-house",
          ref: String(c.company_number),
          title: `New ${sic.label} company`,
          ...(!c.date_of_creation ? { observed: true as const } : {}),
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

export type Company = { number: string; name?: string; sic?: string[]; people: Person[] };

const chAuth = (key: string) => ({ headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}` } });
const CH = "https://api.company-information.service.gov.uk";

/** An active company by its number (from the venue's own website), with its SIC codes and directors. */
export async function companyByNumber(number: string): Promise<Company | null> {
  const apiKey = process.env.COMPANIES_HOUSE_API_KEY;
  if (!apiKey || !/^[A-Z0-9]{8}$/.test(number)) return null;
  const auth = chAuth(apiKey);
  const [profile, officers] = await Promise.all([
    getJson(`${CH}/company/${number}`, auth, 6000),
    getJson(`${CH}/company/${number}/officers?items_per_page=10`, auth, 6000),
  ]);
  if (!profile || profile.company_status !== "active") return null;
  return { number, name: profile.company_name, sic: profile.sic_codes ?? [], people: parseOfficers(officers) };
}

/** An active company with the venue's exact (normalised) name, its SIC codes and directors. */
export async function companyByName(name: string, key = nameKeyOf(name)): Promise<Company | null> {
  const apiKey = process.env.COMPANIES_HOUSE_API_KEY;
  if (!apiKey || key.length < 4) return null;
  const json = await getJson(`${CH}/search/companies?${new URLSearchParams({ q: name, items_per_page: "5" })}`, chAuth(apiKey), 6000);
  const hit = (json?.items ?? []).find((c: any) => c.company_status === "active" && nameKeyOf(String(c.title ?? "")) === key);
  return hit ? companyByNumber(hit.company_number) : null;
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
          ...(!e.startdate && !e.date ? { observed: true as const } : {}),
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

// ---------- London hospitality premises, © OpenStreetMap contributors (ODbL) ----------
// https://www.openstreetmap.org/copyright
// One of 36 small areas each night. Bulk loads use the Greater London extract.
export function osmBox(now: Date, tile = Math.floor(now.getTime() / 864e5) % 36) {
  const south = 51.28 + Math.floor(tile / 6) * 0.07;
  const west = -0.51 + (tile % 6) * 0.14;
  return [south, west, south + 0.07, west + 0.14].map(n => n.toFixed(4)).join(",");
}
const OSM_PLACES: Record<string, { title: string; sector: Lead["sector"] }> = {
  "tourism=hotel": { title: "Hotel", sector: "hotel" },
  "amenity=pub": { title: "Pub", sector: "restaurant" },
  "amenity=bar": { title: "Bar", sector: "restaurant" },
  "amenity=restaurant": { title: "Restaurant", sector: "restaurant" },
  "amenity=cafe": { title: "Café", sector: "restaurant" },
  "amenity=fast_food": { title: "Takeaway", sector: "restaurant" },
  "amenity=conference_centre": { title: "Conference centre", sector: "events" },
  "amenity=exhibition_centre": { title: "Exhibition centre", sector: "events" },
  "amenity=events_venue": { title: "Event and private-hire venue", sector: "events" },
  "amenity=music_venue": { title: "Music venue", sector: "events" },
  "amenity=theatre": { title: "Theatre", sector: "events" },
  "amenity=nightclub": { title: "Nightclub", sector: "security" },
  "leisure=stadium": { title: "Stadium", sector: "events" },
};

export function parseOsmVenues(json: any, now = new Date()): Found[] {
  return (json?.elements ?? []).flatMap((e: any): Found[] => {
    const t = e.tags ?? {};
    if (["closed", "disused", "abandoned", "demolished", "construction", "vacant"].some(k => t[k] && t[k] !== "no") ||
        /^(closed|off|no)$/i.test(t.opening_hours) || /\b(permanently closed|closed down)\b/i.test(t.name) ||
        Date.parse(t.end_date) <= now.getTime()) return [];
    const kind = Object.keys(OSM_PLACES).find((k) => {
      const [key, value] = k.split("=");
      return t[key] === value;
    });
    const lat = e.lat ?? e.center?.lat;
    const lon = e.lon ?? e.center?.lon;
    if (!kind || !t.name?.trim() || !Number.isFinite(lat) || !Number.isFinite(lon) || notAClient(t.name)) return [];
    const { title, sector } = OSM_PLACES[kind];
    const raw = t.website ?? t["contact:website"] ?? t.url;
    // Some website tags contain an email pasted after the scheme. Rebuild a
    // bare HTTPS origin from a valid domain only, never request userinfo.
    const emailHost = raw?.match(/^https?:\/\/[a-z0-9._+-]+@([a-z0-9.-]+\.[a-z]{2,})\/?$/i)?.[1];
    const site = emailHost ? "https://" + emailHost : raw && !/^https?:/i.test(raw) ? "https://" + raw : raw;
    const phone = t.phone ?? t["contact:phone"];
    const email = (t.email ?? t["contact:email"])?.split(/[;,\s]+/)[0]?.toLowerCase();
    const contact: Contact = {
      ...(site && ownSite(site) ? { website: site } : {}),
      ...(phone ? { phone } : {}),
      ...(email && venueEmail(email, email.split("@")[1] ?? "") && /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(email) ? { email } : {}),
    };
    const street = [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ");
    return [
      {
        name: String(t.name).trim(),
        sector,
        capacity: Number(t.capacity ?? t.rooms) > 0 ? Number(t.capacity ?? t.rooms) : undefined,
        address: t["addr:full"] || (t["addr:street"] ? street : undefined),
        postcode: cleanPostcode(t["addr:postcode"]),
        lat,
        lon,
        placeFrom: "premises",
        ...(Object.keys(contact).length ? { contact } : {}),
        signal: { kind: "venue", source: "osm", observed: true, ref: `${e.type}/${e.id}`, title, at: now.toISOString(), url: `https://www.openstreetmap.org/${e.type}/${e.id}` },
      },
    ];
  });
}

/**
 * Map venues worth storing: a place with its own website, big enough to use temporary staff. Without a
 * website there is no email to find, and cafés and takeaways took a quarter of the research time for
 * very few usable venues. One on the food register still arrives from there.
 */
export const likelyClient = (f: Found) => !!f.contact?.website && !/^(caf[eé]|takeaway)$/i.test(f.signal.title);

export async function collectOsmVenues(now = new Date(), tile?: number): Promise<Found[] | null> {
  if (process.env.OSM_VENUES === "off") return null;
  const groups = new Map<string, string[]>();
  for (const tag of Object.keys(OSM_PLACES)) {
    const [key, value] = tag.split("=");
    groups.set(key, [...(groups.get(key) ?? []), value]);
  }
  const filters = [...groups].map(([key, values]) =>
    `nwr(${osmBox(now, tile)})["${key}"~"^(${values.join("|")})$"]["name"];`);
  const json = await getJson(process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "venue-research/1.0" },
    body: new URLSearchParams({ data: `[out:json][timeout:30];(${filters.join("")});out center tags;` }),
  }, 35_000);
  if (json?.remark) {
    console.warn("Overpass returned incomplete results", String(json.remark).slice(0, 160));
    return null;
  }
  // An area with nothing at all in it is a failed answer; one with nothing worth keeping is not.
  return json?.elements?.length ? parseOsmVenues(json, now).filter(likelyClient) : null;
}

// ---------- Events: Ticketmaster ----------
// Concerts, shows and sport at London venues in the next 30 days (Discovery API, free key:
// TICKETMASTER_API_KEY). Busy venues rank higher, like Skiddle's.
export function parseTicketmaster(json: any): Found[] {
  return (json?._embedded?.events ?? []).flatMap((e: any): Found[] => {
    const v = e._embedded?.venues?.[0];
    if (!v?.name || !e.id) return [];
    const lat = Number(v.location?.latitude);
    const lon = Number(v.location?.longitude);
    return [
      {
        name: String(v.name).trim(),
        sector: NIGHTCLUB.test(v.name) ? "security" : "events",
        address: [v.address?.line1, v.city?.name].filter(Boolean).join(", ") || undefined,
        postcode: cleanPostcode(v.postalCode),
        lat: Number.isFinite(lat) && lat ? lat : undefined,
        lon: Number.isFinite(lon) && lon ? lon : undefined,
        placeFrom: "premises",
        signal: {
          kind: "event",
          source: "ticketmaster",
          ref: String(e.id),
          title: String(e.name ?? "Event"),
          ...(!e.dates?.start?.dateTime && !e.dates?.start?.localDate ? { observed: true as const } : {}),
          at: new Date(e.dates?.start?.dateTime ?? e.dates?.start?.localDate ?? Date.now()).toISOString(),
          url: e.url,
        },
      },
    ];
  });
}

export async function collectTicketmaster(now = new Date()): Promise<Found[] | null> {
  const key = process.env.TICKETMASTER_API_KEY;
  if (!key) return null;
  const found: Found[] = [];
  let ok = false;
  // The API serves at most 1000 results per search (size x page).
  for (let page = 0; page < 5; page++) {
    const params = new URLSearchParams({
      apikey: key,
      countryCode: "GB",
      city: "London",
      size: "200",
      page: String(page),
      sort: "date,asc",
      startDateTime: now.toISOString().replace(/\.\d{3}Z$/, "Z"),
      endDateTime: daysAgo(-30, now).toISOString().replace(/\.\d{3}Z$/, "Z"),
    });
    const json = await getJson(`https://app.ticketmaster.com/discovery/v2/events.json?${params}`);
    if (!json) break;
    ok = true;
    found.push(...parseTicketmaster(json));
    if (page + 1 >= (json.page?.totalPages ?? 1)) break;
  }
  return ok ? found : null;
}

export const SOURCES: Record<SourceName, (now?: Date, tile?: number) => Promise<Found[] | null>> = {
  adzuna: collectAdzuna,
  reed: collectReed,
  fsa: () => collectFsa(),
  "companies-house": () => collectCompaniesHouse(),
  skiddle: () => collectSkiddle(),
  osm: collectOsmVenues,
  ticketmaster: () => collectTicketmaster(),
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
