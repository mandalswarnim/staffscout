import type { Lead } from "./types.ts";
import { db } from "./db.ts";
import { LONDON, placeCentre } from "./geo.ts";
import { searchJobs } from "./jobs.ts";
import { toLeads } from "./score.ts";
import { agencyAd } from "./sources.ts";
import { fitsVenue, isLead, nameKey, reachable, venueToLead } from "./venues.ts";

// Leads for a search ("hotels hiring chefs in Soho"): the nightly venue store first, which has
// new venues, events and contacts, topped up from a live job search when it has too few.

const ENOUGH = 5;

export async function findLeads(
  role: string,
  area: string,
  hotels: boolean,
  { demo = false, timeoutMs = 6000 } = {},
): Promise<{ leads: Lead[]; live: boolean }> {
  if (demo) return pick(toLeads((await searchJobs(role, area, hotels, timeoutMs, true)).ads), hotels, false);

  const now = Date.now();
  const centre = await placeCentre(area);
  const venues = await db().venuesNear(centre ?? LONDON, centre ? 2 : 25, 400);
  const stored = venues
    .filter((v) => isLead(v) && fitsVenue(v, role))
    .map((v) => ({ l: venueToLead(v, now), ready: reachable(v) }))
    // Venues with an email, phone and address first; the rest are looked up when pitched.
    .sort((a, b) => Number(b.ready) - Number(a.ready) || b.l.score - a.l.score)
    .map(({ l }) => l);
  if (stored.length >= ENOUGH) return pick(stored, hotels, true);

  // Few venues stored for this search (or the collector hasn't run yet): ask the job board now.
  const { ads, live } = await searchJobs(role, area, hotels, timeoutMs);
  // Never mix the fictional sample (used when the job board is down) into real venues.
  if (!live && stored.length) return pick(stored, hotels, true);
  const seen = new Set(stored.map((l) => nameKey(l.company)));
  // The same checks as the nightly collector: no ads for an unnamed client, no known rivals.
  const rivals = await db().optOuts("rival");
  const fresh = toLeads(ads.filter((a) => !agencyAd(a.description))).filter((l) => !seen.has(nameKey(l.company)) && !rivals.has(nameKey(l.company)));
  return pick([...stored, ...fresh].sort((a, b) => b.score - a.score), hotels, live || stored.length > 0);
}

// Show hotels only when there are enough of them; otherwise keep the pure score order.
function pick(leads: Lead[], hotels: boolean, live: boolean) {
  const onlyHotels = leads.filter((l) => l.sector === "hotel");
  return { leads: hotels && onlyHotels.length >= 3 ? onlyHotels : leads, live };
}
