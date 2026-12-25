import type { Lead } from "@/lib/types.ts";
import { eventPlace, FRESH_AD_DAYS, noticeOf } from "../../../../lib/reason.ts";
import type { Pt } from "@/lib/tiles.ts";

// Plain helpers shared by server and client components.
export const SECTOR: Record<Lead["sector"], string> = { hotel: "Hotel", restaurant: "Restaurant", events: "Events", security: "Security", other: "Venue" };
export const directions = (p: Pt) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`;
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
/** A scraped link, only if it is an ordinary web address (never javascript:, data: and the like). */
export function webHref(url?: string): string | undefined {
  try {
    // A bare "www.venue.co.uk" (as OpenStreetMap sometimes has it) is a web address too.
    const raw = (url ?? "").trim();
    const u = new URL(/^[\w-]+(\.[\w-]+)+(\/|$)/.test(raw) ? `https://${raw}` : raw);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}
export function kms(d?: number) {
  if (d == null) return "";
  return d < 1 ? `${Math.round(d * 1000)} m away` : `${d.toFixed(1)} km away`;
}

// Plain-English lines for venue cards. The score is never shown; it only sets the order.
const DAY = 864e5;
const plainRole = (title: string) => title.replace(/\(.*?\)/g, "").replace(/\s+-.*$/, "").trim().toLowerCase();
const and = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0] ?? "");
function posted(at: number, now: number, observed?: boolean) {
  const d = Math.max(0, Math.floor((now - at) / DAY));
  if (observed) return d === 0 ? "First seen today." : d === 1 ? "First seen yesterday." : d <= 14 ? `First seen ${d} days ago.` : "";
  return d === 0 ? "Posted today." : d === 1 ? "Posted yesterday." : d <= 14 ? `Posted in the last ${d} days.` : "";
}

/** One plain sentence on why this venue is worth contacting now. */
export function whyNow(l: Pick<Lead, "signals" | "subcontract" | "why" | "roles">, now = Date.now()): string {
  const sig = l.signals ?? [];
  if (l.subcontract) return "An event staffing firm that's hiring now. You could supply them as a subcontractor.";
  const ads = sig.filter((s) => s.kind === "hiring");
  const titles = ads.length ? ads.map((s) => s.title) : l.roles;
  if (titles.length) {
    const roles = [...new Set(titles.map(plainRole).filter(Boolean))].slice(0, 2);
    const n = Math.max(ads.length, 1);
    const latest = [...ads].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    const newest = ads.length ? Math.max(...ads.map((s) => Date.parse(s.at))) : NaN;
    if (Number.isFinite(newest) && now - newest > FRESH_AD_DAYS * DAY)
      return `Was advertising for ${and(roles)} on ${new Date(newest).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Europe/London" })}. It may be filled by now.`;
    return `Advertising ${n === 1 ? "a job" : `${n} jobs`} right now: ${and(roles)}.${Number.isFinite(newest) && posted(newest, now) ? ` ${posted(newest, now, latest?.observed)}` : ""}`;
  }
  const notice = sig.map(noticeOf).find(Boolean);
  if (notice === "refurbishment") return "Its website mentions closing for refurbishment, so it may need staff when the work is finished.";
  if (notice) return `Its website mentions ${{ opening: "a new opening", reopening: "reopening", reopened: "having reopened" }[notice]}, so it may need extra staff.`;
  if (sig.some((s) => s.kind === "new" && s.source === "fsa")) return "Waiting for its first food hygiene inspection, so it may be opening or have a new owner.";
  if (sig.some((s) => s.kind === "new" && s.source === "companies-house")) return "A newly registered business, so it may be building a team.";
  const events = sig.filter((s) => s.kind === "event" && Date.parse(s.at) >= now - DAY && Date.parse(s.at) < now + 30 * DAY).length;
  if (events) return `Has ${events === 1 ? "an event" : `${events} events`} in the next month.`;
  if (sig.some((s) => s.kind === "venue" && eventPlace(s.title))) return "An event venue, so it may need extra staff on busy days.";
  if (sig.some((s) => s.kind === "new")) return "There is a recent update about this venue. Check it before you write.";
  return l.why ? `${l.why.charAt(0).toUpperCase()}${l.why.slice(1)}.` : sig.length ? "No recent sign that it needs staff." : "";
}

/** "Restaurant in Soho" */
export const placeLine = (l: Pick<Lead, "sector" | "location">) => `${SECTOR[l.sector]} in ${l.location.split(",")[0]}`;

/** The four stages shown to the agency; the stored status values stay as they are. */
export type Stage = "todo" | "contacted" | "talking" | "done";
export const STAGE_OF: Record<Lead["status"], Stage> = { new: "todo", drafted: "todo", contacted: "contacted", replied: "talking", meeting: "talking", won: "done", lost: "done" };
export const STAGE_LABEL: Record<Stage, string> = { todo: "To contact", contacted: "Contacted", talking: "Talking", done: "Done" };
export const STATUS_LABEL: Record<Lead["status"], string> = { new: "To contact", drafted: "Message ready", contacted: "Contacted", replied: "Replied", meeting: "Meeting", won: "Won", lost: "Not now" };
