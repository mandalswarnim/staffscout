import type { JobAd } from "./types.ts";

// Role keywords a hospitality + security staffing agency can fill.
export const ROLE_ALIASES: Record<string, string[]> = {
  // Order matters: the first match wins, so "Commis Waiter" must reach waiter before chef's "commis".
  porter: ["kitchen porter", "kitchen assistant", "kp", "dishwasher", "pot wash"],
  waiter: ["waiter", "waitress", "waiting staff", "server", "front of house", "foh"],
  chef: ["chef", "cook", "sous chef", "commis"],
  bartender: ["bartender", "bar staff", "mixologist"],
  housekeeping: ["housekeeper", "housekeeping", "room attendant", "cleaner"],
  security: ["security officer", "door supervisor", "sia", "security guard"],
  events: ["event staff", "banqueting", "catering assistant", "hospitality assistant"],
};

export function normaliseRole(text: string): string | null {
  const t = text.toLowerCase();
  for (const [role, aliases] of Object.entries(ROLE_ALIASES)) {
    if (t.includes(role) || aliases.some((a) => (a.length <= 3 ? new RegExp(`\\b${a}s?\\b`).test(t) : t.includes(a)))) return role;
  }
  if (/\b(staff|hospitality|hotel|restaurant)s?\b/.test(t)) return "any";
  return null;
}

function queryFor(role: string): string {
  if (role === "any") return "hospitality";
  return ROLE_ALIASES[role]?.[0] ?? role;
}

// Adzuna returns nothing for most neighbourhood names, so search around the postcode instead.
const AREAS: Record<string, string> = {
  shoreditch: "EC2A", soho: "W1D", mayfair: "W1K", westminster: "SW1", kensington: "W8", camden: "NW1",
  southwark: "SE1", "canary wharf": "E14", city: "EC2", islington: "N1", "covent garden": "WC2",
  marylebone: "W1U", paddington: "W2", hackney: "E8", brixton: "SW9", greenwich: "SE10", stratford: "E15",
};

// Office IT roles that match "security officer" but are not venue staff.
const NOT_VENUE_SECURITY = /information|cyber|\bit\b|data|cloud|network|chief|analyst|engineer|architect|compliance|consultant/i;

export function fitsRole(title: string, role: string): boolean {
  if (role === "any") return true;
  if (role === "security" && NOT_VENUE_SECURITY.test(title)) return false;
  return normaliseRole(title) === role;
}

async function adzuna(what: string, where: string, timeoutMs: number): Promise<JobAd[] | null> {
  const area = AREAS[where.split(",")[0].toLowerCase()];
  const params = new URLSearchParams({
    app_id: process.env.ADZUNA_APP_ID!,
    app_key: process.env.ADZUNA_APP_KEY!,
    results_per_page: "50",
    what,
    where: area ?? where,
    ...(area ? { distance: "3" } : {}),
    max_days_old: "14",
    sort_by: "date",
    "content-type": "application/json",
  });
  try {
    const res = await fetch(`https://api.adzuna.com/v1/api/jobs/gb/search/1?${params}`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      console.warn("adzuna status", res.status);
      return null;
    }
    const json = (await res.json()) as { results?: any[] };
    return (json.results ?? []).map((r): JobAd => ({
      id: String(r.id),
      title: r.title?.replace(/<[^>]+>/g, "") ?? "",
      company: r.company?.display_name ?? "Unknown",
      location: area ? `${where.split(",")[0]}, London` : (r.location?.display_name ?? where),
      created: r.created ?? new Date().toISOString(),
      url: r.redirect_url,
      salary: r.salary_min ? `£${Math.round(r.salary_min)}` : undefined,
      description: r.description,
    }));
  } catch (e) {
    console.warn("adzuna failed", (e as Error).message);
    return null;
  }
}

// Live search via Adzuna (free key). Falls back to a bundled sample so the
// demo never dies on stage if the key is missing or the API is slow.
export async function searchJobs(
  role: string,
  where = "London",
  hotels = false,
  timeoutMs = 6000,
  sampleOnly = false,
): Promise<{ ads: JobAd[]; live: boolean }> {
  if (!sampleOnly && process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY) {
    const base = role === "security" ? ["security officer", "door supervisor"] : [queryFor(role)];
    const queries = hotels ? [...base.map((q) => `${q} hotel`), ...base] : base;
    const results = await Promise.all(queries.map((q) => adzuna(q, where, timeoutMs)));
    if (results.some((r) => r !== null)) {
      const unique = new Map(results.flatMap((r) => r ?? []).map((a) => [a.id, a]));
      return { ads: [...unique.values()].filter((a) => fitsRole(a.title, role)), live: true };
    }
  }
  const { SAMPLE_ADS } = await import("./sample.ts");
  const wanted = role === "any" ? null : role;
  return {
    ads: SAMPLE_ADS.filter((a) => !wanted || normaliseRole(a.title) === wanted),
    live: false,
  };
}
