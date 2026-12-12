import type { JobAd } from "./types.ts";

// Role keywords a hospitality + security staffing agency can fill.
export const ROLE_ALIASES: Record<string, string[]> = {
  chef: ["chef", "cook", "kitchen porter", "sous chef", "commis"],
  waiter: ["waiter", "waitress", "waiting staff", "server", "front of house", "foh"],
  bartender: ["bartender", "bar staff", "mixologist"],
  housekeeping: ["housekeeper", "housekeeping", "room attendant", "cleaner"],
  security: ["security officer", "door supervisor", "sia", "security guard"],
  events: ["event staff", "banqueting", "catering assistant", "hospitality assistant"],
};

export function normaliseRole(text: string): string | null {
  const t = text.toLowerCase();
  for (const [role, aliases] of Object.entries(ROLE_ALIASES)) {
    if (t.includes(role) || aliases.some((a) => t.includes(a))) return role;
  }
  if (/\b(staff|hospitality|hotel|restaurant)s?\b/.test(t)) return "any";
  return null;
}

function queryFor(role: string): string {
  if (role === "any") return "hospitality";
  return ROLE_ALIASES[role]?.[0] ?? role;
}

// Live search via Adzuna (free key). Falls back to a bundled sample so the
// demo never dies on stage if the key is missing or the API is slow.
export async function searchJobs(role: string, where = "London", timeoutMs = 6000): Promise<{ ads: JobAd[]; live: boolean }> {
  const id = process.env.ADZUNA_APP_ID;
  const key = process.env.ADZUNA_APP_KEY;
  if (id && key) {
    const params = new URLSearchParams({
      app_id: id,
      app_key: key,
      results_per_page: "50",
      what: queryFor(role),
      where,
      max_days_old: "14",
      sort_by: "date",
      "content-type": "application/json",
    });
    try {
      const res = await fetch(`https://api.adzuna.com/v1/api/jobs/gb/search/1?${params}`, {
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) {
        const json = (await res.json()) as { results?: any[] };
        const ads = (json.results ?? []).map((r): JobAd => ({
          id: String(r.id),
          title: r.title?.replace(/<[^>]+>/g, "") ?? "",
          company: r.company?.display_name ?? "Unknown",
          location: r.location?.display_name ?? where,
          created: r.created ?? new Date().toISOString(),
          url: r.redirect_url,
          salary: r.salary_min ? `£${Math.round(r.salary_min)}` : undefined,
          description: r.description,
        }));
        return { ads, live: true };
      }
      console.warn("adzuna status", res.status);
    } catch (e) {
      console.warn("adzuna failed", (e as Error).message);
    }
  }
  const { SAMPLE_ADS } = await import("./sample.ts");
  const wanted = role === "any" ? null : role;
  return {
    ads: SAMPLE_ADS.filter((a) => !wanted || normaliseRole(a.title) === wanted),
    live: false,
  };
}
