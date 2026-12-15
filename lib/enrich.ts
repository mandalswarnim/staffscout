import type { Venue } from "./types.ts";
import { db } from "./db.ts";
import { research } from "./contacts.ts";
import { companyByName, pool, startBudget } from "./sources.ts";
import { isLead, scoreVenue } from "./venues.ts";
import type { Summary } from "./collect.ts";

// Nightly contact research (/api/cron/collect?source=enrich): the best venues get their website,
// email, phone and named managers looked up ahead of time, so a text "pitch 1" answers instantly.

const RECHECK_DAYS = 30;

/** Adds what research found to a venue. Website managers come before Companies House directors. */
export function applyResearch(
  v: Venue,
  r: Awaited<ReturnType<typeof research>>,
  company: Awaited<ReturnType<typeof companyByName>>,
  now: Date,
  noPeople = new Set<string>(),
): Venue {
  v.contact = { ...v.contact, ...r.contact, checkedAt: now.toISOString() };
  const people = [...r.people, ...(v.people ?? []), ...(company?.people ?? [])].filter((p) => !noPeople.has(p.name.toLowerCase()));
  v.people = people.filter((p, i) => people.findIndex((q) => q.name === p.name) === i).slice(0, 4);
  if (company) {
    v.companyNumber ??= company.number;
    v.limitedCompany = true;
  }
  v.score = scoreVenue(v, now.getTime());
  return v;
}

export async function enrichAll(now = new Date(), { limit = 40, budgetMs = 45_000 } = {}): Promise<Summary> {
  const start = Date.now();
  startBudget(budgetMs + 8000);
  const before = new Date(now.getTime() - RECHECK_DAYS * 864e5).toISOString();
  const [candidates, noVenues, noPeople] = await Promise.all([db().venuesToEnrich(before, limit * 2), db().optOuts("venue"), db().optOuts("person")]);
  const venues = candidates.filter((v) => isLead(v) && !noVenues.has(v.nameKey)).slice(0, limit);
  const done: Venue[] = [];
  await pool(venues, 6, async (v) => {
    if (Date.now() - start > budgetMs) return; // leave the rest for the next run
    const [r, company] = await Promise.all([
      research(v.name, { timeoutMs: 8000, website: v.contact?.website, deep: true, near: v.postcode ?? "London" }),
      v.companyNumber ? Promise.resolve(null) : companyByName(v.name),
    ]);
    done.push(applyResearch(v, r, company, now, noPeople));
  });
  await db().saveVenues(done);
  const found = done.filter((v) => v.contact?.email || v.contact?.phone).length;
  return { source: "enrich", found, created: 0, updated: done.length, ms: Date.now() - start };
}
