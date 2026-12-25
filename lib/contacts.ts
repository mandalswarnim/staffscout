import { safeUrl, venueFetch } from "./venue-fetch.ts";
export { safeUrl };
import type { Contact, Person, Signal } from "./types.ts";
import { cleanPostcode } from "./geo.ts";
import { ROLES, roleOrder } from "./people.ts";
import { normaliseRole } from "./jobs.ts";
import { agencySite, companyNumberIn, EVENT_STAFFING } from "./rivals.ts";

// Finds a venue's website, then reads its own pages for an email, phone and the people who run it.
// No search API: the domain is guessed from the name and accepted only if the site names the venue.
// Results are shown as "please check". Emails are only ever on the venue's own domain.

// Mailboxes ranked for offering staff: people who hire, then whoever runs the place, then this
// venue's own inbox, then the general one. Bookings come late; legal and accounts last.
const MAILBOX_RANKS: RegExp[] = [
  /^(hr|humanresources|recruit\w*|careers?|jobs?|people|talent|vacanc\w*|workwithus|joinus|join)$/,
  /^(gm|generalmanager|manager|operations|ops|director|owner|management)$/,
  /^(events?|privatehire|privatedining|functions|groups|sales)$/,
  /^(info|hello|hi|enquiries|enquiry|contact|contactus|mail|office|admin|team|general)$/,
  /^(reservations?|bookings?|book|reception|frontdesk|frontoffice|guestservices|guest|welcome|stay|table)$/,
];
const LAST =
  /^(press|pr|media|marketing|communications|comms|partnerships|partners|affiliates|privacy|dpo|gdpr|dataprotection|legal|compliance|accounts?|finance|invoices?|billing|payments?|complaints|feedback|giftcards?|vouchers?|investors?|ir|investorrelations|loyalty|rewards|club|membership|members|advantageclub|jet|shop|store|orders|web|webfactory|digital|it|helpdesk|techsupport|website)$/;
// An inbox for another city ("events.rome@", "hrsystemsupport.usa@") belongs to a different venue.
const ELSEWHERE =
  /^(rome|roma|paris|milan|amsterdam|berlin|munich|vienna|madrid|barcelona|lisbon|dublin|brussels|zurich|geneva|dubai|doha|riyadh|newyork|nyc|ny|usa|us|la|chicago|miami|toronto|sydney|melbourne|singapore|hongkong|hk|tokyo|delhi|mumbai|manchester|edinburgh|glasgow|birmingham|liverpool|bristol|leeds|oxford|cambridge|brighton|bath|cardiff|belfast|newcastle|nottingham|sheffield|york)$/;
const NEVER = /^(no-?reply|do-?not-?reply|postmaster|abuse|webmaster|mailer-daemon|example|test|you|your|name|email|user|someone)$/;
const FREEMAIL = /^(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|aol|btinternet|sky|virginmedia|proton|pm|gmx|mail|msn|fastmail|protonmail)\./;

// Roles worth asking for when offering staff, in order of preference: lib/people.ts.
const ROLE_RE = ROLES.map((r) => r.replace(/[&]/g, "(?:&|&amp;|and)").replace(/-/g, "[- ]?").replace(/ /g, "\\s+")).join("|");
// Capitalised words that are never part of a person's name: page furniture, job-ad words and the
// first words of longer titles ("Assistant" in "Jane Doe Assistant General Manager").
const STOP =
  "Our|The|Your|Meet|About|Contact|Contacts|Head|General|Private|Book|Menu|Team|London|Restaurant|Restaurants|Hotel|Hotels|Bar|Bars|Kitchen|Assistant|Deputy|Senior|Junior|Acting|Interim|Group|Executive|Sous|Full|Part|Time|Job|Jobs|Vacancy|Vacancies|Position|Role|Apply|Now|Required|Wanted|Needed|Salary|Email|Mail|Phone|Tel|Telephone|Mobile|Fax|Welcome|To|From|With|And|For|Of|In|At|On|By|Events|Event|Sales|Reservations|Department|Office|Hours|Opening|Find|Us|Get|Touch|Careers|Join|Address|Directions|Faq|Faqs|Home|News|Press|Spa|Rooms|Room|Dining|Manager|Managers|Director|Chef|Talent|Acquisition|Recruitment|Recruiter|Operations|Culture|Human|Resources|Owner|Founder|Hr|Drinks|Lounge|Terrace|Gallery|Gift|Vouchers|Offers|Toll|Free|Us|Uk|Ltd|Limited|Responsibilities|Benefits|Location|Employee|Employees|Engagement|Strategy|Strategies|Learning|Development|Training|Partner|Partners|Business|Services|Solutions|Global|Regional|Area|Brand|Marketing|Finance|Legal|Guest|Guests|Experience|Relations|Communications|Wellbeing|Programme|Program|Graduate|Apprentice|Apprenticeships|Opportunities|Award|Awards|Winning|Best|New|Opening|Openings|Managing|Chief|Head";
const NOT_A_NAME = new RegExp(`^(${STOP})$`);
const WORD = `(?!(?:${STOP})\\b)[A-Z][a-z'’]{1,20}(?:-[A-Z]?[a-z'’]{1,20})?`;
const NAME = `(${WORD}(?: ${WORD}){1,2})`;
// Written out: "Maria Rossi, General Manager", "Maria Rossi is our General Manager", "General Manager: Maria Rossi".
const NAME_THEN_ROLE = new RegExp(`${NAME}\\s*(?:[,|–—-]|\\bis\\b(?: our| the)?)\\s*(${ROLE_RE})\\b`, "g");
const ROLE_THEN_NAME = new RegExp(`\\b(${ROLE_RE})\\s*[:|–—-]\\s*${NAME}\\b`, "g");
// Side by side on cards and contact lists: "Jane Doe Assistant General Manager", "General Manager Alex Morgan".
const NAME_ROLE = new RegExp(`${NAME}\\s+(${ROLE_RE})\\b`, "g");
const ROLE_NAME = new RegExp(`\\b(${ROLE_RE})\\s+${NAME}\\b`, "g");
// A name followed by its own role belongs to that role, not to the one before it.
const ROLE_NEXT = new RegExp(`^\\s*(?:[,|–—-]|\\bis\\b(?: our| the)?)?\\s*(?:${ROLE_RE})\\b`);

/** The page's text with one line per block (heading, paragraph, list item), so names don't run together. */
const blockText = (html: string) =>
  html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/?(p|div|h[1-6]|li|ul|ol|br|tr|td|th|dt|dd|dl|section|article|header|footer|address|table|figure|figcaption|blockquote|nav|main|aside)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t\f\r]+/g, " ")
    .replace(/ ?\n[\s]*/g, "\n");

const clean = (s: string) => s.replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

// Words that describe a venue rather than name it, and London areas added to a branch's name.
const GENERIC = /\b(the|restaurants?|hotels?|bars?|kitchens?|cafes?|group|collection|company|co|and|ltd|limited|plc|llp|uk|london)\b/g;
const AREA_SUFFIX =
  /\s+(victoria|soho|mayfair|shoreditch|covent garden|kensington|south kensington|chelsea|marylebone|westminster|knightsbridge|city|canary wharf|camden|islington|hackney|southbank|south bank|kings cross|st pauls|bloomsbury|fitzrovia|holborn|clerkenwell|paddington|piccadilly|battersea|greenwich|richmond|hammersmith|fulham|notting hill|london bridge|borough|bankside|heathrow|gatwick|city of london|west end)$/;

/**
 * The ways a venue's name may appear in its domain and page titles, best first:
 * "The Sanderson by Morgans Original" → "the sanderson by morgans original", "the sanderson", "sanderson".
 */
export function nameForms(company: string): string[] {
  const base = clean(
    company
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/['’]/g, "")
      .replace(/\bt\/a\b.*$/, ""),
  );
  const full = clean(base.replace(/\b(ltd|limited|plc|llp)\b/g, ""));
  const short = clean(full.replace(/\b(group|uk)\b/g, ""));
  const brand = clean(short.replace(/\s+(by|at|from|part of)\s+.*$/, "")); // "The Sanderson by Morgans"
  const local = clean(brand.replace(AREA_SUFFIX, "")); // "The Clermont Victoria"
  const core = clean(local.replace(GENERIC, " ")); // "Gaucho Restaurants", "Hotel Cafe Royal"
  return [...new Set([short, full, brand, local, core])].filter((n) => n.replace(/\s/g, "").length >= 4);
}

/** Likely domains for a venue, best first. "ETM Group" keeps "group" when the rest is too short. */
export function domainGuesses(company: string, deep = false): string[] {
  const forms = nameForms(company)
    .flatMap((n) => {
      const joined = n.replace(/\s+/g, "");
      const out = [joined, n.replace(/\s+/g, "-"), joined.replace(/^the/, "")];
      if (deep) out.push(`${joined}london`, `${joined.replace(/^the/, "")}london`, joined.replace(/london$/, ""));
      return out;
    })
    .filter((f) => f.length >= 4);
  const tlds = deep ? ["co.uk", "com", "london", "uk", "co"] : ["co.uk", "com"];
  return [...new Set(forms)].flatMap((f) => tlds.map((t) => `${f}.${t}`)).slice(0, deep ? 60 : 12);
}

/** A UK phone number as written, or undefined: placeholders and foreign numbers are dropped. */
export function ukPhone(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let s: string;
  try {
    s = decodeURIComponent(raw).trim();
  } catch {
    s = raw.trim();
  }
  let n = s.replace(/[^\d+]/g, "");
  if (n.startsWith("+44")) n = "0" + n.slice(3);
  else if (n.startsWith("0044")) n = "0" + n.slice(4);
  n = n.replace(/^00/, "0"); // "+44 (0)20 ..."
  if (!/^0[12378]\d{8,9}$/.test(n) || /^0\d(\d)\1{6,}/.test(n)) return undefined;
  return s;
}

const LONDON_POSTCODE = /\b(?:EC|WC|E|N|NW|SE|SW|W)\d{1,2}[A-Z]? ?\d[A-Z]{2}\b/g;
const UK_POSTCODE = /\b[A-Z]{1,2}\d{1,2}[A-Z]? ?\d[A-Z]{2}\b/g;
const LONDON_PHONE = /(?:\+44 ?\(?0?\)? ?|\b0)20[ -]?[378]\d{3}[ -]?\d{4}\b/g;
const OTHER_PHONE = /(?:\+44 ?\(?0?\)? ?|\b0)1\d{2,4}[ -]?\d{5,6}\b/g;

// "+91 11 ...", "+1 404 ..." and North American "(404) 555-0100" or "404-555-0100" (UK numbers use spaces).
const FOREIGN_PHONE = /\+(?!44)\d{1,3}[ (]*\d[\d ()-]{6,}|\(\d{3}\) ?\d{3}-\d{4}\b|\b\d{3}[.-]\d{3}[.-]\d{4}\b/g;

/** A business with many sites, whose head office may be outside London (BaxterStorey UK, Gaucho Restaurants). */
export const multiSite = (company: string) =>
  /\b(group|uk|plc|catering|caterers|restaurants|hotels|dining|services|express|foods?|hospitality|collection|brands|holdings)\b/i.test(company);

/**
 * Do the pages fit a London venue? A single venue must show a London postcode or 020 number that
 * outweighs other places: The Imperial in Llandudno mentions London Euston, but its postcode is LL30.
 * A many-site business (head office anywhere in the UK) only must not look foreign (The Claridges, Delhi).
 */
export function inLondon(text: string, manySites = false): boolean {
  const count = (re: RegExp) => (text.match(re) ?? []).length;
  const london = count(LONDON_POSTCODE) + count(LONDON_PHONE);
  const elsewhere = count(UK_POSTCODE) - count(LONDON_POSTCODE) + count(OTHER_PHONE);
  // A single venue shows its own address or number; generic names otherwise match strangers' sites.
  if (!manySites) return london > 0 && london >= elsewhere;
  if (london) return true;
  return count(FOREIGN_PHONE) === 0;
}

/**
 * A page with no place clues at all: no postcode, no UK or foreign phone number. Only accepted
 * for a site whose domain is the venue's own name (troxy.co.uk shows just hello@troxy.co.uk).
 */
export function placeless(text: string): boolean {
  return [LONDON_POSTCODE, UK_POSTCODE, LONDON_PHONE, OTHER_PHONE, FOREIGN_PHONE].every((re) => !(text.match(re) ?? []).length);
}

/** Is the domain the venue's own name? troxy.co.uk, rules.co.uk, alexandrapalace.com, baolondon.com. */
export function domainNamed(host: string, company: string): boolean {
  const root = domainRoot(host);
  // Short names ("Bao") have no name forms, so the plain name is tried too.
  const forms = [...nameForms(company).map(squash), squash(company.replace(/^the\s+/i, ""))].filter((f) => f.length >= 3);
  return forms.some((f) => root === f || root === `the${f}` || new RegExp(`^(the)?${f}(london|ldn|uk|restaurants?|hotels?|bars?|club|venue)$`).test(root));
}

/** "firmdalehotels" for www.firmdalehotels.com, "firmdale" for events.firmdale.co.uk. */
function domainRoot(host: string): string {
  const h = host.toLowerCase().replace(/^www\./, "").replace(/\.(co|org|ltd|plc|me|net|ac)\.uk$/, "").replace(/\.[a-z]+$/, "");
  return (h.split(".").pop() ?? "").replace(/-/g, "");
}

/** May this address be the venue's? Its own domain or its group's (soho@firmdale.com on firmdalehotels.com). */
export function venueEmail(email: string, siteHost: string, wanted = ""): boolean {
  const [local, domain] = email.split("@");
  if (!local || !domain || NEVER.test(local.replace(/[._-]/g, "")) || /\.(png|jpe?g|gif|webp|svg|css|js)$/.test(domain)) return false;
  // Never free mailboxes: one may be a sole trader's personal address (see app/privacy).
  if (FREEMAIL.test(domain)) return false;
  const er = domainRoot(domain);
  const sr = domainRoot(siteHost);
  if (er === sr) return true;
  if (Math.min(er.length, sr.length) >= 5 && (er.includes(sr) || sr.includes(er))) return true;
  return wanted.length >= 5 && er.includes(wanted);
}

const GENERIC_WORDS = /^(the|and|hotel|hotels|restaurant|restaurants|group|limited|ltd|bar|kitchen|cafe|club|house|rooms)$/;

/** Ranks from here on (press, legal, investors, another city) are never used for a pitch. */
export const UNUSABLE = 8;

/** Lower is better. Hiring inboxes first, then a named manager, then the venue's own inbox. */
export function rankEmail(email: string, venue = "", people: Person[] = []): number {
  const local = email.split("@")[0];
  const flat = local.replace(/[._+-]/g, "");
  const tokens = local.split(/[._+-]/);
  const is = (re: RegExp) => re.test(flat) || tokens.some((t) => re.test(t));
  if (tokens.some((t) => ELSEWHERE.test(t))) return 9;
  if (is(MAILBOX_RANKS[0])) return 0;
  const named = people.some((p) => p.email?.toLowerCase() === email.toLowerCase() || addressOf(email, p.name));
  if (named) return 1;
  if (is(MAILBOX_RANKS[1])) return 2;
  const words = clean(venue.toLowerCase()).split(" ").filter((w) => w.length >= 4 && !GENERIC_WORDS.test(w));
  if (words.some((w) => flat.includes(w))) return 3; // soho@firmdale.com for The Soho Hotel
  for (let i = 2; i < MAILBOX_RANKS.length; i++) if (is(MAILBOX_RANKS[i])) return i + 2;
  return is(LAST) ? 8 : 7;
}

// Cloudflare hides emails as a hex string XOR'd with its first byte.
export function decodeCfEmail(hex: string): string {
  const key = parseInt(hex.slice(0, 2), 16);
  let out = "";
  for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  return out;
}

const textOf = (html: string) =>
  html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

/** schema.org data many venue sites carry: telephone, email, and people. */
function jsonLd(html: string): any[] {
  const out: any[] = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const v = JSON.parse(m[1].trim());
      const walk = (x: any) => {
        if (Array.isArray(x)) x.forEach(walk);
        else if (x && typeof x === "object") {
          out.push(x);
          Object.values(x).forEach(walk);
        }
      };
      walk(v);
    } catch {
      // Broken JSON-LD is common; skip it.
    }
  }
  return out;
}

export type Job = { observed?: boolean; title: string; at: string; url: string };
/**
 * Open jobs a venue lists on its own page, from the schema.org JobPosting data it publishes there for
 * search engines. Only roles an agency can fill, in London when the page says where, and still open.
 */
export function jobsIn(html: string, pageUrl: string, now = Date.now()): Job[] {
  const out = new Map<string, Job>();
  for (const x of jsonLd(html)) {
    if (![x["@type"]].flat().includes("JobPosting") || typeof x.title !== "string") continue;
    const title = textOf(x.title).trim().slice(0, 80);
    const role = normaliseRole(title);
    if (!role || role === "any") continue;
    if (x.validThrough && !(Date.parse(x.validThrough) >= now)) continue;
    const posted = x.datePosted == null ? now : Date.parse(x.datePosted);
    if (!Number.isFinite(posted) || posted > now + 864e5 || now - posted > 30 * 864e5) continue;
    const where = JSON.stringify(x.jobLocation ?? "");
    if (/address/i.test(where) && !/london/i.test(where) && !where.match(LONDON_POSTCODE)) continue;
    out.set(title.toLowerCase(), { title, ...(x.datePosted == null ? { observed: true } : {}), at: new Date(posted).toISOString(), url: pageUrl });
  }
  // Explicit vacancies without JobPosting markup. Avoid speculative CV invitations.
  if (/career|jobs|vacanc|join-us|work-with-us/i.test(pageUrl)) {
    const posted = jsonLd(html).find(x => /Article|BlogPosting/.test(x["@type"]))?.datePublished;
    const time = posted ? Date.parse(posted) : now;
    if (time <= now && time >= now - 30 * 864e5) {
      for (const line of blockText(html).split("\n")) {
        const m = line.trim().match(/^(?:we(?:'re|’re| are) (?:currently )?(?:hiring|recruiting|looking for)|now hiring|vacancy)\s*[:–-]?\s*(?:an? )?((?:sous |head |commis |pastry )?chef(?: de partie)?s?|kitchen porters?|bar staff|bartenders?|waiting staff|waiters?|housekeepers?|room attendants?|door supervisors?)\s*[!.]?$/i);
        if (!m || out.has(m[1].toLowerCase())) continue;
        const title = m[1][0].toUpperCase() + m[1].slice(1);
        out.set(title.toLowerCase(), { title, at: new Date(time).toISOString(), url: pageUrl, observed: !posted });
      }
    }
  }
  return [...out.values()].slice(0, 10);
}

/** Dated local events and explicit opening announcements. */
export function announcementsIn(html: string, url: string, now = Date.now(), postcode?: string): Signal[] {
  const out = new Map<string, Signal>();
  const data = jsonLd(html);
  for (const item of data) {
    if (![item["@type"]].flat().some(t => /Event$/.test(t)) || typeof item.name !== "string" ||
        /cancelled|postponed|movedonline/i.test(item.eventStatus) || !item.startDate) continue;
    const time = Date.parse(item.startDate);
    if (!(time >= Date.parse(new Date(now).toISOString().slice(0, 10)) && time <= now + 31 * 864e5)) continue;
    if (item.endDate && Date.parse(item.endDate) < now) continue;
    const address = item.location?.address;
    if (postcode && address?.postalCode && cleanPostcode(String(address.postalCode)) !== postcode) continue;
    if (address?.addressLocality && !/london/i.test(JSON.stringify(address)) && !LONDON_POSTCODE.test(JSON.stringify(address))) continue;
    const title = textOf(item.name).trim().slice(0, 100);
    if (!title) continue;
    const at = new Date(time).toISOString();
    const ref = at + title.toLowerCase();
    out.set(ref, { source: "website", kind: "event", title, ref, at, url });
  }
  for (const m of html.matchAll(/<h[1-3]\b[^>]*>([\s\S]{1,250}?)<\/h[1-3]>/gi)) {
    const title = textOf(m[1]).trim();
    if (!/\b(opening soon|opening this month|reopening soon|just reopened|closed for refurbishment)\b/i.test(title) ||
        /hours|bookings|applications|reservations|tickets|\b20\d\d\b/i.test(title)) continue;
    const ref = "opening:" + title.toLowerCase();
    const date = data.find(x => /Article|BlogPosting/.test(x["@type"]))?.datePublished;
    const time = date ? Date.parse(date) : now;
    if (time <= now && time >= now - 120 * 864e5)
      out.set(ref, { source: "website", kind: "new", title, ref, at: new Date(time).toISOString(), url });
  }
  return [...out.values()].slice(0, 8);
}

/** Every address written on the pages: plain, Cloudflare-hidden, "[at] [dot]" and schema.org. */
export function emailsIn(html: string, ld = jsonLd(html)): string[] {
  const raw = [
    // Bounded lengths keep this linear: long base64 blobs in a page would otherwise take minutes.
    ...[...html.matchAll(/(?<![a-z0-9._+-])[a-z0-9._+-]{1,64}@[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){1,4}/gi)].map((m) => m[0]),
    ...[...html.matchAll(/data-cfemail=["']([0-9a-f]+)["']/gi)].map((m) => decodeCfEmail(m[1])),
    ...[...html.matchAll(/\/cdn-cgi\/l\/email-protection#([0-9a-f]+)/gi)].map((m) => decodeCfEmail(m[1])),
    // "info [at] venue [dot] co [dot] uk"
    ...[...textOf(html).matchAll(/(?<![a-z0-9._+-])([a-z0-9._+-]{1,64}) ?[[(] ?at ?[\])] ?([a-z0-9-]{1,63}(?: ?[[(] ?dot ?[\])] ?[a-z0-9-]{1,63}){1,4})/gi)].map(
      (m) => `${m[1]}@${m[2].replace(/ ?[[(] ?dot ?[\])] ?/gi, ".")}`,
    ),
    ...ld.map((x) => x.email).filter((e) => typeof e === "string").map((e: string) => e.replace(/^mailto:/i, "")),
  ];
  return [...new Set(raw.map((e) => e.toLowerCase().trim().replace(/^(?:%20|u003e)+/, "").replace(/\.$/, "")))];
}

/** UK phone numbers on the pages, London (020) first. */
function phonesIn(html: string, ld: any[]): string[] {
  const text = textOf(html);
  const all = [
    ...[...html.matchAll(/href=["']tel:([+\d\s().%-]{9,})["']/gi)].map((m) => m[1]),
    ...ld.map((x) => x.telephone).filter((t) => typeof t === "string"),
    ...[...text.matchAll(/(?:\+44 ?\(0\) ?|\+44 ?|\b0)20[ -]?[378]\d{3}[ -]?\d{4}\b/g)].map((m) => m[0]),
  ]
    .map(ukPhone)
    .filter((p): p is string => !!p);
  const london = (p: string) => /^(?:\+44 ?\(?0?\)? ?|0)20/.test(p.replace(/[^\d+() ]/g, "")) ? 0 : 1;
  return [...new Set(all)].sort((a, b) => london(a) - london(b));
}

/**
 * The venue's own street address from its pages: schema.org data first, else the London postcode
 * written most often (a venue's contact page repeats its own), with the street before it.
 */
export function addressIn(html: string, ld = jsonLd(html)): { postcode: string; street?: string } | undefined {
  for (const x of ld) {
    const a = x.address;
    const pc = typeof a === "object" && a ? cleanPostcode(String(a.postalCode ?? "")) : typeof a === "string" ? cleanPostcode(a) : undefined;
    if (pc && new RegExp(`^${LONDON_POSTCODE.source}$`).test(pc)) {
      const street = typeof a === "object" && typeof a.streetAddress === "string" ? a.streetAddress.replace(/\s+/g, " ").trim().slice(0, 100) : undefined;
      return { postcode: pc, ...(street ? { street } : {}) };
    }
  }
  const text = textOf(html);
  const counts = new Map<string, number>();
  for (const m of text.matchAll(LONDON_POSTCODE)) {
    const pc = cleanPostcode(m[0]);
    if (pc) counts.set(pc, (counts.get(pc) ?? 0) + 1);
  }
  const best = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!best) return undefined;
  const [out, inn] = best.split(" ");
  // "4 Richmond Mews, London, W1D 3DH" or "211 Stockwell Rd Brixton London SW9 9SL"
  // A house number of 1-3 digits that isn't the end of a phone number or a year ("020 7321 3050 Whitehall Place").
  const before = text.match(new RegExp(`(?<![\\d+()-] ?)\\b(\\d{1,3}[A-Za-z]?(?:-\\d{1,3})?,? [A-Z][^,|<>:@\\[\\]]{2,50}?)(?:,? (?:London|Greater London|United Kingdom|UK))*,? ${out} ?${inn}\\b`));
  const street = before?.[1].trim().replace(/,$/, "");
  return { postcode: best, ...(street ? { street } : {}) };
}

/** Does this address look like it belongs to this person? alexmorgan@, alex.morgan@, amorgan@, alex@. */
export function addressOf(email: string, name: string): boolean {
  const local = email.split("@")[0].toLowerCase();
  const flat = local.replace(/[._+-]/g, "");
  const parts = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z ]/g, "").split(" ").filter(Boolean);
  const [first, last] = [parts[0] ?? "", parts.at(-1) ?? ""];
  if (first.length < 2 || !last) return false;
  const tokens = local.split(/[._+-]/);
  return flat === first + last || flat === first[0] + last || flat === last + first || flat === first + last[0] || (tokens[0] === first && (!tokens[1] || tokens[1] === last));
}

// A role mailbox (jobs@, info@, reservations@), not one person's.
const ROLE_MAILBOX = (email: string) => {
  const local = email.split("@")[0];
  const flat = local.replace(/[._+-]/g, "");
  return MAILBOX_RANKS.some((re) => re.test(flat) || local.split(/[._+-]/).some((t) => re.test(t))) || LAST.test(flat);
};

/**
 * Gives each named person their own address: one that spells their name, or else the first
 * personal-looking address written just after their name ("General Manager Alex Morgan
 * E: alexmorgan@firmdale.com"). Role mailboxes are never given to a person.
 */
export function pairEmails(people: Person[], emails: string[], text: string): Person[] {
  const taken = new Set<string>();
  const lower = text.toLowerCase();
  const out = people.map((p) => {
    const own = emails.find((e) => !taken.has(e) && addressOf(e, p.name));
    if (own) {
      taken.add(own);
      return { ...p, email: own };
    }
    return p;
  });
  return out.map((p) => {
    if (p.email) return p;
    const at = text.indexOf(p.name);
    if (at < 0) return p;
    const after = lower.slice(at + p.name.length, at + p.name.length + 160);
    // The nearest address after the name, unless another person is named in between.
    const near = emails
      .filter((e) => !taken.has(e) && !ROLE_MAILBOX(e))
      .map((e) => ({ e, i: after.indexOf(e) }))
      .filter(({ i }) => i >= 0)
      .sort((a, b) => a.i - b.i)[0];
    if (!near || people.some((q) => q !== p && after.slice(0, near.i).includes(q.name.toLowerCase()))) return p;
    taken.add(near.e);
    return { ...p, email: near.e };
  });
}

export function extract(
  html: string,
  domain: string,
  venue = "",
): { email?: string; emails: string[]; phone?: string; people: Person[]; instagram?: string; linkedin?: string } {
  const ld = jsonLd(html);
  const wanted = squash(venue.replace(/\b(ltd|limited|plc|llp|group|uk)\b/gi, ""));
  const all = emailsIn(html, ld).filter((e) => venueEmail(e, domain, wanted));
  const people = pairEmails(peopleIn(html, ld), all, textOf(html));
  const emails = all
    // Only the venue's own addresses: third-party ones (web designers, agencies) are never emailed,
    // nor inboxes nobody hires from (investors, press, legal) or another city's.
    .filter((e) => rankEmail(e, venue, people) < UNUSABLE)
    .sort((a, b) => rankEmail(a, venue, people) - rankEmail(b, venue, people));
  const insta = html.match(/https?:\/\/(?:www\.)?instagram\.com\/([a-z0-9._]{2,30})\/?["'?]/i)?.[1];
  const linkedin = html.match(/https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/company\/([a-z0-9%_.-]{2,100})\/?["'?]/i)?.[1];
  return {
    email: emails[0],
    emails,
    phone: phonesIn(html, ld)[0],
    people,
    instagram: insta && !/^(p|explore|accounts|reel)$/.test(insta) ? `https://instagram.com/${insta}` : undefined,
    linkedin: linkedin ? `https://www.linkedin.com/company/${linkedin}` : undefined,
  };
}

/** Named managers on the venue's own pages, best role first, at most 4. */
export function peopleIn(html: string, ld = jsonLd(html)): Person[] {
  const found = new Map<string, string>();
  const add = (name: string, role: string) => {
    // "Maria Rossi Our" (the next heading's first word): keep the words before the stop word.
    const words = name.trim().split(/\s+/);
    const stop = words.findIndex((w) => NOT_A_NAME.test(w));
    name = (stop < 0 ? words : words.slice(0, stop)).join(" ");
    role = role.replace(/\s+/g, " ").replace(/&amp;/g, "&");
    // "Tobacco Dock's Managing Director": a possessive is the venue, not a person.
    if (/['’]s\b/i.test(name)) return;
    if (name.split(" ").length >= 2 && !found.has(name)) found.set(name, role.replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase()));
  };
  for (const x of ld) {
    if (x["@type"] === "Person" && typeof x.name === "string" && typeof x.jobTitle === "string") {
      const role = ROLES.find((r) => new RegExp(r.replace(/-/g, "[- ]?"), "i").test(x.jobTitle));
      if (role) add(x.name, role);
    }
  }
  const text = blockText(html);
  // Written-out pairs first, then side-by-side ones.
  for (const m of text.matchAll(NAME_THEN_ROLE)) add(m[1], m[2]);
  for (const m of text.matchAll(ROLE_THEN_NAME)) add(m[2], m[1]);
  for (const m of text.matchAll(NAME_ROLE)) add(m[1], m[2]);
  for (const m of text.matchAll(ROLE_NAME)) if (!ROLE_NEXT.test(text.slice(m.index! + m[0].length))) add(m[2], m[1]);
  return [...found]
    .sort((a, b) => roleOrder(a[1]) - roleOrder(b[1]))
    .slice(0, 4)
    .map(([name, role]) => ({ name, role, source: "venue website" }));
}

// Identify the crawler on every request.
const HEADERS = {
  "User-Agent": "StaffScout/1.0 (+https://staffscout.swarnimmandal.me/privacy)",
  Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-GB,en;q=0.9",
};

type Page = { html: string; url: string };

/**
 * Does the name exist? Asked over DNS-over-HTTPS: dozens of guessed domains looked up at once
 * would otherwise queue in Node's four DNS threads behind the slow ones, and all time out.
 * Unsure (the lookup itself failed) counts as yes, so the page is still tried.
 */
async function resolves(host: string, ms: number): Promise<boolean> {
  try {
    const res = await fetch(`https://cloudflare-dns.com/dns-query?${new URLSearchParams({ name: host, type: "A" })}`, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(Math.max(500, Math.min(ms, 3000))),
    });
    if (!res.ok) return true;
    const json = (await res.json()) as { Status: number; Answer?: unknown[] };
    return json.Status === 0 && !!json.Answer?.length;
  } catch {
    return true;
  }
}

// Mail servers per domain, kept for a day: one lookup covers every address on a group's domain.
const mailCache = new Map<string, { ok: boolean | undefined; at: number }>();

/**
 * Can this domain receive email at all? Asked over DNS-over-HTTPS (free, no key). False when the
 * domain doesn't exist, publishes a "null MX" (RFC 7505: no mail accepted), or has neither mail
 * servers nor an address to fall back to. A failed lookup cannot qualify an email.
 */
export async function acceptsMail(domain: string, ms = 3000): Promise<boolean | undefined> {
  const host = domain.toLowerCase().replace(/^www\./, "");
  const hit = mailCache.get(host);
  if (hit && Date.now() - hit.at < 864e5) return hit.ok;
  const ask = async (type: string) => {
    const res = await fetch(`https://cloudflare-dns.com/dns-query?${new URLSearchParams({ name: host, type })}`, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(Math.max(500, Math.min(ms, 3000))),
    });
    if (!res.ok) throw new Error(`dns ${res.status}`);
    return (await res.json()) as { Status: number; Answer?: { type?: number; data?: string }[] };
  };
  let ok: boolean | undefined;
  try {
    const mx = await ask("MX");
    if (mx.Status === 3) ok = false; // no such domain
    else if (mx.Status !== 0) ok = undefined;
    else {
      const servers = (mx.Answer ?? []).filter((a) => a.type === 15).map((a) => String(a.data ?? "").trim());
      if (servers.length) ok = !servers.every((d) => /^0\s+\.?$/.test(d));
      // No MX record: mail goes to the domain's own address, if it has one (RFC 5321).
      else ok = (await ask("A")).Answer?.some(a => a.type === 1) ?? false;
    }
  } catch {
    ok = undefined;
  }
  if (ok !== undefined) mailCache.set(host, { ok, at: Date.now() });
  return ok;
}

/** Every address, best first, whose domain can receive email (unknown answers are excluded). */
export async function allDeliverable(emails: string[], deadline: number): Promise<string[]> {
  const seen = new Map<string, boolean | undefined>();
  const out: string[] = [];
  for (const e of emails) {
    const domain = e.split("@")[1] ?? "";
    if (!seen.has(domain)) seen.set(domain, deadline - Date.now() < 500 ? undefined : await acceptsMail(domain, deadline - Date.now()));
    if (seen.get(domain) === true) out.push(e);
  }
  return out;
}

// ---------- Polite reading: robots.txt ----------
// A site's robots.txt is read once a day per host, and its rules for every crawler ("*") or for
// StaffScout are followed. A missing file is allowed, a failed request blocks the origin.
type Rule = { allow: boolean; path: string };
const robotsCache = new Map<string, { rules: Rule[]; sitemaps: string[]; at: number }>();

/** The rules that apply to StaffScout, from a robots.txt file. */
export function parseRobots(txt: string): { rules: Rule[]; sitemaps: string[] } {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  const sitemaps: string[] = [];
  let current: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const [key, value] = [m[1].toLowerCase(), m[2].trim()];
    if (key === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }
    if (key === "user-agent") {
      if (!current || !lastWasAgent) groups.push((current = { agents: [], rules: [] }));
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (current && (key === "allow" || key === "disallow") && value) current.rules.push({ allow: key === "allow", path: value });
  }
  const ours = groups.filter((g) => g.agents.some((a) => a.includes("staffscout")));
  const rules = (ours.length ? ours : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
  return { rules, sitemaps };
}

/**
 * Does a robots.txt path rule match? `*` is any run of characters and a final `$` ends the path.
 * Matched in linear-ish time without building a regular expression from the site's text, so a
 * hostile rule like "/*a*a*a*a*a*b" can't stall the nightly run.
 */
export function robotsMatch(rule: string, path: string): boolean {
  const anchored = rule.endsWith("$");
  const pat = anchored ? rule.slice(0, -1) : rule + "*";
  let i = 0;
  let j = 0;
  let star = -1;
  let mark = 0;
  while (i < path.length) {
    if (j < pat.length && pat[j] === "*") {
      star = j++;
      mark = i;
    } else if (j < pat.length && pat[j] === path[i]) {
      i++;
      j++;
    } else if (star >= 0) {
      j = star + 1;
      i = ++mark;
    } else return false;
  }
  while (j < pat.length && pat[j] === "*") j++;
  return j === pat.length;
}

/** May this path be read? The longest matching rule wins, and Allow wins a tie (RFC 9309). */
export function robotsAllow(rules: Rule[], path: string): boolean {
  let best: Rule | undefined;
  for (const r of rules) {
    if (!robotsMatch(r.path, path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return !best || best.allow;
}

async function robotsFor(origin: string, deadline: number) {
  const hit = robotsCache.get(origin);
  if (hit && Date.now() - hit.at < 864e5) return hit;
  let found = { rules: [{ allow: false, path: "/" }] as Rule[], sitemaps: [] as string[] };
  try {
    const res = await venueFetch(`${origin}/robots.txt`, HEADERS, AbortSignal.timeout(Math.max(300, Math.min(3000, deadline - Date.now()))), 200_000);
    if (res.ok) found = parseRobots(res.text);
    else if ([404, 410].includes(res.status)) found.rules = [];
  } catch {
    // Unreadable: blocked, and asked again tomorrow.
  }
  const entry = { ...found, at: Date.now() };
  robotsCache.set(origin, entry);
  return entry;
}

async function allowedByRobots(url: string, deadline: number): Promise<boolean> {
  const u = new URL(url);
  return robotsAllow((await robotsFor(u.origin, deadline)).rules, u.pathname + u.search);
}

/**
 * Contact and team pages listed in the site's sitemap, for pages the home page doesn't link to
 * (a group site's /hotels/the-soho-hotel/contacts-faqs). One sitemap index level, a few files.
 */
async function sitemapLinks(home: Page, deadline: number): Promise<string[]> {
  const at = new URL(home.url);
  const under = at.pathname.replace(/\/$/, "");
  const read = async (url: string) => {
    if (!safeUrl(url) || deadline - Date.now() < 1500) return "";
    try {
      const res = await venueFetch(url, HEADERS, AbortSignal.timeout(Math.min(4000, deadline - Date.now())), 2_000_000, u => new URL(u).origin === at.origin ? allowedByRobots(u, deadline) : Promise.resolve(false));
      return res.ok ? res.text : "";
    } catch {
      return "";
    }
  };
  const locs = (xml: string) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
  const { sitemaps } = await robotsFor(at.origin, deadline);
  let urls: string[] = [];
  for (const sm of (sitemaps.length ? sitemaps : [`${at.origin}/sitemap.xml`]).slice(0, 2)) {
    const xml = await read(sm);
    if (/<sitemapindex/i.test(xml)) {
      // Child sitemaps: pages first, the venue's own section if its name is in the file name.
      const kids = locs(xml).sort((a, b) => Number(/page|hotel|venue|location|restaurant/i.test(b)) - Number(/page|hotel|venue|location|restaurant/i.test(a)));
      for (const k of kids.slice(0, 3)) urls.push(...locs(await read(k)));
    } else urls.push(...locs(xml));
  }
  const same = (u: string) => {
    try {
      const x = new URL(u);
      return x.hostname.replace(/^www\./, "") === at.hostname.replace(/^www\./, "") ? x : null;
    } catch {
      return null;
    }
  };
  urls = urls.filter((u) => {
    const x = same(u);
    return !!x && (!under || x.pathname.startsWith(under)) && USEFUL.test(x.pathname) && !DEEP_ONLY.test(x.pathname);
  });
  return [...new Set(urls)].slice(0, 6);
}

/** Runs tasks `n` at a time. */
async function inTurn<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}

export async function page(url: string, deadline: number, perPageMs = 5000, restrictHost = false): Promise<Page | null> {
  const ms = Math.min(perPageMs, deadline - Date.now());
  if (!safeUrl(url) || ms < 300) return null;
  if (!ownSite(url)) return null;
  try {
    const res = await venueFetch(url, HEADERS, AbortSignal.timeout(ms), 500_000, async u => ownSite(u) &&
      (!restrictHost || new URL(u).hostname.replace(/^www\./, "") === new URL(url).hostname.replace(/^www\./, "")) &&
      allowedByRobots(u, deadline));
    if (!res.ok || !/text\/html|xhtml/.test(res.headers.get("content-type") ?? "") || !safeUrl(res.url || url)) return null;
    return { html: res.text, url: res.url || url };
  } catch {
    return null;
  }
}

const squash = (s: string) =>
  s
    .replace(/&#x27;|&#39;|&rsquo;|&apos;/gi, "'")
    .replace(/&eacute;/gi, "e")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&amp;|&/g, "and")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]/g, "");

/** Does this page belong to the venue? Its title, site name or main heading must carry the name. */
function names(html: string, wanted: string): boolean {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const site = html.match(/property=["']og:(?:site_name|title)["'][^>]*content=["']([^"']+)/i)?.[1] ?? "";
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, "") ?? "";
  const bare = wanted.replace(/^the/, "");
  return [title, site, h1].some((t) => squash(t).includes(wanted) || (bare.length >= 5 && squash(t).includes(bare)));
}

// Pages worth reading on a venue site, found by the link's address or its words.
const USEFUL = /what-?s-?on|opening|refurb|contact|about|career|jobs|opportunit|vacanc|recruit|work-with-us|work-for-us|join|team|people|staff|management|leadership|who-we-are|meet|faq|find-us|private|events|enquir|get-in-touch/i;
const FALLBACK = ["/contact", "/contact-us", "/about", "/about-us", "/careers", "/jobs"];
const DEEP_ONLY = /privacy|legal|terms/i;

export type Research = {
  contact: Contact;
  people: Person[];
  /** Jobs open now, from the venue's own pages. */
  jobs?: Job[];
  reasons?: Signal[];
  place?: Place;
  /** The company number the site shows, whether it reads like a staffing, recruitment or guarding
   *  business, and the venue's own address on it (`point` is filled in by the nightly research). */
  site?: { companyNumber?: string; agency: boolean; eventStaffing: boolean; address?: { postcode: string; street?: string; point?: { lat: number; lon: number; outcode: string } } };
};

// Listing, booking and social sites: they name the venue but are not its own website.
const DIRECTORY =
  /(tripadvisor|opentable|sevenrooms|resy|thefork|designmynight|squaremeal|timeout|yelp|google|facebook|instagram|tiktok|twitter|x\.com|linkedin|wikipedia|booking\.com|hotels\.com|expedia|trivago|agoda|deliveroo|ubereats|just-?eat|companieshouse|company-information|food\.gov\.uk|endole|bizdb|yell\.com|thetimes|standard\.co\.uk|hardens|michelin|eventbrite|skiddle|fatsoma|ticketmaster|indeed|reed|totaljobs|caterer|glassdoor|hospitalityjobs|adzuna|cvlibrary|cv-library|bing|duckduckgo|youtube|pinterest|reddit|theinfatuation|secretldn|hot-dinners|londonist|culturetrip|kayak|hostelworld|airbnb|zomato|ubereats|wheree|cylex|192\.com|thephonebook|freeindex|scoot|misterwhat|hotfrog|checkatrade)/i;

export const ownSite = (url: string) => safeUrl(url) && !DIRECTORY.test(new URL(url).hostname);

// Brave Search: optional (BRAVE_SEARCH_API_KEY), nightly only, and capped per day so it stays
// inside the free monthly credit (BRAVE_DAILY_LIMIT, default 30 searches a day).
const searches = { day: "", used: 0 };
type Hit = { url: string; text: string };
async function webSearch(q: string, timeoutMs = 5000): Promise<Hit[]> {
  const key = process.env.BRAVE_STORAGE_RIGHTS === "yes" && process.env.BRAVE_SEARCH_API_KEY;
  if (!key) return [];
  const today = new Date().toISOString().slice(0, 10);
  if (searches.day !== today) Object.assign(searches, { day: today, used: 0 });
  if (searches.used >= Number(process.env.BRAVE_DAILY_LIMIT ?? 30)) return [];
  searches.used++;
  try {
    const params = new URLSearchParams({ q, country: "gb", count: "8", extra_snippets: "true" });
    const res = await fetch(`https://api.search.brave.com/res/v1/web/search?${params}`, {
      headers: { "X-Subscription-Token": key, accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { web?: { results?: { url: string; title?: string; description?: string; extra_snippets?: string[] }[] } };
    return (json.web?.results ?? []).map((r) => ({ url: r.url, text: [r.title, r.description, ...(r.extra_snippets ?? [])].join(" ") }));
  } catch {
    return [];
  }
}

/** The venue's own web pages from a search, best first (the venue's page on a group site, not just the home page). */
export async function searchWebsite(company: string, near = "London", timeoutMs = 5000): Promise<string[]> {
  const hits = await webSearch(`"${company}" ${near}`, timeoutMs);
  return hits.map((h) => h.url).filter((u) => safeUrl(u) && !DIRECTORY.test(new URL(u).hostname)).slice(0, 3);
}

// Google Places (Text Search, New): optional (GOOGLE_PLACES_API_KEY), nightly only. Asking for the
// website and phone bills each search at Google's Enterprise rate, whose free allowance is about
// 1,000 a month, so it is capped at GOOGLE_PLACES_DAILY_LIMIT (default 30) a day.
export type Place = { name: string; address: string; postcode?: string; lat: number; lon: number; website?: string; phone?: string };
const placeCalls = { day: "", used: 0 };

/** The venue on Google Maps: its own website, phone and exact London address. */
export async function findPlace(company: string, near = "London", timeoutMs = 5000): Promise<Place | undefined> {
  const key = process.env.PLACES_STORAGE_RIGHTS === "yes" && process.env.GOOGLE_PLACES_API_KEY;
  if (!key || timeoutMs < 500) return undefined;
  const today = new Date().toISOString().slice(0, 10);
  if (placeCalls.day !== today) Object.assign(placeCalls, { day: today, used: 0 });
  if (placeCalls.used >= Number(process.env.GOOGLE_PLACES_DAILY_LIMIT ?? 30)) return undefined;
  placeCalls.used++;
  try {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.websiteUri,places.nationalPhoneNumber,places.location,places.businessStatus",
      },
      body: JSON.stringify({
        textQuery: `${company}, ${near}`,
        regionCode: "GB",
        pageSize: 5,
        locationBias: { circle: { center: { latitude: 51.5072, longitude: -0.1276 }, radius: 30000 } },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return undefined;
    const json = (await res.json()) as { places?: any[] };
    const forms = nameForms(company).map(squash);
    for (const p of json.places ?? []) {
      const name = squash(String(p.displayName?.text ?? ""));
      const address = String(p.formattedAddress ?? "");
      const postcode = cleanPostcode(address);
      // The same name, open, and in London: a namesake elsewhere is skipped.
      if (!forms.some((f) => name.includes(f) || (name.length >= 5 && f.includes(name)))) continue;
      if (p.businessStatus === "CLOSED_PERMANENTLY" || !(postcode ? /^(EC|WC|E|N|NW|SE|SW|W)\d/.test(postcode) : /\bLondon\b/.test(address))) continue;
      if (p.location?.latitude == null) continue;
      const website = typeof p.websiteUri === "string" && safeUrl(p.websiteUri) && !DIRECTORY.test(new URL(p.websiteUri).hostname) ? p.websiteUri : undefined;
      return { name: p.displayName.text, address, postcode, lat: p.location.latitude, lon: p.location.longitude, website, phone: ukPhone(p.nationalPhoneNumber) };
    }
  } catch {
    // Off for tonight: the guesses and the search still run.
  }
  return undefined;
}

// OpenStreetMap through the Overpass API: free and keyless, nightly only. Mappers often record a
// venue's website, phone and sometimes its email. Asked only around the venue's own address, and
// capped (OSM_DAILY_LIMIT, default 200 a day) to stay well inside the public server's fair use.
// OSM_LOOKUP=off turns it off; OVERPASS_URL points it at another Overpass server.
export type OsmPlace = { name: string; website?: string; phone?: string; email?: string };
const osmCalls = { day: "", used: 0 };
const OSM_KINDS = {
  amenity: "restaurant|bar|pub|cafe|nightclub|fast_food|biergarten|food_court|events_venue|conference_centre|casino",
  tourism: "hotel|hostel|guest_house|apartment|motel",
};

/** The venue among OSM places near it: same name, with its own website, UK phone and email. */
export function parseOverpass(json: unknown, company: string): OsmPlace | undefined {
  const forms = nameForms(company).map(squash).filter((f, i, all) => f.length >= 5 || (i === 0 && f.length >= 4) || all.length === 1);
  const elements = ((json as { elements?: { tags?: Record<string, string> }[] })?.elements ?? []).map((e) => e.tags ?? {});
  for (const tags of elements) {
    const name = squash(tags.name ?? "");
    if (!name || !forms.some((f) => name === f || name.includes(f) || (name.length >= 5 && f.includes(name)))) continue;
    const site = tags.website ?? tags["contact:website"] ?? tags.url;
    const website = site && safeUrl(site) && !DIRECTORY.test(new URL(site).hostname) ? site : undefined;
    const phone = ukPhone(tags.phone ?? tags["contact:phone"]);
    if (tags.disused === "yes" || tags.closed === "yes" || tags.opening_hours === "closed") continue;
    const email = (tags.email ?? tags["contact:email"])?.split(/[;,\s]+/)[0]?.toLowerCase();
    return { name: tags.name!, ...(website ? { website } : {}), ...(phone ? { phone } : {}), ...(email && venueEmail(email, email.split("@")[1] ?? "") && /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(email) ? { email } : {}) };
  }
  return undefined;
}

/** The venue on OpenStreetMap, looked for within 250m of where it is. */
export async function findOsm(company: string, at: { lat: number; lon: number }, timeoutMs = 5000): Promise<OsmPlace | undefined> {
  if (process.env.OSM_LOOKUP === "off" || timeoutMs < 500) return undefined;
  const today = new Date().toISOString().slice(0, 10);
  if (osmCalls.day !== today) Object.assign(osmCalls, { day: today, used: 0 });
  if (osmCalls.used >= Number(process.env.OSM_DAILY_LIMIT ?? 200)) return undefined;
  osmCalls.used++;
  const around = `around:250,${at.lat.toFixed(6)},${at.lon.toFixed(6)}`;
  const query = `[out:json][timeout:8];(${Object.entries(OSM_KINDS)
    .map(([k, v]) => `nwr(${around})["name"]["${k}"~"^(${v})$"];`)
    .join("")});out tags 100;`;
  try {
    const res = await fetch(process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "venue-research/1.0" },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return undefined;
    return parseOverpass(await res.json(), company);
  } catch {
    return undefined; // Off for tonight: the other lookups still run.
  }
}

/** Same-site links worth reading. On a group site, links under the venue's own page come first. */
function usefulLinks(home: Page, deep: boolean): string[] {
  const at = new URL(home.url);
  const under = at.pathname.replace(/\/$/, "");
  const links = [...home.html.matchAll(/href=["']([^"'#]+)["']/gi)]
    .map((m) => {
      try {
        return new URL(m[1].replace(/&amp;/g, "&"), at);
      } catch {
        return null;
      }
    })
    .filter((u): u is URL => !!u && u.hostname.replace(/^www\./, "") === at.hostname.replace(/^www\./, ""))
    .filter((u) => USEFUL.test(u.pathname) || (deep && DEEP_ONLY.test(u.pathname)))
    .map((u) => u.origin + u.pathname);
  const own = under ? links.filter((l) => new URL(l).pathname.startsWith(under)) : [];
  const fallback = FALLBACK.map((p) => at.origin + (under ? under + p : p));
  const ordered = [...new Set([...own, ...(under ? fallback : []), ...links.filter((l) => !DEEP_ONLY.test(l)), ...FALLBACK.map((p) => at.origin + p), ...links])];
  return ordered.filter((l) => l !== home.url && l !== home.url.replace(/\/$/, "")).slice(0, deep ? 10 : 5);
}

/**
 * Website, email, phone and named managers for a venue. `deep` (the nightly job) tries more domain
 * guesses, reads more pages and may use a web search; the live chat keeps it quick. `website`, when
 * already known, is tried first. A site is only accepted if it names the venue and is in London.
 */
export async function research(
  company: string,
  {
    timeoutMs = 6000,
    website,
    deep = false,
    linkedOnly = false,
    near = "London",
    at,
    skip,
  }: {
    timeoutMs?: number;
    website?: string;
    deep?: boolean;
    linkedOnly?: boolean;
    near?: string;
    /** The venue's own location, when known: OpenStreetMap is then asked what is there. */
    at?: { lat: number; lon: number };
    /** Addresses never to use (they bounced). Lower case. */
    skip?: Set<string>;
  } = {},
): Promise<Research> {
  const none = { contact: {}, people: [] };
  if (process.env.CONTACT_LOOKUP === "off") return none;
  const deadline = Date.now() + timeoutMs;
  // The page must carry one of the name's forms; a bare core word ("gaucho") must be 5+ letters.
  const forms = nameForms(company).map(squash).filter((f, i, all) => f.length >= 5 || (i === 0 && f.length >= 4) || all.length === 1);
  // ...or the site's domain is the venue's own name (rules.co.uk, whose title is "Oldest restaurant in London").
  const ours = (p: Page | null): p is Page => !!p && (forms.some((f) => names(p.html, f)) || domainNamed(new URL(p.url).hostname, company));
  // A staffing or guarding business's site is recognised even when it isn't London-only.
  let agencySeen = false;

  // Candidate home pages, best first: the known website, then domain guesses, then a search.
  const homes: Page[] = [];
  const known = website ? await page(website, deadline) : null;
  if (ours(known)) homes.push(known);
  if (!homes.length) {
    const guesses = website ? [] : domainGuesses(company, deep).slice(0, 8);
    const real = await Promise.all(guesses.map((d) => resolves(`www.${d}`, deadline - Date.now())));
    const pages = await Promise.all(guesses.map((d, i) => (real[i] ? page(`https://www.${d}`, deadline) : null)));
    // Several guesses often redirect to the same site: keep it once.
    for (const p of pages.filter(ours)) if (!homes.some((h) => h.url === p.url)) homes.push(p);
  }
  const searched = async () => {
    const urls = await searchWebsite(company, near, Math.min(5000, deadline - Date.now()));
    return (await Promise.all(urls.map((u) => page(u, deadline)))).filter(ours);
  };
  // Nightly, when guessing found nothing usable: Google Maps knows the venue's website and address.
  // Asked at most once per venue, as each search counts against a small free allowance.
  let place: Place | undefined;
  let askedMaps = false;

  const fromMaps = async () => {
    if (!deep || askedMaps) return [];
    askedMaps = true;
    place = await findPlace(company, near, Math.min(5000, deadline - Date.now()));
    const p = place?.website ? await page(place.website, deadline) : null;
    if (!p || homes.some((h) => h.url === p.url)) return [];
    return [p];
  };
  // Nightly, before Google Maps (free, so Maps' small allowance goes further): OpenStreetMap around
  // the venue's own address. Asked at most once per venue.
  let osm: OsmPlace | undefined;
  let askedOsm = false;
  const askOsm = async () => {
    if (deep && !website && at && !askedOsm) {
      askedOsm = true;
      osm = await findOsm(company, at, Math.min(5000, deadline - Date.now()));
    }
    return osm;
  };
  const fromOsm = async () => {
    const found = await askOsm();
    const p = found?.website ? await page(found.website, deadline) : null;
    if (!p || homes.some((h) => h.url === p.url)) return [];
    return [p];
  };
  if (!homes.length) homes.push(...(await fromOsm()));
  if (!homes.length) homes.push(...(await fromMaps()));
  if (!homes.length && deep) homes.push(...(await searched()));

  let usedSearch = !homes.length;
  for (let i = 0; i < Math.min(homes.length, 5); i++) {
    const home = homes[i];
    // Reject namesakes before they consume the time needed to check the actual venue.
    const homeAddress = addressIn(home.html);
    if (homeAddress && cleanPostcode(near) && homeAddress.postcode !== cleanPostcode(near) &&
        !squash(textOf(home.html)).includes(squash(near))) continue;
    if (!homeAddress && !inLondon(textOf(home.html)) && !placeless(textOf(home.html)) && !multiSite(company)) continue;
    const pageDeadline = deadline - 700;
    const links = usefulLinks(home, deep);
    // Start with pages actually linked by the venue.
    const linked = links.filter(l => home.html.includes(new URL(l).pathname));
    // Nightly: contact and team pages the home page doesn't link to, from the sitemap.
    if (deep && !linkedOnly && !linked.some(l => /career|jobs|what-?s-?on|events/.test(l))) {
      for (const l of await sitemapLinks(home, deadline)) if (!links.includes(l)) links.unshift(l);
    }
    const priority = /career|vacanc|jobs|work-with|join-us|what-?s-?on|events|contact|refurb|opening/i;
    const weight = (u: string) => Number(priority.test(u)) + 2 * Number(linked.includes(u));
    links.sort((a,b) => weight(b) - weight(a));
    const host = new URL(home.url).hostname.replace(/^www\./, "");
    const read = (await inTurn((linkedOnly ? links.filter(l => linked.includes(l) && priority.test(l)) : links).slice(0, linkedOnly ? 2 : deep ? 5 : 3), 1, (p) => page(p, pageDeadline, 5000, true)))
      .filter((p): p is Page => !!p && new URL(p.url).hostname.replace(/^www\./, "") === host);
    // Cross-domain careers links require an explicit review of the host's terms.
    const approved = new Set((process.env.CAREERS_HOSTS ?? "").split(",").filter(Boolean));
    const careers = new Set<string>();
    if (deep) for (const p of [home, ...read]) {
      for (const m of p.html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,120}?)<\/a>/gi)) {
        if (!/vacanc|career|jobs?|join.?(us|our)|open.positions|work.with.us/i.test(m[0])) continue;
        if (!URL.canParse(m[1], p.url)) continue;
        const u = new URL(m[1], p.url);
        if ((approved.has(u.hostname) || u.hostname.replace(/^www\./, "") === host) &&
            ![home, ...read].some(x => x.url === u.href)) careers.add(u.href);
      }
    }
    const jobPages = (await inTurn([...careers].slice(0, 3), 1, u => page(u, pageDeadline, 3000, true)))
      .filter((p): p is Page => !!p && (approved.has(new URL(p.url).hostname) || new URL(p.url).hostname.replace(/^www\./, "") === host));
    const html = [home, ...read].map((p) => p.html).join("\n");
    // A namesake abroad or elsewhere in the UK (The Claridges in Delhi, The Imperial in Llandudno).
    const plainAll = textOf(html);
    if (agencySite(plainAll)) agencySeen = true;
    const londonOk = inLondon(plainAll) || /\bLondon\b/i.test(plainAll) && !placeless(plainAll);
    const expected = cleanPostcode(near);
    const matchesPlace = expected ? squash(plainAll).includes(squash(expected)) : londonOk;
    if (/\b(dog grooming|dog sitting|veterinary practice|dog day ?care|childcare services)\b/i.test(plainAll) &&
        !/\b(pub|restaurant|hotel|banqueting|wedding venue)\b/i.test(plainAll)) continue;
    if (!matchesPlace || !ours(home)) {
      if (i === homes.length - 1 && deep) {
        homes.push(...(await fromOsm()));
        if (i === homes.length - 1) homes.push(...(await fromMaps()));
        if (i === homes.length - 1 && !usedSearch) {
          usedSearch = true;
          homes.push(...(await searched()).filter((p) => !homes.some((h) => h.url === p.url)));
        }
      }
      continue;
    }
    const here = new URL(home.url);
    const usable = (list: string[]) => list.filter((e) => !skip?.has(e.toLowerCase()));
    const { people: named, instagram, linkedin, emails, ...found } = extract(html, here.hostname, company);
    // Each person keeps the page they were found on, and loses an address that bounced.
    const people: Person[] = named.map((p) => {
      const url = [home, ...read].find((x) => textOf(x.html).includes(p.name))?.url;
      const email = p.email && !skip?.has(p.email.toLowerCase()) ? p.email : undefined;
      return { ...p, email, ...(url ? { url } : {}) } as Person;
    }).map((p) => (p.email ? p : (({ email: _, ...rest }) => rest)(p)));
    const wantedKey = squash(company.replace(/\b(ltd|limited|plc|llp|group|uk)\b/gi, ""));
    const fits = (list: string[]) =>
      usable(list)
        .filter((e) => venueEmail(e, here.hostname, wantedKey) && rankEmail(e, company, people) < UNUSABLE)
        .sort((a, b) => rankEmail(a, company, people) - rankEmail(b, company, people));
    const onDomain = (e: string) => {
      const domain = e.split("@")[1];
      return domain === host || host.endsWith("." + domain) || domain.endsWith("." + host);
    };
    let candidates = usable(emails).filter(onDomain);
    // Only a published same-domain map address can supplement the site.
    if (!candidates.length && deep && !website) candidates = fits([(await askOsm())?.email ?? ""].filter(Boolean)).filter(onDomain);

    // Drop addresses whose domain can't receive mail; the next best on a working domain is used.
    const working = (await allDeliverable(candidates, deadline)).slice(0, 5);
    const plain = textOf(html);
    const address = multiSite(company) && !here.pathname.replace(/\/$/, "") ? undefined : addressIn(html);
    const siteFacts = { companyNumber: companyNumberIn(plain), agency: agencySite(plain), eventStaffing: EVENT_STAFFING.test(plain.slice(0, 20_000)) && agencySite(plain), ...(address ? { address } : {}) };
    const email = working[0];
    const site = here.pathname.length > 1 ? here.origin + here.pathname : here.origin;
    return {
      contact: Object.fromEntries(
        Object.entries({ website: site, email, mailDomain: email?.split("@")[1], emailUrl: email && [home, ...read].find(p => emailsIn(p.html).includes(email))?.url, emails: working.length > 1 ? working : undefined, phone: found.phone ?? place?.phone ?? osm?.phone, instagram, linkedin }).filter(([, v]) => v),
      ) as Contact,
      people: people.map(p => p.email && !working.includes(p.email) ? { ...p, email: undefined } : p),
      reasons: [home, ...read].flatMap(p => announcementsIn(p.html, p.url, Date.now(), expected || undefined)),
      jobs: [...new Map([home, ...read, ...jobPages.filter(p => forms.some(f => squash(textOf(p.html)).includes(f)))].flatMap((p) => jobsIn(p.html, p.url)).map((j) => [j.title.toLowerCase(), j])).values()],
      place,
      site: siteFacts,
    };
  }
  // No usable website, but Maps (or OpenStreetMap) still gives the phone, and Maps the address.
  const phone = place?.phone ?? osm?.phone;
  const site = agencySeen ? { site: { agency: true, eventStaffing: false } } : {};
  if (!place && !phone) return { ...none, ...site };
  return { contact: Object.fromEntries(Object.entries({ website: place?.website, phone }).filter(([, v]) => v)) as Contact, people: [], ...(place ? { place } : {}), ...site };
}
