import type { Contact, Person } from "./types.ts";

// Finds a venue's website, then reads its own pages for an email, phone and the people who run it.
// No search API: the domain is guessed from the name and accepted only if the site names the venue.
// Results are shown as "please check". Emails are only ever on the venue's own domain.

// Best first: people who hire, then the manager, then the general inbox.
const PREFERRED = [
  "hr", "recruitment", "careers", "jobs", "people", "talent", "gm", "manager", "generalmanager", "operations", "events",
  "privatehire", "info", "hello", "enquiries", "enquiry", "contact", "reservations", "bookings",
];

// Roles worth asking for when offering staff. The order is the order of preference.
const ROLES = [
  "HR Manager", "People Manager", "Recruitment Manager", "General Manager", "Operations Manager", "Hotel Manager",
  "Restaurant Manager", "Venue Manager", "Bar Manager", "Head Chef", "Executive Chef", "Owner", "Co-Founder", "Founder",
];
const ROLE_RE = ROLES.map((r) => r.replace(/-/g, "[- ]?")).join("|");
const NAME = "([A-Z][a-z'’-]{1,20}(?: [A-Z][a-z'’-]{1,20}){1,2})";
// "Maria Rossi, General Manager" or "General Manager: Maria Rossi"
const NAME_THEN_ROLE = new RegExp(`${NAME}\\s*(?:[,|–—-]|\\bis\\b(?: our| the)?)\\s*(${ROLE_RE})\\b`, "g");
const ROLE_THEN_NAME = new RegExp(`\\b(${ROLE_RE})\\s*[:|–—-]\\s*${NAME}`, "g");
const NOT_A_NAME = /\b(Our|The|Meet|About|Contact|Head|General|Private|Book|Menu|Team|London|Restaurant|Hotel|Bar|Kitchen)\b/;

const SUFFIX = /\b(ltd|limited|plc|llp|group|uk|t\/a.*)$/;
export function domainGuesses(company: string, deep = false): string[] {
  const name = company
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\b(ltd|limited|plc|llp|group|uk)\b/g, "")
    .replace(SUFFIX, "")
    .replace(/[^a-z0-9 ]/g, "")
    .trim();
  const joined = name.replace(/\s+/g, "");
  if (joined.length < 4) return [];
  const forms = [joined, name.replace(/\s+/g, "-"), joined.replace(/^the/, "")];
  if (deep) forms.push(`${joined}london`, `${joined.replace(/^the/, "")}london`);
  const tlds = deep ? ["co.uk", "com", "london", "uk"] : ["co.uk", "com"];
  return [...new Set(forms)].flatMap((f) => tlds.map((t) => `${f}.${t}`));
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

export function extract(html: string, domain: string): { email?: string; phone?: string; people: Person[]; instagram?: string } {
  const bare = domain.replace(/^www\./, "");
  const ld = jsonLd(html);
  const raw = [
    // Bounded lengths keep this linear: long base64 blobs in a page would otherwise take minutes.
    ...[...html.matchAll(/(?<![a-z0-9._+-])[a-z0-9._+-]{1,64}@[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){1,4}/gi)].map((m) => m[0]),
    ...[...html.matchAll(/data-cfemail=["']([0-9a-f]+)["']/gi)].map((m) => decodeCfEmail(m[1])),
    // "info [at] venue [dot] co [dot] uk"
    ...[...textOf(html).matchAll(/(?<![a-z0-9._+-])([a-z0-9._+-]{1,64}) ?[[(] ?at ?[\])] ?([a-z0-9-]{1,63}(?: ?[[(] ?dot ?[\])] ?[a-z0-9-]{1,63}){1,4})/gi)].map(
      (m) => `${m[1]}@${m[2].replace(/ ?[[(] ?dot ?[\])] ?/gi, ".")}`,
    ),
    ...ld.map((x) => x.email).filter((e) => typeof e === "string").map((e: string) => e.replace(/^mailto:/i, "")),
  ];
  const emails = raw
    .map((e) => e.toLowerCase().trim())
    // Only addresses on the venue's own domain: third-party addresses are never emailed.
    .filter((e) => e.endsWith(`@${bare}`) || e.endsWith(`.${bare}`))
    .filter((e) => !/\.(png|jpe?g|gif|webp|svg)$/.test(e));
  const rank = (e: string) => {
    const i = PREFERRED.indexOf(e.split("@")[0].replace(/[._-]/g, ""));
    return i < 0 ? PREFERRED.length : i;
  };
  const tel =
    html.match(/href=["']tel:([+\d\s().%-]{9,})["']/i)?.[1] ??
    ld.map((x) => x.telephone).find((t) => typeof t === "string" && /\d{6,}/.test(t.replace(/\D/g, "")));
  const insta = html.match(/https?:\/\/(?:www\.)?instagram\.com\/([a-z0-9._]{2,30})\/?["'?]/i)?.[1];
  return {
    email: [...new Set(emails)].sort((a, b) => rank(a) - rank(b))[0],
    phone: tel ? decodeURIComponent(tel).trim() : undefined,
    people: peopleIn(html, ld),
    instagram: insta && !/^(p|explore|accounts|reel)$/.test(insta) ? `https://instagram.com/${insta}` : undefined,
  };
}

/** Named managers on the venue's own pages, best role first, at most 3. */
export function peopleIn(html: string, ld = jsonLd(html)): Person[] {
  const found = new Map<string, string>();
  const add = (name: string, role: string) => {
    // "Maria Rossi Our" (the next heading's first word): keep the words before the stop word.
    const words = name.trim().split(" ");
    const stop = words.findIndex((w) => NOT_A_NAME.test(w));
    name = (stop < 0 ? words : words.slice(0, stop)).join(" ");
    if (name.split(" ").length >= 2 && !found.has(name)) found.set(name, role.replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase()));
  };
  for (const x of ld) {
    if (x["@type"] === "Person" && typeof x.name === "string" && typeof x.jobTitle === "string") {
      const role = ROLES.find((r) => new RegExp(r.replace(/-/g, "[- ]?"), "i").test(x.jobTitle));
      if (role) add(x.name, role);
    }
  }
  const text = textOf(html);
  for (const m of text.matchAll(NAME_THEN_ROLE)) add(m[1], m[2]);
  for (const m of text.matchAll(ROLE_THEN_NAME)) add(m[2], m[1]);
  const order = (role: string) => {
    const i = ROLES.findIndex((r) => r.toLowerCase() === role.toLowerCase().replace(/ /g, " "));
    return i < 0 ? ROLES.length : i;
  };
  return [...found]
    .sort((a, b) => order(a[1]) - order(b[1]))
    .slice(0, 3)
    .map(([name, role]) => ({ name, role, source: "venue website" }));
}

// Only plain public websites: no IP addresses, local names or odd ports.
export function safeUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && !u.port && /\.[a-z]{2,}$/i.test(u.hostname) && !/^[\d.]+$|localhost|\.local$|\.internal$/i.test(u.hostname);
  } catch {
    return false;
  }
}

async function page(url: string, signal: AbortSignal): Promise<{ html: string; url: string } | null> {
  if (!safeUrl(url)) return null;
  try {
    const res = await fetch(url, { signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; StaffScout)" } });
    if (!res.ok || !res.headers.get("content-type")?.includes("text/html") || !safeUrl(res.url)) return null;
    return { html: (await res.text()).slice(0, 500_000), url: res.url };
  } catch {
    return null;
  }
}

const squash = (s: string) => s.toLowerCase().replace(/&amp;|&/g, "and").replace(/[^a-z0-9]/g, "");

/** Does this page belong to the venue? Its title or site name must carry the name. */
function names(html: string, wanted: string): boolean {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const site = html.match(/property=["']og:site_name["'][^>]*content=["']([^"']+)/i)?.[1] ?? "";
  return squash(title).includes(wanted) || squash(site).includes(wanted);
}

// Pages worth reading on a venue site, found by the link's address or its words.
const USEFUL = /contact|about|careers|jobs|work-with-us|join|team|people|find-us|private|events/i;
const FALLBACK = ["/contact", "/contact-us", "/about", "/about-us", "/careers"];

export type Research = { contact: Contact; people: Person[] };

// Listing, booking and social sites: they name the venue but are not its own website.
const DIRECTORY =
  /(tripadvisor|opentable|sevenrooms|resy|thefork|designmynight|squaremeal|timeout|yelp|google|facebook|instagram|tiktok|twitter|x\.com|linkedin|wikipedia|booking\.com|hotels\.com|expedia|trivago|agoda|deliveroo|ubereats|just-?eat|companieshouse|company-information|food\.gov\.uk|endole|bizdb|yell\.com|thetimes|standard\.co\.uk|hardens|michelin|eventbrite|skiddle|fatsoma|ticketmaster|indeed|reed|totaljobs|caterer)/i;

/**
 * The venue's own website from a web search, when guessing fails. Optional: needs BRAVE_SEARCH_API_KEY
 * (Brave's free monthly credit covers about 1,000 searches). Only used by the nightly job.
 */
export async function searchWebsite(company: string, near = "London", timeoutMs = 5000): Promise<string | undefined> {
  const key = process.env.BRAVE_SEARCH_API_KEY;
  if (!key) return undefined;
  try {
    const params = new URLSearchParams({ q: `"${company}" ${near}`, country: "gb", count: "8" });
    const res = await fetch(`https://api.search.brave.com/res/v1/web/search?${params}`, {
      headers: { "X-Subscription-Token": key, accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return undefined;
    const json = (await res.json()) as { web?: { results?: { url: string }[] } };
    const hit = (json.web?.results ?? []).map((r) => r.url).find((u) => safeUrl(u) && !DIRECTORY.test(new URL(u).hostname));
    return hit ? new URL(hit).origin : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Website, email, phone and named managers for a venue. `deep` (the nightly job) tries more domain
 * guesses and reads more pages; the live chat keeps it quick. `website`, when a source already
 * knows it, is used instead of guessing.
 */
export async function research(
  company: string,
  { timeoutMs = 6000, website, deep = false, near }: { timeoutMs?: number; website?: string; deep?: boolean; near?: string } = {},
): Promise<Research> {
  const none = { contact: {}, people: [] };
  if (process.env.CONTACT_LOOKUP === "off") return none;
  const signal = AbortSignal.timeout(timeoutMs);
  const wanted = squash(company.replace(/\b(ltd|limited|plc|llp|group|uk)\b/gi, "").replace(/\bt\/a\b.*$/i, ""));
  const known = website ? await page(website, signal) : null;
  const homes = known ? [known] : await Promise.all(domainGuesses(company, deep).map((d) => page(`https://www.${d}`, signal)));
  // UK site first. The name must appear, which rules out parked and unrelated domains.
  let home = known ?? homes.find((h) => h && names(h.html, wanted));
  if (!home && deep) {
    // Nightly only: ask a search engine, and still insist the page names the venue.
    const found = await searchWebsite(company, near);
    const p = found ? await page(found, signal) : null;
    if (p && names(p.html, wanted)) home = p;
  }
  if (!home) return none;
  const origin = new URL(home.url).origin;
  const domain = new URL(home.url).hostname;
  const links = [...home.html.matchAll(/href=["']([^"'#]+)["']/gi)]
    .map((m) => {
      try {
        return new URL(m[1], origin);
      } catch {
        return null;
      }
    })
    .filter((u): u is URL => !!u && u.origin === origin && USEFUL.test(u.pathname))
    .map((u) => u.origin + u.pathname);
  const paths = [...new Set([...links, ...FALLBACK.map((p) => origin + p)])].slice(0, deep ? 8 : 4);
  const more = await Promise.all(paths.map((p) => page(p, signal)));
  const html = [home, ...more].map((p) => p?.html ?? "").join("\n");
  const { people, instagram, ...found } = extract(html, domain);
  return {
    contact: Object.fromEntries(Object.entries({ website: origin, ...found, instagram }).filter(([, v]) => v)) as Contact,
    people,
  };
}

/** The quick lookup used by the chat. */
export async function findContact(company: string, timeoutMs = 6000, website?: string): Promise<Contact> {
  return (await research(company, { timeoutMs, website })).contact;
}
