import type { Contact } from "./types.ts";

// Best-effort lookup with no search API: guess the venue's domain from its name and
// accept it only if the homepage names the venue. Results are shown as "please check".
const PREFERRED = ["hr", "recruitment", "careers", "gm", "info", "reservations", "hello", "enquiries", "bookings"];

export function domainGuesses(company: string): string[] {
  const name = company
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\b(ltd|limited|plc|llp|group|uk)\b/g, "")
    .replace(/[^a-z0-9 ]/g, "")
    .trim();
  const joined = name.replace(/\s+/g, "");
  if (joined.length < 4) return [];
  const forms = [...new Set([joined, name.replace(/\s+/g, "-"), joined.replace(/^the/, "")])];
  return forms.flatMap((f) => [`${f}.co.uk`, `${f}.com`]);
}

export function extract(html: string, domain: string): { email?: string; phone?: string } {
  const bare = domain.replace(/^www\./, "");
  const emails = [...html.matchAll(/[a-z0-9._+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+/gi)]
    .map((m) => m[0].toLowerCase())
    // Only addresses on the venue's own domain: third-party addresses are never emailed.
    .filter((e) => e.endsWith(`@${bare}`));
  const rank = (e: string) => {
    const i = PREFERRED.indexOf(e.split("@")[0]);
    return i < 0 ? PREFERRED.length : i;
  };
  const tel = html.match(/href=["']tel:([+\d\s().%-]{9,})["']/i)?.[1];
  return {
    email: [...new Set(emails)].sort((a, b) => rank(a) - rank(b))[0],
    phone: tel ? decodeURIComponent(tel).trim() : undefined,
  };
}

async function page(url: string, signal: AbortSignal): Promise<{ html: string; url: string } | null> {
  try {
    const res = await fetch(url, { signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; StaffScout)" } });
    if (!res.ok || !res.headers.get("content-type")?.includes("text/html")) return null;
    return { html: (await res.text()).slice(0, 500_000), url: res.url };
  } catch {
    return null;
  }
}

const squash = (s: string) => s.toLowerCase().replace(/&amp;|&/g, "and").replace(/[^a-z0-9]/g, "");

/** `website`, when a source already knows it, is used instead of guessing the domain. */
export async function findContact(company: string, timeoutMs = 6000, website?: string): Promise<Contact> {
  if (process.env.CONTACT_LOOKUP === "off") return {};
  const signal = AbortSignal.timeout(timeoutMs);
  const wanted = squash(company.replace(/\b(ltd|limited|plc|llp|group|uk)\b/gi, ""));
  const known = website && /^https?:\/\//.test(website) ? await page(website, signal) : null;
  const homes = known ? [known] : await Promise.all(domainGuesses(company).map((d) => page(`https://www.${d}`, signal)));
  // UK site first. The title must carry the name, which rules out parked and unrelated domains.
  const home = known ?? homes.find((h) => h && squash(h.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").includes(wanted));
  if (!home) return {};
  const origin = new URL(home.url).origin;
  const domain = new URL(home.url).hostname;
  const more = await Promise.all(["/contact", "/contact-us", "/about"].map((p) => page(origin + p, signal)));
  const html = [home, ...more].map((p) => p?.html ?? "").join("\n");
  return { website: origin, ...extract(html, domain) };
}
