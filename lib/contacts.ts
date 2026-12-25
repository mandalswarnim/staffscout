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
  const local = email.toLowerCase().split("@")[0];
  const flat = local.replace(/[._+-]/g, "");
  const tokens = local.split(/[._+-]/);
  const is = (re: RegExp) => re.test(flat) || tokens.some((t) => re.test(t));
  if (is(LAST) || is(/^(?:tickets?|ticketing|boxoffice|ceo|founder|director|chairman|support|maintenance|lostproperty|suppliers?|accounts|shop|delivery|welfare|security|accessibility|concierge|spa|returns|donations)$/)) return 9;
  if (tokens.some(t => ELSEWHERE.test(t) || /^(be|fr|it|de|nl|es|au|ca|ie|uae|india|belgian|france|germany|spain|italy|ireland|australia)$/.test(t)) ||
      /belgium|belgique|brussels|bruxelles|antwerp|amsterdam|paris|dubai|manchester|edinburgh/.test(flat) ||
      /\.(?:be|fr|de|es|it|nl|ie|au|ca|in|ae)$/i.test(email)) return 9;
  if (is(MAILBOX_RANKS[0])) return 0;
  const named = people.find((p) => p.email?.toLowerCase() === email.toLowerCase() || addressOf(email, p.name));
  if (named && /chief|director|founder|president|owner|ceo/i.test(named.role ?? "")) return 9;
  if (named) return 1;
  if (is(MAILBOX_RANKS[1])) return 2;
  // first.last@ of somebody the site doesn't introduce: a person's own mailbox, not the venue's.
  if (tokens.length === 2 && tokens.every((t) => /^[a-z]{3,}$/.test(t)) && !MAILBOX_RANKS.some(is) && !clean(venue.toLowerCase()).split(" ").some((w) => tokens.includes(w))) return 9;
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
    .replace(/&rsquo;|&lsquo;|&apos;/g, "’")
    .replace(/&ndash;|&mdash;/g, "–")
    .replace(/&#(x[0-9a-f]{1,5}|\d{1,6});/gi, (_, n) => {
      const code = /^x/i.test(n) ? parseInt(n.slice(1), 16) : Number(n);
      // Never turn an entity back into markup.
      return code >= 32 && code <= 0xffff && code !== 60 && code !== 62 ? String.fromCharCode(code) : " ";
    })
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

/** `context` is the text around the title, used to tell which branch a group's job is at. Never stored. */
export type Job = { observed?: boolean; title: string; at: string; url: string; context?: string };
/**
 * Open jobs a venue lists on its own page, from the schema.org JobPosting data it publishes there for
 * search engines. Only roles an agency can fill, in London when the page says where, and still open.
 */
export function jobsIn(html: string, pageUrl: string, now = Date.now()): Job[] {
  const out = new Map<string, Job>();
  const data = jsonLd(html);
  for (const x of data) {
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
  // Never resurrect expired structured posts from a heading on the same page.
  if (!data.some(x => [x["@type"]].flat().includes("JobPosting"))) {
    for (const job of visibleVacancies(html, pageUrl, now, data)) out.set(job.title.toLowerCase(), job);
  }
  return [...out.values()].slice(0, 10);
}

// A short, self-contained job title. Do not pull role words out of paragraphs.
const ROLE = String.raw`(?:chefs?(?: de (?:partie|rang))?|cooks?|kitchen (?:porters?|assistants?|staff|team members?)|bartenders?|mixologists?|bar(?:\s*(?:&|and|\/)\s*floor)? (?:staff|backs?)|barbacks?|waiting staff|wait staff|waiters?|waitress(?:es)?|housekeepers?|housekeeping (?:attendants?|assistants?|staff|supervisors?)|room attendants?|door supervisors?|security (?:guards?|officers?|staff)|event staff|catering assistants?|banqueting staff|front of house (?:staff|team members?|assistants?)|foh staff|kp)`;
const GRADE = String.raw`(?:senior|junior|head|assistant|commis|sous|pastry|pizza|pasta|sushi|grill|curry|tandoori|wok|duty|breakfast|relief|casual|night|hotel|experienced|line|demi|event|events|banqueting|bar|restaurant|full[ -]time|part[ -]time|weekend|seasonal|temporary|and|&|\/)`;
const ROLE_TITLE = new RegExp(String.raw`^(?:${GRADE}[\s\/]+){0,5}${ROLE}(?:\s*(?:\/|&|,|and|or)\s*(?:${GRADE}[\s\/]+){0,3}${ROLE}){0,3}$`, "i");
const HIRING = /^(?:we(?:'re|’re| are) (?:currently )?(?:hiring|recruiting|looking for|seeking)|now hiring|vacancy|apply for|position|job title|role)\s*[:;–-]?\s*(?:an? )?/i;
const HIRING_NOW = /\b(?:current vacancies|open positions|current openings|open roles|job vacancies|latest vacancies|now hiring|we.re (?:now |currently )?hiring|we are (?:now |currently )?(?:hiring|recruiting))\b/i;
const NO_JOBS = /\b(?:no (?:current |open |available |job )*(?:vacancies|opportunities|positions|roles|openings|jobs)|not (?:currently )?(?:hiring|recruiting)|(?:do not|don't|don't currently|don’t) have (?:any )?(?:current )?(?:vacancies|positions|openings|roles))\b/i;
const CLOSED_JOB = /\b(?:applications? (?:have |are )?closed|(?:position|role|job) (?:has been |is )?(?:filled|closed)|expired|no longer (?:available|accepting)|vacancy closed)\b/i;
// What a real advert says straight after its title.
const ADVERT = /£ ?\d|per (?:hour|annum)|\bp\.?[ah]\b|salary|\bapply\b|full[ -]time|part[ -]time|permanent|\bshifts?\b|hours (?:per|a) week|we(?:'re|’re| are) (?:currently )?(?:looking|seeking|recruiting|hiring)|responsibilit|requirements?|job description|(?:years?|previous|proven) experience|send (?:us )?your cv|learn more|view (?:job|role)/i;
const STORY = /testimonial|meet the team|our people|career journey|success stor|staff stories|employee stories|worked (?:here|with us)|career paths?|careers we offer/i;
const OTHER_CITY = /\b(?:manchester|birmingham|leeds|liverpool|bristol|brighton|edinburgh|glasgow|cardiff|oxford|cambridge|bath|nottingham|sheffield|newcastle|dublin|paris|dubai|new york)\b/i;

/** The page as short lines, split wherever the layout splits it. Forms and menus are left out. */
function linesOf(html: string): string[] {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(nav|footer|script|style|template|noscript|form|select|svg|head)\b[^>]*>[\s\S]*?<\/\1>/gi, "\n")
    .split(/<\/?(?:h[1-6]|p|li|ul|ol|div|a|section|article|header|main|br|tr|td|th|table|dl|dt|dd|button|summary|details|strong|b|span|time|figure|figcaption)\b[^>]*>/i)
    .map((x) => textOf(x).trim())
    .filter(Boolean);
}

/** Has the page gone untouched for a year, by its own account? An undated notice on it is then old news. */
function stalePage(html: string, now: number): boolean {
  const dates = [...html.matchAll(/(?:modified_time|updated_time|dateModified|datePublished|published_time)["'\s:]{1,6}(?:content=["'])?(20\d\d-\d\d-\d\d)/g)]
    .map((m) => Date.parse(m[1])).filter((t) => t <= now + 864e5);
  return dates.length > 0 && Math.max(...dates) < now - 365 * 864e5;
}
// Hourly pay no adult job can offer now marks an advert left up for years.
const OLD_PAY = /£ ?[4-9](?:\.\d\d)? ?(?:per|an|\/|p\.?) ?h/i;

function visibleVacancies(html: string, url: string, now: number, data: any[]): Job[] {
  const path = new URL(url).pathname;
  if (/\/(?:blog|news|menu|team|our-team|stories|archive|press)(?:\/|$)/i.test(path) ||
      data.some(x => /BlogPosting|NewsArticle/.test(x["@type"]))) return [];
  const lines = linesOf(html);
  const plain = lines.join(" ");
  const careers = /\/(?:[a-z-]*careers?[a-z-]*|[a-z-]*jobs?|[a-z-]*vacancies|recruitment|join-?us|work-?with-?us|work-?for-?us|join-(?:our|the)-team)(?:\.\w+)?(?:\/|$)/i.test(path);
  if (!careers && !HIRING_NOW.test(plain)) return [];
  if (NO_JOBS.test(plain) || stalePage(html, now)) return [];
  const published = data.find(x => x["@type"] === "Article")?.datePublished;
  const time = published ? Date.parse(published) : now;
  if (!(time >= now - 30 * 864e5 && time <= now)) return [];
  const jobs: Job[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 90) continue;
    const announced = HIRING.test(line);
    const title = line.replace(/^[\s•*·–-]+/, "").replace(HIRING, "")
      .replace(/\s*\((?:full|part)[ -]time[^)]*\)|\s*(?:[-–|:,]\s*)?(?:apply now|(?:full|part)[ -]time|required|wanted|needed|vacancy|x ?\d)\s*$/gi, "").replace(/[!:;.,\s]+$/, "").trim();
    if (!ROLE_TITLE.test(title)) continue;
    // The advert runs until the next role title, so one role's details never vouch for another.
    const rest: string[] = [];
    for (const next of lines.slice(i + 1, i + 14)) {
      if (next.length <= 90 && ROLE_TITLE.test(next.replace(/[!:;.,\s]+$/, "")) && next.toLowerCase() !== line.toLowerCase()) break;
      rest.push(next);
    }
    const after = rest.join(" ").slice(0, 600);
    const before = lines.slice(Math.max(0, i - 4), i).join(" ").slice(-240);
    if (CLOSED_JOB.test(before.slice(-45) + " " + after.slice(0, 300)) || /(?:closed|filled)\b/i.test(after.slice(0, 25))) continue;
    if (STORY.test(before) || /^[\s“"‘]*I (?:love|have|started|joined|work)/i.test(after)) continue;
    if (OLD_PAY.test(after)) continue;
    if (OTHER_CITY.test(line + " " + after.slice(0, 120)) && !/london/i.test(line + " " + after.slice(0, 120))) continue;
    // A role on its own is not a vacancy: it needs an advert under it, or sits in a list headed as one.
    const listed = HIRING_NOW.test(lines.slice(Math.max(0, i - 25), i).join(" "));
    if (!announced && !listed && !(careers && ADVERT.test(after))) continue;
    const label = title === title.toUpperCase() ? title.toLowerCase() : title;
    jobs.push({ title: label[0].toUpperCase() + label.slice(1), url, at: new Date(time).toISOString(), context: `${lines.slice(Math.max(0, i - 2), i).join(" ").slice(-120)} ${line} ${after.slice(0, 300)}`, ...(!published ? { observed: true } : {}) });
  }
  return jobs;
}

export function eventPriority(title: string) {
  return /\b(private (?:function|party|hire|dinner)|festival|gala|christmas|new year(?:['’]?s)?|nye|n\.y\.e|hogmanay|wedding|banquet|party|ball|(?:winter|dinner|tea) dance|burns night|valentine['’]?s|supper club|wine dinner|awards|conference|ticketed|sold out)\b/i.test(title) ? 2 : 1;
}

export function routineEvent(title: string) {
  return /\b(?:(?<!supper )clubs?|class(?:es)?|masterclass(?:es)?|workshop|lessons?|quiz(?:zes)?|yoga|pilates|zumba|stretch|conditioning|fitness|run club|life drawing|sunday roasts?|karaoke|weekly|every (?:week|mon|tue|wed|thu|fri|sat|sun)\w*|screening|watch (?:live|party)|live sports?|premier league|champions league|world cup|six nations|football|rugby|boxing|ufc|f1|grand prix|[a-z]+ (?:v|vs|versus)\.? [a-z]+|happy hour|open mic|bingo|bottomless brunch)\b/i.test(title);
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY = String.raw`(?:(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+)?`;
const MONTH = String.raw`(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?`;
const VISIBLE_DATE = [
  new RegExp(String.raw`\b${DAY}(?:the )?(\d{1,2})(?:st|nd|rd|th)?\s+(?:of )?${MONTH},?(?:\s+(20\d\d))?\b`, "gi"),
  new RegExp(String.raw`\b${DAY}${MONTH}\s+(\d{1,2})(?:st|nd|rd|th)?\b,?(?:\s+(20\d\d))?`, "gi"),
];
// Events big enough to need extra staff. Everyday listings (quizzes, live sport, a set menu) are not.
const BIG_EVENT = /\b(?:new year(?:['’]?s)? (?:eve|day)|nye|hogmanay|burns night|valentine['’]?s|lunar new year|chinese new year|festival|gala|ball|party|parties|private (?:hire|function)|wedding (?:fair|show|open)|supper club|wine dinner|tasting dinner|beer festival)\b/i;
const NOT_AN_EVENT = /\b(?:closed|closing|closes|open(?:s|ing)? (?:hours|times?|from|until|till|as|at)|we(?:['’]re| are) open|last orders|kitchen (?:open|clos)|terms|deadline|book by|offer|gift card|voucher|delivery|collection|cookie|copyright|posted|published|blog|recipe|ideas|party (?:menu|pack|size|of|venue)|starts at|join us on|(?:be|are|is) open|pleased to|bar tab|prize|guests|approval|awarded|the odd|(?:festive|christmas) opening|sold out)\b/i;
const HOURS = /\b\d{1,2}(?:[:.]\d\d)?\s*(?:am|pm|noon)?\s*(?:-|–|—|to|until|till)\s*(?:\d{1,2}(?:[:.]\d\d)?\s*(?:am|pm)|\d{1,2}[:.]\d\d|late|close|midnight)\b/i;
const FESTIVE = /\b(?:part(?:y|ies)|dinner|tasting|set menu|tickets?|djs?|live (?:music|band)|band|music|cabaret|celebrat\w+|champagne|fizz|countdown|midnight|fireworks|entertainment|£ ?\d+|courses?|lunch|roasts?)\b/i;

const isDate = (line?: string) => !!line && line.length <= 40 &&
  (/^\W*\d{1,2}\W*$/.test(line) || /^\W*(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\W*$/i.test(line) || VISIBLE_DATE.some((re) => line.search(re) >= 0));

/**
 * Upcoming events written in a page's own words. A date counts only with a year, or with a weekday that
 * fits this year, so last year's party still on the site is never read as this year's.
 */
function visibleEvents(html: string, url: string, now: number, venue?: string, sharedSite = false, postcode?: string): Signal[] {
  const own = venue ? squash(venue.replace(/^the /i, "")) : "";
  // "New Year's Eve at The Other Pub": a sister venue's night on this venue's page.
  const elsewhere = (text: string) => own.length >= 3 && !squash(text).includes(own) &&
    [...text.matchAll(/(?:\bat|@) (?:[Tt]he |THE )?((?:[A-Z][\w'’]+)(?: (?:& |and |of )?[A-Z][\w'’]+){1,4})/g)].some((m) => !own.includes(squash(m[1])));
  if (/\/(?:blog|news|press|archive|stories|recipes?)(?:s|\/|$|-)/i.test(new URL(url).pathname)) return [];
  const lines = linesOf(html);
  const out: Signal[] = [];
  const today = Date.parse(new Date(now).toISOString().slice(0, 10));
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].length > 400) continue;
    // Calendars often put the day, month and year on lines of their own.
    const split = /^\d{1,2}(?:st|nd|rd|th)?$/.test(lines[i]) || /^[a-z]{3,9}\.?$/i.test(lines[i]) ? lines.slice(i, i + 4).join(" ") : lines[i];
    for (const [form, pattern] of VISIBLE_DATE.entries()) for (const m of split.matchAll(pattern)) {
      const [weekday, day, month, year] = form ? [m[1], m[3], m[2], m[4]] : [m[1], m[2], m[3], m[4]];
      if (!weekday && !year) continue;
      const thisYear = new Date(now).getUTCFullYear();
      for (const y of year ? [Number(year)] : [thisYear, thisYear + 1]) {
        const time = Date.UTC(y, MONTHS.indexOf(month.slice(0, 3).toLowerCase()), Number(day));
        if (!(time > today && time <= today + 31 * 864e5) || new Date(time).getUTCDate() !== Number(day)) continue;
        if (weekday && DAYS[new Date(time).getUTCDay()] !== weekday.slice(0, 3).toLowerCase()) continue;
        // The title is the date's own line, or the nearest short line above it, or just below.
        // In a list that runs date, title, date, title, the line above belongs to the date before it.
        // A page that prints the same date above and below a title is still about that title.
        const same = new RegExp(`\\b0?${Number(day)}(?:st|nd|rd|th)?\\b`, "i").test(lines.slice(Math.max(0, i - 5), i - 1).filter((x) => x.length <= 40).join(" "));
        const above = isDate(lines[i - 1]) || (isDate(lines[i - 2]) && !same) ? [] : [lines[i - 1]];
        const near = [lines[i], ...above, lines[i + 1], ...(above.length && (same || !isDate(lines[i - 3])) ? [lines[i - 2]] : []), ...(isDate(lines[i + 1]) && !/^\W*[a-z]+\W*$/i.test(lines[i + 1]) ? [] : [lines[i + 2]])].filter((x): x is string => !!x && x.length <= 110);
        const title = near.find((x) => BIG_EVENT.test(x) && !NOT_AN_EVENT.test(x) && !routineEvent(x));
        if (!title || NOT_AN_EVENT.test(lines[i])) continue;
        // New Year's Eve and Day have one date each: a mismatch means the heading belongs to something else.
        const eve = /new year(?:['’]?s)? eve|\bnye\b/i.test(title);
        const at = new Date(time);
        if (eve && !(at.getUTCMonth() === 11 && at.getUTCDate() === 31)) continue;
        if (!eve && /new year(?:['’]?s)? day/i.test(title) && !(at.getUTCMonth() === 0 && at.getUTCDate() === 1)) continue;
        // "31 December (New Year's Eve): 9am to 6pm" is opening hours. A bare "New Year's Eve" needs
        // something festive around it, and a festive title must not be a line of hours.
        const rest = title.replace(/new year(?:['’]?s)?\s*(?:eve|day)?|\bnye\b|20\d\d/gi, "").replace(VISIBLE_DATE[0], "").replace(VISIBLE_DATE[1], "");
        // New Year's Day is mostly listed for its hours, so its proof must be right beside it.
        const reach = eve ? 4 : 1;
        const around = lines.slice(Math.max(0, i - reach), i + reach + 1).join(" ");
        const next = lines[i + 1] ?? "";
        const act = rest.replace(/[^a-z]/gi, "").length >= 6 && !HOURS.test(rest) && !/[?]/.test(rest); // "NYE: Silent Disco"
        if (!act && !FESTIVE.test(rest) && (HOURS.test(rest) || !FESTIVE.test(around) || NOT_AN_EVENT.test(next) || HOURS.test(next) && !FESTIVE.test(next) || /opening (?:hours|times)|festive hours/i.test(lines.slice(Math.max(0, i - 8), i).join(" ")))) continue;
        if (/christmas (?:eve|day)\b.*\bnew year|christmas eve.*christmas day|^(?:on|from|until|and|or|for|at) /i.test(title) || /^[a-z]/.test(title) && !/\bnye\b|new year/i.test(title) || /[,;:]$/.test(title) || /^\W*(?:(?:xmas|christmas)?\s*part(?:y|ies)|ball|festivals?|galas?|private hire)\W*$/i.test(title)) continue; // a menu word, not an event
        // Another branch's address beside the event means it is on there.
        const places = new Set((lines.slice(Math.max(0, i - 3), i + 6).join(" ").toUpperCase().match(UK_POSTCODE) ?? []).map(cleanPostcode));
        if (postcode && places.size && !places.has(postcode)) continue;
        if (elsewhere(title) || [lines[i], lines[i - 1], next, lines[i + 2]].some((x) => x && x.length <= 160 && elsewhere(x))) continue;
        // A bar's page on its hotel's site also lists the hotel's other events: this one must name the bar.
        if (sharedSite && !squash(lines.slice(Math.max(0, i - 6), i + 7).join(" ")).includes(own)) continue;
        // The date is kept on its own, so the title loses it, along with arrows and stray joins.
        const undated = title.replace(VISIBLE_DATE[0], " ").replace(VISIBLE_DATE[1], " ").replace(/[→»›>]+/g, " ").replace(/\s+/g, " ").replace(/^[\s|·•,:–—-]+|[\s|·•,:–—(-]+$/g, "").trim();
        const clean = (undated.length >= 3 ? undated : title.trim()).slice(0, 100);
        out.push({ source: "website", kind: "event", title: clean === clean.toUpperCase() ? clean[0] + clean.slice(1).toLowerCase() : clean, ref: at.toISOString() + (eve ? "new year's eve" : clean.toLowerCase()), at: at.toISOString(), url });
      }
    }
  }
  return out;
}

/** Dated local events and explicit opening announcements. */
export function announcementsIn(html: string, url: string, now = Date.now(), postcode?: string, venue?: string, sharedSite = false): Signal[] {
  const out = new Map<string, Signal>();
  const data = jsonLd(html);
  for (const item of data) {
    if (![item["@type"]].flat().some(t => /Event$/.test(t)) || typeof item.name !== "string" ||
        /cancelled|postponed|movedonline/i.test(item.eventStatus) || !item.startDate) continue;
    const time = Date.parse(item.startDate);
    // From tomorrow: nobody can staff an event that is already under way.
    if (!(time >= Date.parse(new Date(now).toISOString().slice(0, 10)) + 864e5 && time <= now + 31 * 864e5)) continue;
    if (item.endDate && Date.parse(item.endDate) < now) continue;
    const address = item.location?.address;
    if (postcode && address?.postalCode && cleanPostcode(String(address.postalCode)) !== postcode) continue;
    if (address?.addressLocality && !/london/i.test(JSON.stringify(address)) && !JSON.stringify(address).match(LONDON_POSTCODE)) continue;
    const title = textOf(item.name).trim().slice(0, 100);
    if (!title || routineEvent(title) || eventPriority(title) < 2 || item.eventSchedule?.repeatFrequency || /weekly|every (?:week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)/i.test(textOf(String(item.description ?? "")))) continue;
    const location = typeof item.location === "string" ? item.location : item.location?.name;
    const place = typeof location === "string" ? squash(location) : "";
    const venueName = venue ? squash(venue.replace(/^the /i, "")) : "";
    const named = venueName.length >= 3 && place.includes(venueName);
    const pc = cleanPostcode(JSON.stringify(address ?? ""));
    if (postcode && pc && postcode !== pc) continue;
    if (venue && place && !named && !/^(?:london|online|uk)$/.test(place) && !(pc && pc === postcode)) continue;
    if (/theater|theatre|danceevent/i.test(String(item["@type"])) || /\btour(?:ing)?\b/i.test(title)) {
      if (!named && !(pc && pc === postcode)) continue;
    }
    if (/online/i.test(item.eventAttendanceMode) || place === "online") continue;
    const at = new Date(time).toISOString();
    const ref = at + title.toLowerCase();
    out.set(ref, { source: "website", kind: "event", title, ref, at, url });
  }
  for (const s of visibleEvents(html, url, now, venue, sharedSite, postcode)) {
    // The same day may already be listed in the page's own event data.
    if (![...out.values()].some(o => o.at.slice(0, 10) === s.at.slice(0, 10))) out.set(s.ref, s);
  }
  for (const m of html.matchAll(/<h[1-3]\b[^>]*>([\s\S]{1,250}?)<\/h[1-3]>/gi)) {
    const title = textOf(m[1]).trim();
    if (!/\b(opening soon|opening this month|reopening soon|just reopened|closed for refurbishment)\b/i.test(title) ||
        /hours|bookings|applications|reservations|tickets|\b20\d\d\b/i.test(title)) continue;
    const ref = "opening:" + title.toLowerCase();
    const date = data.find(x => /Article|BlogPosting/.test(x["@type"]))?.datePublished;
    const time = date ? Date.parse(date) : now;
    if (time <= now && time >= now - 120 * 864e5 && (date || !stalePage(html, now)))
      out.set(ref, { source: "website", kind: "new", title, ref, ...(!date ? { observed: true as const } : {}), at: new Date(time).toISOString(), url });
  }
  const all = [...out.values()];
  return all.filter(s => s.kind !== "event" || !all.some(other => other.title === s.title &&
    Math.abs(Date.parse(s.at) - Date.parse(other.at)) === 7 * 864e5))
    .sort((a, b) => eventPriority(b.title) - eventPriority(a.title)).slice(0, 8);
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
  const local = email.toLowerCase().split("@")[0];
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
const robotsCache = new Map<string, { failure?: ReadFailure; rules: Rule[]; sitemaps: string[]; at: number }>();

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
  let failure: ReadFailure | undefined;
  let found = { rules: [{ allow: false, path: "/" }] as Rule[], sitemaps: [] as string[] };
  try {
    const res = await venueFetch(`${origin}/robots.txt`, HEADERS, AbortSignal.timeout(Math.max(300, Math.min(3000, deadline - Date.now()))), 200_000);
    if (res.ok) found = parseRobots(res.text);
    else if ([404, 410].includes(res.status)) found.rules = [];
    else failure = refused(res.status);
  } catch (error) {
    failure = readFailure(error);
  }
  const entry = { ...found, failure, at: Date.now() };
  if (failure !== "timeout") robotsCache.set(origin, entry);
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

export type ReadFailure = "robots" | "refused" | "timeout" | "other";
const refused = (status: number): ReadFailure => [401, 403, 429, 503].includes(status) ? "refused" : "other";
function readFailure(error: unknown): ReadFailure {
  const e = error as { name?: string; message?: string; cause?: { code?: string } };
  if (e.name === "TimeoutError" || /TIMEOUT|ETIMEDOUT/.test(e.cause?.code ?? "")) return "timeout";
  return e.cause?.code === "ECONNREFUSED" || e.message === "Host paused" ? "refused" : "other";
}

export async function readPage(url: string, deadline: number, perPageMs = 5000, restrictHost = false): Promise<Page | ReadFailure> {
  const ms = Math.min(perPageMs, deadline - Date.now());
  if (!ownSite(url) || ms < 300) return "other";
  const host = (u: string) => new URL(u).hostname.replace(/^www\./, "");
  let denied: ReadFailure | undefined;
  try {
    const res = await venueFetch(url, HEADERS, AbortSignal.timeout(ms), 500_000, async u => {
      if (!ownSite(u) || (restrictHost && host(u) !== host(url))) return false;
      const target = new URL(u);
      const robots = await robotsFor(target.origin, deadline);
      if (!robotsAllow(robots.rules, target.pathname + target.search)) {
        denied = robots.failure ?? "robots";
        return false;
      }
      return true;
    });
    if (!res.ok) return refused(res.status);
    if (!/text\/html|xhtml/.test(res.headers.get("content-type") ?? "") || !res.text.trim()) return "other";
    return { html: res.text, url: res.url };
  } catch (error) {
    return denied ?? readFailure(error);
  }
}

export async function page(url: string, deadline: number, perPageMs = 5000, restrictHost = false): Promise<Page | null> {
  const r = await readPage(url, deadline, perPageMs, restrictHost);
  return typeof r === "string" ? null : r;
}

export async function homePage(url: string, deadline: number) {
  const first = await readPage(url, deadline);
  if (first !== "timeout" || deadline - Date.now() < 3500) return { result: first };
  await new Promise(resolve => setTimeout(resolve, 1500));
  return { result: await readPage(url, deadline), retried: true };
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
// Compare domain labels, never substrings of a venue's own name.
const directories = new Set((
  "tripadvisor.com tripadvisor.co.uk opentable.com opentable.co.uk sevenrooms.com resy.com thefork.com thefork.co.uk " +
  "designmynight.com squaremeal.co.uk timeout.com yelp.com yelp.co.uk google.com google.co.uk goo.gl maps.app.goo.gl " +
  "facebook.com fb.com instagram.com tiktok.com twitter.com x.com linkedin.com wikipedia.org booking.com hotels.com " +
  "expedia.com expedia.co.uk trivago.com trivago.co.uk agoda.com deliveroo.com deliveroo.co.uk ubereats.com just-eat.co.uk " +
  "companieshouse.gov.uk company-information.service.gov.uk food.gov.uk endole.co.uk bizdb.co.uk yell.com thetimes.com " +
  "standard.co.uk hardens.com michelin.com eventbrite.com eventbrite.co.uk skiddle.com fatsoma.com ticketmaster.com " +
  "ticketmaster.co.uk indeed.com reed.co.uk totaljobs.com caterer.com glassdoor.com glassdoor.co.uk hospitalityjobsuk.com " +
  "adzuna.co.uk cv-library.co.uk bing.com duckduckgo.com youtube.com pinterest.com reddit.com theinfatuation.com " +
  "secretldn.com hot-dinners.com londonist.com theculturetrip.com kayak.com kayak.co.uk hostelworld.com airbnb.com " +
  "airbnb.co.uk zomato.com wheree.com cylex-uk.co.uk 192.com thephonebook.bt.com freeindex.co.uk scoot.co.uk " +
  "misterwhat.co.uk hotfrog.co.uk checkatrade.com"
).split(" "));

export function ownSite(url: string) {
  if (!safeUrl(url)) return false;
  const u = new URL(url);
  // Google Sites hosts independent pages. Never treat its shared domain as a venue mailbox.
  if (u.hostname === "sites.google.com" && u.pathname !== "/") return true;
  const labels = u.hostname.replace(/\.$/, "").split(".");
  return !labels.some((_, i) => directories.has(labels.slice(i).join(".")));
}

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
  return hits.map((h) => h.url).filter((u) => ownSite(u)).slice(0, 3);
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
      const website = typeof p.websiteUri === "string" && ownSite(p.websiteUri) ? p.websiteUri : undefined;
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
    const website = site && ownSite(site) ? site : undefined;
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
/** Keep one link per purpose before following any second link of the same type. */
export function venueLinks(home: Page) {
  const base = new URL(home.url);
  const host = base.hostname.replace(/^www\./, "");
  const contacts = new Set<string>(), careers = new Set<string>(), events = new Set<string>(), external = new Set<string>();
  for (const m of home.html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]{0,600}?)<\/a>/gi)) {
    const href = m[1].replace(/&amp;/g, "&");
    if (!URL.canParse(href, base)) continue;
    const u = new URL(href, base);
    if (!safeUrl(u.href) || u.href === base.href || /\.(pdf|jpg|png|zip)$/i.test(u.pathname)) continue;
    const label = textOf(m[2]).trim();
    const cue = u.pathname + " " + label;
    const jobs = /career|vacanc|\/jobs?\b|recruit|work.?with.?us|work.?for.?us|join.?(our.?team|us)|open.?positions|\bjobs\b|job.opportunit/i.test(cue);
    if (u.hostname.replace(/^www\./, "") !== host) {
      if (jobs || /^(jobs?|careers?|recruitment|apply)\./i.test(u.hostname) || /^apply( now)?$/i.test(label)) external.add(u.href);
      continue;
    }
    if (jobs) careers.add(u.href);
    else if (/contact|find.us|location|visit.us|footer|get.in.touch|directions|where.to.find/i.test(cue)) contacts.add(u.href);
    else if (/what.?s.?on|events?|festival|refurb|opening/i.test(cue)) events.add(u.href);
  }
  const buckets = [[...contacts], [...careers], [...events]];
  const links = [...buckets.map(b => b[0]).filter(Boolean), ...buckets.flatMap(b => b.slice(1))];
  return { links, external: [...external] };
}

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
    mapped = false,
    street,
    deep = false,
    linkedOnly = false,
    near = "London",
    at,
    skip,
  }: {
    timeoutMs?: number;
    website?: string;
    mapped?: boolean;
    street?: string;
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
  const attempt = website ? await homePage(website, deadline) : undefined;
  if (attempt && typeof attempt.result === "string") return { contact: { failure: attempt.result }, people: [] };
  const known = attempt?.result && typeof attempt.result !== "string" ? attempt.result : null;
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
    const fromMap = mapped && home === known && forms.some(f => names(home.html, f));
    if (!fromMap && homeAddress && cleanPostcode(near) && homeAddress.postcode !== cleanPostcode(near) &&
        !squash(textOf(home.html)).includes(squash(near))) continue;
    if (!fromMap && !homeAddress && !inLondon(textOf(home.html)) && !placeless(textOf(home.html)) && !multiSite(company)) continue;
    const pageDeadline = deadline - 700;
    const direct = venueLinks(home).links;
    const links = [...new Set([...direct, ...usefulLinks(home, deep)])];
    // Start with pages actually linked by the venue.
    const linked = links.filter(l => home.html.includes(new URL(l).pathname));
    // Nightly: contact and team pages the home page doesn't link to, from the sitemap.
    if (deep && !linkedOnly && !linked.some(l => /career|jobs|what-?s-?on|events/.test(l))) {
      for (const l of await sitemapLinks(home, deadline)) if (!links.includes(l)) links.unshift(l);
    }
    const priority = /career|vacanc|jobs|work-with|join-us|what-?s-?on|events|contact|refurb|opening/i;
    const weight = (u: string) => 4 * Number(direct.includes(u)) + Number(priority.test(u)) + 2 * Number(linked.includes(u));
    links.sort((a,b) => weight(b) - weight(a));
    const host = new URL(home.url).hostname.replace(/^www\./, "");
    const read = (await inTurn((linkedOnly ? direct : links).slice(0, linkedOnly ? 3 : deep ? 5 : 3), 1, (p) => page(p, pageDeadline, 5000, true)))
      .filter((p): p is Page => !!p && new URL(p.url).hostname.replace(/^www\./, "") === host);
    // Cross-domain careers links require an explicit review of the host's terms.
    const approved = new Set((process.env.CAREERS_HOSTS ?? "").split(",").filter(Boolean));
    const careers = new Set<string>();
    if (deep && (!linkedOnly || approved.size)) for (const p of [home, ...read]) {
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
    const codes = new Set((plainAll.toUpperCase().match(UK_POSTCODE) ?? []).map(cleanPostcode));
    const address = addressIn(html);
    if (address) codes.add(address.postcode);
    const group = multiSite(company) || codes.size > 1 || /\b(?:our (?:locations|branches|restaurants|hotels|pubs)|find a (?:hotel|pub|restaurant)|across our (?:sites|venues))\b/i.test(plainAll);
    const exactStreet = fromMap && street && /^\d/.test(street) && squash(street).length >= 7 && squash(plainAll).includes(squash(street)) && londonOk;
    // Map postcodes are often one door out. The venue's own mapped site, naming it, with a single
    // address in the same postcode sector (W1U 1DU and W1U 1DS) is the same place.
    const nextDoor = fromMap && !!expected && codes.size === 1 && [...codes][0]?.slice(0, -2) === expected.slice(0, -2);
    const matchesPlace = expected ? codes.has(expected) || nextDoor || (!codes.size && exactStreet)
      : londonOk && (!group || !!exactStreet);
    // A guessed domain can belong to a firm whose staff canteen is on the hygiene register.
    if (!fromMap && home !== known && !place && !osm && textOf(home.html).length > 400 && !/\b(menu|restaurant|food|coffee|caf[eé]|bar|pub|kitchen|drinks?|cocktails?|catering|hotel|rooms|club|venue|pizza|bakery|takeaway)\b/i.test(textOf(home.html))) continue;
    if (!fromMap && /\b(martial arts|fitness (?:studio|classes)|gym membership|personal training|soft play)\b/i.test(textOf(home.html))) continue;
    if (/\b(healthcare (?:software|platform|teams)|\bNHS (?:staff|teams|trusts))\b/i.test(textOf(home.html))) continue;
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
    const central = new Set<string>();
    // A page for this venue on its owner's site: a hotel's bar, a group's branch.
    const sharedSite = here.pathname.length > 1 && !domainNamed(here.hostname, company);
    const venueInbox = (e: string) => squash(e.split("@")[0]).length >= 4 && forms.includes(squash(e.split("@")[0]));
    const localInbox = (e: string) => {
      if (!onDomain(e) || host === "sites.google.com") return false;
      const local = e.split("@")[0];
      const branch = local.match(/\b(?:soho|shoreditch|brixton|mayfair|camden|battersea|chelsea|kensington|richmond|islington|waterloo|hackney|stratford|croydon|hammersmith)\b/i)?.[0];
      if (branch && !squash(company + " " + street + " " + here.pathname).includes(branch)) return false;
      if (!group) return true;
      // A phone book of branches isn't evidence. Require the address in the
      // same local block as this inbox, or explicitly UK-wide recruitment.
      if (/^(?:uk[.-]?)?(?:careers|recruitment|jobs|hr)(?:[.-]?uk)?$/.test(local) &&
          (/uk/.test(local) || /\b(?:group recruitment|all (?:our )?(?:sites|venues|branches)|uk recruitment)\b/i.test(plainAll))) {
        central.add(e);
        return true;
      }
      if (!expected) return false;
      // An inbox named after this branch (mayfair@ for Bocconcino Mayfair).
      const named = squash(local.replace(/^(?:info|hello|reservations?|bookings?|events?|contact)[._-]?/i, ""));
      if (named.length >= 4 && squash(company).endsWith(named)) return true;
      // A small business with every site in London runs them from one general inbox: right for this
      // venue too, and marked as shared.
      const allCodes = [...codes].filter((c): c is string => !!c);
      if (codes.has(expected) && allCodes.length <= 4 && allCodes.every(c => /^(?:EC|WC|E|N|NW|SE|SW|W|BR|CR|DA|EN|HA|IG|KT|RM|SM|TW|UB)\d/.test(c)) &&
          !multiSite(company) && ours(home) && /^(?:info|hello|hi|enquir(?:y|ies)|contact(?:us)?|office|admin|team|mail|general|events?|careers?|jobs?|recruitment|hr|manager)$/.test(local.replace(/[._-]/g, ""))) {
        central.add(e);
        return true;
      }
      return [home, ...read].some(p => {
        const blocks = p.html.split(/<\/(?:article|section|li|address|tr)>/i);
        return blocks.some(b => {
          if (!b.toLowerCase().includes(e)) return false;
          const text = textOf(b).toUpperCase();
          const pcs = new Set((text.match(UK_POSTCODE) ?? []).map(cleanPostcode));
          return pcs.size === 1 && pcs.has(expected) && text.length < 1200;
        });
      });
    };
    // A group's careers page lists every branch: keep a job only when it says it is at this one.
    const manyBranches = multiSite(company) || codes.size > 2;
    const atThisBranch = (j: Job) => {
      if (!manyBranches || (here.pathname.length > 1 && j.url.startsWith(here.origin + here.pathname))) return true;
      const near = squash(j.context ?? "");
      return !!near && (forms.some(f => near.includes(f)) && !multiSite(company) || !!expected && near.includes(squash(expected)) || !!street && squash(street).length >= 7 && near.includes(squash(street)));
    };
    let candidates = usable(emails).filter(localInbox)
      .sort((a, b) => Number(sharedSite && venueInbox(b)) - Number(sharedSite && venueInbox(a)) || Number(central.has(a)) - Number(central.has(b)));
    // The owner's general inbox reaches the right people, but it is not the venue's own.
    if (sharedSite) for (const e of candidates) if (!venueInbox(e)) central.add(e);
    // Only a published same-domain map address can supplement the site.
    if (!candidates.length && deep && !website) candidates = fits([(await askOsm())?.email ?? ""].filter(Boolean)).filter(localInbox);

    // Drop addresses whose domain can't receive mail; the next best on a working domain is used.
    const working = (await allDeliverable(candidates, deadline)).slice(0, 5);
    const plain = textOf(html);

    const siteFacts = { companyNumber: companyNumberIn(plain), agency: agencySite(plain), eventStaffing: EVENT_STAFFING.test(plain.slice(0, 20_000)) && agencySite(plain), ...(address && (!group || address.postcode === expected) ? { address } : {}) };
    const email = working[0];
    const site = here.pathname.length > 1 ? here.origin + here.pathname : here.origin;
    return {
      contact: Object.fromEntries(
        Object.entries({ website: site, email, central: email && central.has(email), mailDomain: email?.split("@")[1], emailUrl: email && [home, ...read].find(p => emailsIn(p.html).includes(email))?.url, emails: working.length > 1 ? working : undefined, phone: found.phone ?? place?.phone ?? osm?.phone, instagram, linkedin }).filter(([, v]) => v),
      ) as Contact,
      people: people.map(p => p.email && !working.includes(p.email) ? { ...p, email: undefined } : p),
      reasons: [home, ...read].flatMap(p => announcementsIn(p.html, p.url, Date.now(), expected || undefined, company, sharedSite)),
      jobs: [...new Map([home, ...read, ...jobPages.filter(p => forms.some(f => squash(textOf(p.html)).includes(f)))].flatMap((p) => jobsIn(p.html, p.url)).filter(atThisBranch).map((j) => [j.title.toLowerCase(), j])).values()],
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
