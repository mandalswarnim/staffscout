import type { Lead } from "./types.ts";
import { db } from "./db.ts";
import { LONDON, placeCentre } from "./geo.ts";
import { searchJobs } from "./jobs.ts";
import { licensed } from "./licensed.ts";
import { toLeads } from "./score.ts";
import { agencyAd } from "./sources.ts";
import { nameKey, venueToLead } from "./venues.ts";

// Leads for a search ("hotels hiring chefs in Soho"): the nightly venue store first, which has
// new venues, events and contacts, topped up from a live job search when it has too few.

const ENOUGH = 5;
const SHOWN = 30; // a member's list keeps 10

export type FoundLeads = { leads: Lead[]; live: boolean; /** all that matched, and how many have a job ad: `leads` may be fewer */ total: number; hiring: number };

export async function findLeads(
  role: string,
  area: string,
  hotels: boolean,
  { demo = false, timeoutMs = 6000 } = {},
): Promise<FoundLeads> {
  if (demo) return pick(toLeads((await searchJobs(role, area, hotels, timeoutMs, true)).ads), hotels, false);

  const now = Date.now();
  const centre = await placeCentre(area);
  const at = { near: centre ?? LONDON, radiusKm: centre ? 2 : 25, role, limit: SHOWN };
  let hits = await db().searchVenues(hotels ? { ...at, sector: "hotel" } : at);
  // Show hotels only when there are enough of them; otherwise everything that fits.
  if (hotels && hits.total < 3) hits = await db().searchVenues(at);
  // Venues with an email, phone and address come first; the rest are looked up when pitched.
  const stored = hits.venues.map((v) => venueToLead(v, now));
  if (hits.total >= ENOUGH) return { leads: stored, live: true, total: hits.total, hiring: hits.hiring };

  // Few venues stored for this search: ask the job board, if we may. In production nothing else can
  // stand in for it; development and tests get the fictional sample, marked as such.
  const mayAsk = licensed("adzuna") && !!process.env.ADZUNA_APP_ID && !!process.env.ADZUNA_APP_KEY;
  if (!mayAsk && process.env.NODE_ENV === "production") return { leads: stored, live: true, total: hits.total, hiring: hits.hiring };
  const { ads, live } = await searchJobs(role, area, hotels, timeoutMs, !mayAsk);
  if (!live && process.env.NODE_ENV === "production") return { leads: stored, live: true, total: hits.total, hiring: hits.hiring };
  // Never mix the fictional sample (used when the job board is down) into real venues.
  if (!live && stored.length) return pick(stored, hotels, true);
  const seen = new Set(stored.map((l) => nameKey(l.company)));
  // The same checks as the nightly collector: no ads for an unnamed client, no known rivals.
  // Venues that objected are never shown, from any source.
  const [rivals, objected] = await Promise.all([db().optOuts("rival"), db().optOuts("venue")]);
  const fresh = toLeads(ads.filter((a) => !agencyAd(a.description))).filter((l) => !seen.has(nameKey(l.company)) && !rivals.has(nameKey(l.company)) && !objected.has(nameKey(l.company)));
  return pick([...stored, ...fresh].sort((a, b) => b.score - a.score), hotels, live || stored.length > 0);
}

// Show hotels only when there are enough of them; otherwise keep the pure score order.
function pick(leads: Lead[], hotels: boolean, live: boolean): FoundLeads {
  const onlyHotels = leads.filter((l) => l.sector === "hotel");
  const list = hotels && onlyHotels.length >= 3 ? onlyHotels : leads;
  return { leads: list, live, total: list.length, hiring: list.filter((l) => l.adCount > 0).length };
}
