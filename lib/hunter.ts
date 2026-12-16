import { whoToAsk } from "./people.ts";
import type { Contact, Person, Venue } from "./types.ts";
import { rankEmail, UNUSABLE, venueEmail } from "./contacts.ts";

// Hunter.io on its free plan (HUNTER_API_KEY): nightly, for the best venues that have a website but
// still no email after research. A free plan has no card, so it can never charge; Hunter simply
// refuses once the month's allowance is used. To make that allowance last the month, each night
// reads what is left from Hunter's own account endpoint (free to call) and spends only its share.
//
// 1. Domain search (one search credit): addresses Hunter found published under the venue's domain.
//    A published address is used like one on the venue's own site; one Hunter marks invalid is not.
// 2. Nothing published, but a named manager is known: their address is built from the domain's
//    pattern (or the two commonest), and used only if Hunter's verifier says it is "valid" (one
//    verification credit each, at most two tries). An unverified guess is never stored or emailed.

const API = "https://api.hunter.io/v2";
const RECHECK_DAYS = 90;
export const HUNTER_MIN_SCORE = () => Number(process.env.HUNTER_MIN_SCORE ?? 60);

export type Allowance = { searches: number; verifications: number };

const key = () => process.env.HUNTER_API_KEY;

async function call(path: string, params: Record<string, string>, timeoutMs = 8000): Promise<{ status: number; json: any }> {
  try {
    const res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, {
      headers: { "X-API-KEY": key()!, accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: res.status, json: res.ok ? await res.json() : null };
  } catch {
    return { status: 0, json: null };
  }
}

/** Days until the allowance renews, at least 1: Hunter's reset date, else the end of the month. */
function daysLeft(now: Date, reset?: string): number {
  const end = reset && !Number.isNaN(Date.parse(reset)) ? new Date(reset) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return Math.max(1, Math.ceil((end.getTime() - now.getTime()) / 864e5));
}

/**
 * Tonight's share of what is left this month, from Hunter's /account answer. Plans that count
 * searches and verifications separately, and plans with one pool of credits, are both read.
 */
export function shareOf(account: any, now = new Date()): Allowance {
  const req = account?.data?.requests ?? {};
  const left = (r: any) => (r && Number.isFinite(r.available) && Number.isFinite(r.used) ? Math.max(0, r.available - r.used) : 0);
  const days = daysLeft(now, account?.data?.reset_date);
  const share = (n: number) => (n > 0 ? Math.ceil(n / days) : 0);
  if (req.searches || req.verifications) return { searches: share(left(req.searches)), verifications: share(left(req.verifications)) };
  // One pool: a search costs 1 credit and a verification 0.5 on Hunter's credit plans.
  const credits = share(left(req.credits));
  return { searches: Math.floor(credits / 2), verifications: credits - Math.floor(credits / 2) };
}

export async function allowance(now = new Date()): Promise<Allowance | null> {
  if (!key()) return null;
  const { json } = await call("account", {});
  return json ? shareOf(json, now) : null;
}

type Found = { value: string; first?: string; last?: string; position?: string; invalid: boolean };

/** Hunter's domain search: the published addresses, the people behind them, and the domain's pattern. */
export function parseDomainSearch(json: any): { emails: Found[]; pattern?: string } {
  const d = json?.data ?? {};
  const emails: Found[] = (Array.isArray(d.emails) ? d.emails : [])
    .filter((e: any) => typeof e?.value === "string" && e.value.includes("@"))
    .map((e: any) => ({
      value: e.value.toLowerCase(),
      first: e.first_name ?? undefined,
      last: e.last_name ?? undefined,
      position: e.position ?? undefined,
      invalid: e.verification?.status === "invalid",
    }));
  return { emails, pattern: typeof d.pattern === "string" && d.pattern ? d.pattern : undefined };
}

const part = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");

/** A person's likely address at a domain: the domain's own pattern first, else the two commonest. */
export function guesses(name: string, domain: string, pattern?: string): string[] {
  const words = name.trim().split(/\s+/).map(part).filter(Boolean);
  if (words.length < 2) return [];
  const [first, last] = [words[0], words[words.length - 1]];
  const fill = (p: string) =>
    p.replace(/\{first\}/g, first).replace(/\{last\}/g, last).replace(/\{f\}/g, first[0]).replace(/\{l\}/g, last[0]);
  const patterns = pattern && /\{(first|last|f|l)\}/.test(pattern) ? [pattern] : ["{first}.{last}", "{first}"];
  return [...new Set(patterns.map(fill))].filter((local) => /^[a-z0-9._-]+$/.test(local)).map((local) => `${local}@${domain}`);
}

export type HunterResult = { email?: string; via?: Contact["via"]; people: Person[] };

const domainOf = (website: string) => {
  try {
    return new URL(website).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return undefined;
  }
};

/**
 * One venue: published addresses first, then a verified guess for a named manager. Spends from
 * `budget` as it goes, and sets it to zero if Hunter refuses (allowance used up or key wrong).
 */
export async function hunt(v: Venue, budget: Allowance, skip = new Set<string>(), noPeople = new Set<string>()): Promise<HunterResult> {
  const domain = v.contact?.website ? domainOf(v.contact.website) : undefined;
  if (!key() || !domain || budget.searches < 1) return { people: [] };
  const wanted = v.name.replace(/\b(ltd|limited|plc|llp|group|uk)\b/gi, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const stop = (status: number) => {
    // 401 bad key, 403 or 429 allowance used or too fast, 402 plan: nothing more tonight.
    if ([401, 402, 403, 429].includes(status)) Object.assign(budget, { searches: 0, verifications: 0 });
  };

  budget.searches--;
  const search = await call("domain-search", { domain, limit: "10" });
  stop(search.status);
  if (!search.json) return { people: [] };
  const { emails, pattern } = parseDomainSearch(search.json);
  const people: Person[] = emails
    .filter((e) => e.first && e.last && e.position && !noPeople.has(`${e.first} ${e.last}`.toLowerCase()))
    .map((e) => ({ name: `${e.first} ${e.last}`, role: e.position!, source: "Hunter" }));
  const known = [...(v.people ?? []), ...people];

  const published = emails
    .filter((e) => !e.invalid && !skip.has(e.value) && venueEmail(e.value, domain, wanted) && rankEmail(e.value, v.name, known) < UNUSABLE)
    .sort((a, b) => rankEmail(a.value, v.name, known) - rankEmail(b.value, v.name, known));
  // A named person's address is only kept if they are someone we may keep (not opted out).
  const ok = published.find((e) => !(e.first && e.last && noPeople.has(`${e.first} ${e.last}`.toLowerCase())));
  if (ok) return { email: ok.value, via: "hunter", people };

  // No published address: try the best-placed named manager, at most two verifications.
  // Never a Companies House director: only a manager the agency would actually ask for.
  const person = whoToAsk(known).find((p) => !noPeople.has(p.name.toLowerCase()));
  if (!person) return { people };
  for (const guess of guesses(person.name, domain, pattern).slice(0, 2)) {
    if (budget.verifications < 1 || skip.has(guess)) break;
    budget.verifications--;
    const check = await call("email-verifier", { email: guess }, 10_000);
    stop(check.status);
    if (check.json?.data?.status === "valid") return { email: guess, via: "verified-guess", people };
  }
  return { people };
}

const FRESH_DAYS = 90;

/** Hunter's verifier for one address: valid, invalid, or unsure (catch-all, unknown...). Null when not checked. */
export async function verifyEmail(email: string, timeoutMs = 8000): Promise<"valid" | "invalid" | "unsure" | null> {
  if (!key()) return null;
  const { json } = await call("email-verifier", { email }, timeoutMs);
  const status = json?.data?.status;
  if (typeof status !== "string") return null; // refused (allowance used up), timed out or failed
  return status === "valid" ? "valid" : status === "invalid" ? "invalid" : "unsure";
}

/**
 * Before a live email: is the address real? A check from the last 90 days (on the lead, or on the
 * venue, shared by every agency) is reused, so an address costs at most one credit a quarter.
 * "invalid" stops the send; anything else, including no answer at all, lets it go.
 * Returns the stored check to keep on the contact, or "invalid".
 */
export async function verifyBeforeSend(
  email: string,
  known: Contact["verified"][],
  now = new Date(),
): Promise<Contact["verified"] | "invalid" | null> {
  const e = email.trim().toLowerCase();
  const fresh = known.find((k) => k && k.email === e && now.getTime() - Date.parse(k.at) < FRESH_DAYS * 864e5);
  if (fresh) return fresh;
  const status = await verifyEmail(e);
  if (status === "invalid") return "invalid";
  return status ? { email: e, status, at: now.toISOString() } : null;
}

/** Worth a Hunter search: a good score, a website, no email, and not asked about in the last 90 days. */
export function wantsHunter(v: Venue, now = new Date()): boolean {
  return (
    !!v.contact?.website &&
    !v.contact?.email &&
    (v.score ?? 0) >= HUNTER_MIN_SCORE() &&
    (!v.hunterAt || now.getTime() - Date.parse(v.hunterAt) > RECHECK_DAYS * 864e5)
  );
}
