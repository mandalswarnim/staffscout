import type { JobAd, Lead } from "./types.ts";
import { normaliseRole } from "./jobs.ts";

// Job boards and agencies post on behalf of others; they are competitors, not clients.
const RECRUITER = /(recruit|staffing|personnel|resourc(ing|e solutions)|agency|talent|appointments|jobs?\b|careers|search ltd|people ltd|employment|workforce|selection)/i;

// Guarding firms, caterers-for-hire and recruiters sell the same thing we do.
const COMPETITOR =
  /\b(adecco|reed|pertemps|staffline|blue arrow|hays|michael page|robert walters|manpower|brook street|indeed|totaljobs|caterer\.com|bidvest|ocs|mitie|securitas|g4s|kingdom|corps|pace protection)\b|security (ltd|limited|services|solutions|group)|^ward( security)?$|\bunitrust\b|\bsecurity$/i;

// Large chains hire centrally, so they are hard to win. Brands of one chain are merged.
const CHAINS = [
  "premier inn", "travelodge", "hilton", "marriott", "holiday inn", "accor", "ibis", "novotel", "hyatt",
  "radisson", "wetherspoon", "mcdonald", "nando", "pret a manger", "greggs", "costa coffee", "starbucks",
  "greene king", "mitchells & butlers", "whitbread", "compass group", "sodexo", "aramark",
];
export const chainOf = (company: string) => CHAINS.find((c) => company.toLowerCase().includes(c));

export function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 40);
}

export function sectorOf(company: string, titles: string[]): Lead["sector"] {
  const t = (company + " " + titles.join(" ")).toLowerCase();
  if (/hotel|suites|resort|inn\b|lodge|housekeep|room attendant/.test(t)) return "hotel";
  if (/security|door supervisor|sia/.test(t)) return "security";
  if (/event|banquet|venue|arena|stadium|conference/.test(t)) return "events";
  if (/restaurant|kitchen|bar\b|pub|chef|cafe|bistro|grill/.test(t)) return "restaurant";
  return "other";
}

// Hospitality staffing agencies seen in London job ads: they sell what our agencies sell.
const RIVAL_AGENCIES =
  /\b(temps|staff (ltd|limited|uk|group|services|solutions|direct|co)|the staff co|hospitality (people|solutions|staff(ing)?|recruitment|workforce|resourcing|personnel)|chefs? (agency|direct|on demand|solutions|recruitment|bank)|catering (staff|agency|recruitment|personnel)|waiting staff|bar staff (ltd|agency)|security (staffing|personnel|services uk)|guarding|door ?supervisors? (ltd|limited|agency|services)|crowd (management|safety)|stewarding services|labour (supply|solutions)|man ?power|on demand staff|shift (staff|workers)|gig staff|flexible staff(ing)?|berkeley scott|constellation|houston (and|&) hawkes|change hospitality|fitzrovia private staff|forbes nannies|bardwood|private staff|nannies|domestic staff|office angels|awd online|silver service staff|event staff|temp(orary)? staff|smyth (and|&) co|hrtech\w*|staff (bank|solutions))\b/i;
// Employers that post kitchen or cleaning jobs but are not hospitality venues: care, health, offices.
const NOT_HOSPITALITY =
  /\b(health ?care|care homes?|care group|nursing|bupa|barchester|agincare|avery|aria healthcare|hospital|nhs|clinic|aviation advisors|sopra steria|insights|network group|housing|council|school|academy|university|college|teaching|nurser(y|ies)|childcare|bright horizons|cygnet|caring homes|age uk|the army|royal navy|raf|police|prison|rendall (and|&) rittner|housekeep limited)\b/i;

/** Recruiters, job boards, rival staffing or guarding firms and non-hospitality employers: never a client. */
export const notAClient = (company: string) =>
  !company || company === "Unknown" || RECRUITER.test(company) || COMPETITOR.test(company) || RIVAL_AGENCIES.test(company) || NOT_HOSPITALITY.test(company);

// Rank companies by how badly they seem to need staff right now.
export function toLeads(ads: JobAd[], now = Date.now()): Lead[] {
  const byCo = new Map<string, JobAd[]>();
  for (const a of ads) {
    if (notAClient(a.company)) continue;
    const k = slug(chainOf(a.company) ?? a.company);
    byCo.set(k, [...(byCo.get(k) ?? []), a]);
  }
  const leads: Lead[] = [];
  for (const [id, list] of byCo) {
    const titles = [...new Set(list.map((a) => a.title.trim()))];
    const newest = list.map((a) => Date.parse(a.created)).sort((a, b) => b - a)[0] || now;
    const ageDays = Math.max(0, (now - newest) / 864e5);
    const roleTypes = new Set(list.map((a) => normaliseRole(a.title)).filter(Boolean));
    const sector = sectorOf(list[0].company, titles);
    let score = 30;
    score += Math.min(list.length, 6) * 8; // volume of open roles
    score += Math.min(roleTypes.size, 3) * 5; // breadth: several departments short
    score += ageDays < 2 ? 12 : ageDays < 7 ? 6 : 0; // freshness
    score += sector === "hotel" || sector === "events" ? 8 : sector === "security" ? 6 : 0; // Elite's best-fit sectors
    if (chainOf(list[0].company)) score -= 25;
    score = Math.min(99, Math.round(score));
    const why = `${list.length} open role${list.length > 1 ? "s" : ""} (${titles.slice(0, 3).join(", ")})${ageDays < 2 ? ", posted in the last 48h" : ""}`;
    leads.push({
      id,
      company: list[0].company,
      location: list[0].location,
      roles: titles,
      adCount: list.length,
      newestAd: new Date(newest).toISOString(),
      sector,
      score,
      why,
      url: list[0].url,
      status: "new",
    });
  }
  return leads.sort((a, b) => b.score - a.score);
}
