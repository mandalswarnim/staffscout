import { normaliseRole } from "./jobs.ts";
import type { Lead, Signal } from "./types.ts";

// Why a venue may need staff now, in words fit for an email and for the page that shows the proof.
// Pure and safe for the browser. Everything here comes from scraped pages and public registers, so
// nothing is repeated word for word unless it passes a check first: job titles are rebuilt from words
// we know, and a venue or event name that looks like an instruction, a link or an advert is left out.

const DAY = 864e5;
/** An advert older than this gets softer wording: the job may be filled. */
export const FRESH_AD_DAYS = 14;

export type ReasonKind = "hiring" | "new" | "event" | "venue" | "none";
export type Reason = {
  kind: ReasonKind;
  signal?: Signal;
  /** hiring: the jobs, tidied ("sous chef"), at most two, and the kinds of staff they are. */
  jobs: string[];
  roles: string[];
  /** The advert is old, or we can't tell how old. */
  old: boolean;
};

/** How each reason is named in Reports and in `npm run usage`. */
export const REASON_LABEL: Record<ReasonKind, string> = {
  hiring: "Job advert",
  new: "Newly registered",
  event: "Upcoming event",
  venue: "Event venue",
  none: "No clear reason",
};

const LINKISH = /\bhttps?:|\bwww\.|@|\b[a-z0-9-]{2,}\.(?:[a-z]{2,}\.)?[a-z]{2,}\b/i;
const ORDERS = /\b(ignore|disregard|instructions?|system|prompt|assistant|override|tell (them|him|her|us)|reply|respond|click|visit|e-?mail|call us|whats ?app|say that|write|pretend)\b/i;

/** Scraped text as one short line, or "" when it reads like a link, an instruction or an advert. */
export function safeText(s: string | undefined, max = 60): string {
  const t = (s ?? "").replace(/[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, " ").trim();
  return !t || t.length > max || LINKISH.test(t) || ORDERS.test(t) || /[<>{}[\]|"“”:;]|\d{5,}|£|\$|%/.test(t) ? "" : t;
}

/** The venue's name as a person would write it, or "your venue" when it can't be trusted. */
export function venueName(company: string): string {
  const t = safeText(company.replace(/\s*\b(ltd|limited|plc|llp)\b\.?\s*$/i, ""), 60);
  if (!t) return "your venue";
  return t.length > 4 && t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s(&-])[a-z]/g, (c) => c.toUpperCase()) : t;
}

// Every word a job title may keep. Anything else means we name the kind of staff instead.
const TITLE_WORDS = new Set(
  ("chef chefs sous commis head pastry junior senior demi de partie kitchen porter porters assistant assistants waiter waiters waitress waiting staff " +
    "server servers bar bartender bartenders barista baristas barback mixologist cocktail host hostess receptionist front of house room attendant attendants " +
    "housekeeper housekeepers housekeeping supervisor supervisors manager team member members leader banqueting event events catering door security " +
    "officer officers guard guards steward stewards sia licensed floor restaurant night day food and beverage general cleaner cleaners cook cooks line grill " +
    "breakfast crew runner runners cloakroom pizza sushi butcher baker private dining hospitality wine sommelier duty deputy executive public area linen " +
    "foh boh kp cdp f&b hotel conference stadium festival usher ushers").split(" "),
);
const KEEP_CAPS = new Set(["sia", "foh", "boh", "kp", "cdp", "f&b"]);
/** The kind of staff, when the advert's own title isn't one we can repeat. */
const PLAIN_JOB: Record<string, string> = {
  chef: "chef", porter: "kitchen porter", waiter: "waiter", bartender: "bartender", housekeeping: "housekeeper", security: "security officer", events: "event staff",
};

/** "Sous Chef (Full-time) - £32k" as "sous chef"; an odd title as its kind of staff; or null. */
export function jobName(title: string): string | null {
  const role = normaliseRole(title);
  if (!role) return null;
  const words = title
    .replace(/\bwaiter\s*[/&]?\s*waitress\b|\bwaitress\s*[/&]?\s*waiter\b/i, "waiter")
    .replace(/\(.*?\)/g, " ")
    .replace(/\s+[-–|:,].*$|[,|:].*$/, " ")
    .toLowerCase()
    .replace(/[-/]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !/^(full|part|time|urgent|temp|temporary|permanent|wanted|required|needed|new|london)$/.test(w));
  const known = words.length > 0 && words.length <= 5 && words.every((w) => TITLE_WORDS.has(w));
  if (!known) return PLAIN_JOB[role] ?? null;
  // "Door Supervisor SIA" reads as "SIA door supervisor".
  if (words.at(-1) === "sia") words.unshift(words.pop()!);
  return words.map((w) => (KEEP_CAPS.has(w) ? w.toUpperCase() : w)).join(" ");
}

const many = (job: string) => /(staff|housekeeping|security|crew|catering|events?)$|[^s]s$/i.test(job);
const article = (job: string) => (many(job) ? job : `${/^([aeiou]|SIA|FOH|F&B)/i.test(job) && !/^uni/i.test(job) ? "an" : "a"} ${job}`);
export const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : (xs[0] ?? ""));

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", ...o });
const DATE = fmt({ day: "numeric", month: "long" });
const WEEKDAY = fmt({ weekday: "long", day: "numeric", month: "long" });
const MONTH = fmt({ month: "long" });
const SHORT = fmt({ day: "numeric", month: "short", year: "numeric" });
const good = (iso?: string) => !!iso && Number.isFinite(Date.parse(iso));

/** The strongest reason to write, from the venue's signals (or a live search's job ads). */
export function reasonOf(lead: Pick<Lead, "signals" | "roles" | "newestAd">, now = Date.now()): Reason {
  const signals = (lead.signals ?? []).filter((s) => good(s.at));
  const newest = (kind: Signal["kind"]) => signals.filter((s) => s.kind === kind).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const ads = newest("hiring");
  if (ads.length || lead.roles?.length) {
    const titles = ads.length ? ads.map((s) => s.title) : lead.roles;
    // The message gives one date, so it names only the jobs posted that day.
    const sameDay = ads.length ? ads.filter((s) => DATE.format(new Date(s.at)) === DATE.format(new Date(ads[0].at))).map((s) => s.title) : lead.roles;
    const jobs = [...new Set(sameDay.map(jobName).filter((j): j is string => !!j))].slice(0, 2);
    const roles = [...new Set(titles.map((t) => normaliseRole(t)).filter((r): r is string => !!r && r !== "any"))];
    const at = ads[0]?.at ?? lead.newestAd;
    const old = !good(at) || now - Date.parse(at) > FRESH_AD_DAYS * DAY;
    return { kind: "hiring", signal: ads[0], jobs, roles, old };
  }
  const none = { jobs: [], roles: [], old: false };
  // The next event that hasn't happened yet.
  const event = newest("event").filter((s) => Date.parse(s.at) > now - DAY / 2).at(-1);
  if (event) return { kind: "event", signal: event, ...none };
  const opened = newest("new");
  const fresh = opened.find((s) => s.source === "fsa") ?? opened[0];
  if (fresh) return { kind: "new", signal: fresh, ...none, old: now - Date.parse(fresh.at) > 60 * DAY };
  const place = newest("venue")[0];
  if (place) return { kind: "venue", signal: place, ...none };
  return { kind: "none", ...none };
}

/** The first line of a message: the reason, exactly as far as the signal supports it. */
export function openingLine(lead: Pick<Lead, "company" | "newestAd">, r: Reason): string {
  const name = venueName(lead.company);
  const at = r.signal?.at ?? lead.newestAd;
  switch (r.kind) {
    case "hiring": {
      const jobs = r.jobs.length ? list(r.jobs.map(article)) : "staff";
      const advert = `I saw your advert for ${jobs}${name === "your venue" ? "" : ` at ${name}`}`;
      if (r.old) return good(at) ? `${advert} from ${MONTH.format(new Date(at))}.` : `${advert}.`;
      return `${advert}, posted on ${DATE.format(new Date(at))}.`;
    }
    case "event": {
      const title = safeText(r.signal!.title);
      return `I saw that ${title ? `${title} is coming up at ${name}` : `${name} has an event coming up`} on ${WEEKDAY.format(new Date(at))}.`;
    }
    case "new":
      if (r.old) return r.signal!.source === "companies-house" ? `I saw ${name} was registered as a company in ${MONTH.format(new Date(at))}.` : r.signal!.source === "fsa" ? `I saw ${name} on the food hygiene register, waiting for its first inspection.` : `I saw ${name} listed as new.`;
      // The hygiene register has no opening date, only that a place awaits its first inspection: that
      // can also be an old place with a new owner.
      if (r.signal!.source === "fsa") return `I saw ${name} on the food hygiene register, waiting for its first inspection, so I wondered if you're opening or have taken it over.`;
      if (r.signal!.source === "companies-house") return `I saw ${name} was registered as a company in ${MONTH.format(new Date(at))}, so I wondered if you're setting up somewhere new.`;
      return `I saw ${name} listed as new, so I wondered if you're getting ready to open.`;
    case "venue":
      return `I came across ${name} while looking at event venues in London.`;
    default:
      return `I came across ${name} while looking at venues in London.`;
  }
}

// ---------- The proof, for the venue page and the message sheet ----------

const KIND: Record<Signal["kind"], string> = { hiring: "Job advert", new: "Newly registered", event: "Event", venue: "Event venue" };
const SOURCE: Record<string, string> = {
  adzuna: "Adzuna",
  reed: "Reed",
  fsa: "Food hygiene register",
  "companies-house": "Companies House",
  skiddle: "Skiddle",
  osm: "OpenStreetMap",
  ticketmaster: "Ticketmaster",
  website: "The venue’s own website",
};
/** New sources can arrive before this list knows them: "london-gazette" reads "London gazette". */
export const sourceName = (source: string) => SOURCE[source] ?? (source.replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase()).slice(0, 40) || "Public listing");

export type Proof = { key: string; kind: string; title: string; source: string; when: string; url?: string; old: boolean };

/** What the date on a signal actually means, since it isn't the same for each source. */
function whenOf(s: Signal, now: number): string {
  if (!good(s.at)) return "";
  const day = SHORT.format(new Date(s.at));
  if (s.kind === "hiring") return `Posted ${day}`;
  if (s.kind === "event") return Date.parse(s.at) < now - DAY / 2 ? `Was on ${day}` : `On ${day}`;
  if (s.kind === "venue") return `Checked ${day}`;
  return s.source === "companies-house" ? `Registered ${day}` : `First seen ${day}`;
}

/** Why now, for a member to check before they write: the reason a message uses comes first. */
export function proofOf(lead: Pick<Lead, "signals" | "roles" | "newestAd">, now = Date.now()): Proof[] {
  const first = reasonOf(lead, now).signal;
  return [...(lead.signals ?? [])]
    .sort((a, b) => Number(b === first) - Number(a === first) || (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
    .map((s) => ({
      key: `${s.source}:${s.ref}`,
      kind: KIND[s.kind] ?? "Listing",
      title: s.title.replace(/\s+/g, " ").trim().slice(0, 120),
      source: sourceName(s.source),
      when: whenOf(s, now),
      ...(s.url ? { url: s.url } : {}),
      old: s.kind === "hiring" && good(s.at) && now - Date.parse(s.at) > FRESH_AD_DAYS * DAY,
    }));
}
