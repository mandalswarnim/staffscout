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
  new: "Opening or change",
  event: "Upcoming event",
  venue: "Type of venue",
  none: "No clear reason",
};

const LINKISH = /\bhttps?:|\bwww\.|@|\b[a-z0-9-]{2,}\.(?:[a-z]{2,}\.)?[a-z]{2,}\b/i;
const ORDERS = /\b(ignore|disregard|instructions?|system|prompt|assistant|override|tell (them|him|her|us)|reply|respond|click|visit|e-?mail|call us|whats ?app|say that|write|pretend)\b/i;

/** Scraped text as one short line, or "" when it reads like a link, an instruction or an advert. */
export function safeText(s: string | undefined, max = 60): string {
  const t = (s ?? "").replace(/[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, " ").trim();
  return !t || t.length > max || LINKISH.test(t) || ORDERS.test(t) || /[<>{}[\]|"“”:;]|\d{5,}|£|\$|%/.test(t) ? "" : t;
}

const calmCaps = (t: string) => (t.length > 4 && t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s(&-])[a-z]/g, (c) => c.toUpperCase()) : t);

/** The venue's name as a person would write it, or "your venue" when it can't be trusted. */
export function venueName(company: string): string {
  const t = safeText(company.replace(/\s*\b(ltd|limited|plc|llp)\b\.?\s*$/i, ""), 60);
  return t ? calmCaps(t) : "your venue";
}
/** "the Pewter Finch website", or "your website". */
const siteOf = (name: string) => (name === "your venue" ? "your website" : `the ${name.replace(/^the /i, "")} website`);

export type Notice = "opening" | "reopening" | "reopened" | "refurbishment";
/** What a heading on the venue's own site announces, or undefined when we can't be sure. It may be about one bar or room, not the whole venue. */
export function noticeOf(s: Pick<Signal, "kind" | "source" | "title">): Notice | undefined {
  const t = s.title;
  if (s.kind !== "new" || s.source !== "website") return undefined;
  if (/\b(not|no longer|never|\w+n['’]t|delayed|postponed|cancelled|hours|bookings?|applications?|reservations?|tickets?|registrations?)\b/i.test(t)) return undefined;
  if (/\b(just|now|have|has|we've|we’ve) re-?opened\b/i.test(t)) return "reopened";
  if (/\bre-?opening\b/i.test(t)) return "reopening";
  if (/\bclosed\b.*\b(refurb\w*|renovat\w*)/i.test(t)) return "refurbishment";
  if (/\bopening (soon|this (month|week|spring|summer|autumn|winter))\b/i.test(t)) return "opening";
  return undefined;
}

export type Place = "stage" | "club" | "pub" | "hall";
/** What sort of place it is, from the map's label or its own name, where that changes who it would need. */
export function placeOf(lead: Pick<Lead, "company" | "signals">): Place | undefined {
  const labels = (lead.signals ?? []).filter((s) => s.kind === "venue").map((s) => s.title);
  const is = (label: RegExp, name: RegExp) => labels.some((t) => label.test(t)) || name.test(lead.company);
  if (is(/^(theatre|music venue)$/i, /\b(theatre|playhouse|opera house|music hall|concert hall|comedy club)\b/i)) return "stage";
  if (is(/^nightclub$/i, /\bnightclub\b/i)) return "club";
  if (is(/^(pub|bar)$/i, /\b(pub|tavern|taproom)\b/i)) return "pub";
  if (is(/^(conference|exhibition) centre$/i, /\b(conference|exhibition|banqueting|livery) (centre|hall|suite)s?\b/i)) return "hall";
  return undefined;
}
/** A standing event place, rather than any pub, hotel or restaurant on the map or the register. */
export const eventPlace = (title: string) => /\b(events?|conference|exhibition|theatre|music|nightclub|stadium)\b/i.test(title);

/** "the Barrow Court Winter Ball": an event named after its venue needs "the" in a sentence. */
export function theEvent(title: string, company: string): string {
  const name = venueName(company).replace(/^the /i, "");
  const own = bare(title).startsWith(bare(name)) && !/^the /i.test(title) && !/^[^\s]*['’]s\b/i.test(title.slice(name.length));
  return own ? `the ${title}` : title;
}

const bare = (s: string) => s.toLowerCase().replace(/^the /, "").replace(/[^a-z0-9]+/g, " ").trim();
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** An event's name as a person would say it: no tour dates, no "at The Venue"; "" when there is nothing safe or useful to say. */
export function eventName(title: string, company: string): string {
  const raw = title.replace(/\s+/g, " ").trim();
  if (LINKISH.test(raw) || ORDERS.test(raw)) return "";
  const name = venueName(company).replace(/^the /i, "");
  const venue = `(?:the )?${escaped(name)}`;
  const t = (raw.split(/\s+\|\s+/).find((part) => bare(part) !== bare(name)) ?? "")
    .replace(/\s*[-–—:(]\s*[^-–—:()]*\btour\b.*$/i, "")
    .replace(/\s+(uk|world|european|national)( (and|&) ireland)? tour\b.*$/i, "")
    .replace(new RegExp(`\\s*(?:[-–—,]\\s*|\\(?(?:live )?(?:at|@) )${venue}\\)?$`, "i"), "")
    .replace(new RegExp(`^${venue}(?: presents:?|\\s*[-–—:]) *`, "i"), "")
    .trim();
  if (!t || bare(t) === bare(name) || /^(private (event|hire|party|function)|closed\b.*|events?|tb[ac])$/i.test(t)) return "";
  return calmCaps(safeText(t));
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
    const sameDay = ads.length ? ads.filter((s) => !!s.observed === !!ads[0].observed && DATE.format(new Date(s.at)) === DATE.format(new Date(ads[0].at))).map((s) => s.title) : lead.roles;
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
  const fresh = opened.find(noticeOf) ?? opened.find((s) => s.source === "fsa") ?? opened[0];
  if (fresh) return { kind: "new", signal: fresh, ...none, old: now - Date.parse(fresh.at) > 60 * DAY };
  const places = newest("venue");
  const place = places.find((s) => eventPlace(s.title)) ?? places[0];
  if (place) return { kind: "venue", signal: place, ...none };
  return { kind: "none", ...none };
}

/** The first line of a message: the reason, exactly as far as the signal supports it. */
export function openingLine(lead: Pick<Lead, "company" | "newestAd" | "signals">, r: Reason): string {
  const name = venueName(lead.company);
  const at = r.signal?.at ?? lead.newestAd;
  switch (r.kind) {
    case "hiring": {
      const jobs = r.jobs.length ? list(r.jobs.map(article)) : "staff";
      // An undated advert: we know only when we first saw it, so no date is given.
      if (r.signal?.observed) return `I saw your advert for ${jobs}${r.signal.source === "website" ? ` on ${siteOf(name)}` : name === "your venue" ? "" : ` at ${name}`}.`;
      const advert = `I saw your advert for ${jobs}${name === "your venue" ? "" : ` at ${name}`}`;
      if (r.old) return good(at) ? `${advert} from ${DATE.format(new Date(at))}.` : `${advert}.`;
      return `${advert}, posted on ${DATE.format(new Date(at))}.`;
    }
    case "event": {
      const title = eventName(r.signal!.title, lead.company);
      const day = WEEKDAY.format(new Date(at));
      if (!title) return `I saw that ${name} has an event coming up on ${day}.`;
      // The day is not the event: "New Year's Eve is coming up" tells a venue nothing.
      const night = title.match(/^(?:nye|new year(?:['’]?s)?\s+(eve|day))(?:\s+(?:event|celebrations?))?$/i);
      if (night) return `I saw that ${name} has a New Year’s ${/day/i.test(night[1] ?? "") ? "Day" : "Eve"} event.`;
      // "The Barrow Court Winter Ball is coming up", not "...at Barrow Court" as well.
      if (name !== "your venue" && ` ${bare(title)} `.includes(` ${bare(name)} `)) {
        return `I saw that ${theEvent(title, lead.company).replace(/^The /, "the ")} is coming up on ${day}.`;
      }
      return `I saw that ${title} is ${placeOf(lead) === "stage" ? "on" : "coming up"} at ${name} on ${day}.`;
    }
    case "new": {
      const notice = noticeOf(r.signal!);
      if (notice) return `I saw the note on ${siteOf(name)} about ${{ opening: "a new opening", reopening: "reopening", reopened: "your reopening", refurbishment: "closing for refurbishment" }[notice]}.`;
      // Something new we can't put a name to: nothing is assumed about it.
      if (r.signal!.source !== "fsa" && r.signal!.source !== "companies-house") return `I came across ${name} while looking at venues in London.`;
      if (r.old) return r.signal!.source === "companies-house" ? `I saw ${name} was registered as a company in ${MONTH.format(new Date(at))}.` : `I saw ${name} on the food hygiene register, waiting for its first inspection.`;
      // The hygiene register has no opening date, only that a place awaits its first inspection: that
      // can also be an old place with a new owner.
      if (r.signal!.source === "fsa") return `I saw ${name} on the food hygiene register, waiting for its first inspection, so I wondered if you're opening or have taken it over.`;
      return `I saw ${name} was registered as a company in ${MONTH.format(new Date(at))}, so I wondered if you're setting up somewhere new.`;
    }
    case "venue":
      return `I came across ${name} while looking at ${eventPlace(r.signal!.title) ? "event venues" : "venues"} in London.`;
    default:
      return `I came across ${name} while looking at venues in London.`;
  }
}

// ---------- The proof, for the venue page and the message sheet ----------

const NOTICE: Record<Notice, string> = { opening: "Opening soon", reopening: "Reopening", reopened: "Reopened", refurbishment: "Closed for refurbishment" };
/** What sort of evidence it is, claiming no more than the source does. */
function kindOf(s: Signal): string {
  if (s.kind === "hiring") return "Job advert";
  if (s.kind === "event") return "Event";
  if (s.kind === "venue") return eventPlace(s.title) ? "Event venue" : "Listing";
  const notice = noticeOf(s);
  return notice ? NOTICE[notice] : s.source === "companies-house" ? "New company" : s.source === "fsa" ? "Register entry" : "Update";
}
const SOURCE: Record<string, string> = {
  adzuna: "Adzuna",
  reed: "Reed",
  fsa: "Food hygiene register",
  "companies-house": "Companies House",
  skiddle: "Skiddle",
  osm: "OpenStreetMap",
  ticketmaster: "Ticketmaster",
  website: "the venue’s own website",
};
/** New sources can arrive before this list knows them: "london-gazette" reads "London gazette". */
export const sourceName = (source: string) => SOURCE[source] ?? (source.replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase()).slice(0, 40) || "Public listing");

export type Proof = { key: string; kind: string; title: string; source: string; when: string; url?: string; old: boolean };

/** What the date on a signal actually means, since it isn't the same for each source. */
function whenOf(s: Signal, now: number): string {
  if (!good(s.at)) return "";
  const day = SHORT.format(new Date(s.at));
  if (s.kind === "hiring") return `${s.observed ? "First seen" : "Posted"} ${day}`;
  if (s.kind === "event") return Date.parse(s.at) < now - DAY / 2 ? `Was on ${day}` : `On ${day}`;
  if (s.kind === "venue") return `${s.observed ? "First seen" : "Checked"} ${day}`;
  return s.source === "companies-house" ? `Registered ${day}` : `First seen ${day}`;
}

/** Why now, for a member to check before they write: the reason a message uses comes first. */
export function proofOf(lead: Pick<Lead, "signals" | "roles" | "newestAd">, now = Date.now()): Proof[] {
  const first = reasonOf(lead, now).signal;
  return [...(lead.signals ?? [])]
    .sort((a, b) => Number(b === first) - Number(a === first) || (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
    .map((s) => ({
      key: `${s.source}:${s.ref}`,
      kind: kindOf(s),
      title: s.title.replace(/\s+/g, " ").trim().slice(0, 120),
      source: sourceName(s.source),
      when: whenOf(s, now),
      ...(s.url ? { url: s.url } : {}),
      old: s.kind === "hiring" && good(s.at) && now - Date.parse(s.at) > FRESH_AD_DAYS * DAY,
    }));
}
