import type { Venue, Contact, Person } from "./types.ts";
import { checkedEmail, evidence, researchSource, reachable } from "./venues.ts";
import { km, LONDON } from "./geo.ts";
import { signalsOf } from "./licensed.ts";

import { ukPhone } from "./contacts.ts";
import { whoToAsk } from "./people.ts";

// What research gives an agency for each venue, and the share of venues with each, so two
// versions of the research (or the store before and after) can be compared on the same venues.

export type Outcome = {
  name: string;
  /** Expected to be a rival staffing or guarding firm (for checking the filter). */
  rival?: boolean;
  website?: string;
  contact: Contact;
  people: Person[];
  /** The venue's own address, from its site or Google Maps. */
  address?: string;
  /** Research said it is a staffing, recruitment or guarding business. */
  flaggedRival?: boolean;
};

export type Summary = {
  venues: number;
  website: number;
  named: number;
  namedEmail: number;
  email: number;
  phone: number;
  address: number;
  ready: number;
  rivals: number;
  rivalsCaught: number;
  clientsWronglyFlagged: number;
};

export function summarise(outcomes: Outcome[]): Summary {
  const clients = outcomes.filter((o) => !o.rival);
  const rivals = outcomes.filter((o) => o.rival);
  const count = (f: (o: Outcome) => boolean) => clients.filter(f).length;
  return {
    venues: clients.length,
    website: count((o) => !!o.website),
    named: count((o) => whoToAsk(o.people).length > 0),
    namedEmail: count((o) => whoToAsk(o.people).some((p) => !!p.email)),
    email: count((o) => !!o.contact.email),
    phone: count((o) => !!ukPhone(o.contact.phone)),
    address: count((o) => !!o.address),
    ready: count((o) => !!o.contact.email && !!ukPhone(o.contact.phone) && !!o.address),
    rivals: rivals.length,
    rivalsCaught: rivals.filter((o) => o.flaggedRival).length,
    clientsWronglyFlagged: count((o) => !!o.flaggedRival),
  };
}

const pct = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : "–");

/** A Markdown table comparing two summaries ("before" and "after"). */
export function compare(before: Summary, after: Summary): string {
  const rows: [string, keyof Summary][] = [
    ["Website found", "website"],
    ["Named GM / hiring person", "named"],
    ["…with their own email", "namedEmail"],
    ["Any usable email", "email"],
    ["UK phone", "phone"],
    ["Venue's own address", "address"],
    ["Ready to work (email + phone + address)", "ready"],
  ];
  const n = after.venues;
  const lines = [
    `| ${n} London venues | Before | After |`,
    "|---|---|---|",
    ...rows.map(([label, k]) => `| ${label} | ${before[k]} (${pct(before[k] as number, before.venues)}) | ${after[k]} (${pct(after[k] as number, n)}) |`),
  ];
  if (after.rivals) {
    lines.push(`| Rival agencies caught (of ${after.rivals}) | ${before.rivalsCaught} | ${after.rivalsCaught} |`);
    lines.push(`| Real venues wrongly flagged as rivals | ${before.clientsWronglyFlagged} | ${after.clientsWronglyFlagged} |`);
  }
  return lines.join("\n");
}

/** Reservoir sampling keeps memory bounded and gives every ready venue the same chance. */
export function supplyReport(random = Math.random) {
  const bySource: Record<string, number> = {};
  const byReason: Record<string, number> = {};
  const bySector: Record<string, number> = {};
  const excluded: Record<string, number> = {};
  const count = (map: Record<string, number>, k: string) => map[k] = (map[k] ?? 0) + 1;
  const sample: Venue[] = [];
  const failures: Record<string, number> = {};
  const totals = { venues: 0, central: 0, failures, researched: 0, checkedEmail: 0, ready: 0, bySource, byReason, bySector, excluded };
  function add(v: Venue) {
    totals.venues++;
    if (v.contact?.failure) count(failures, v.contact.failure);
    if (v.contact?.checkedAt) totals.researched++;
    if (checkedEmail(v)) totals.checkedEmail++;
    if (v.lat == null || v.lon == null || km(LONDON, { lat: v.lat, lon: v.lon }) > 25) return count(excluded, "outside or unlocated");
    if (!researchSource(v)) return count(excluded, "not a prospect");
    if (v.placeFrom !== "premises" || !v.address?.trim()) return count(excluded, "no premises address");
    if (!v.contact?.checkedAt) return count(excluded, "awaiting research");
    if (!checkedEmail(v)) return count(excluded, "no current checked email");
    if (!reachable(v)) return count(excluded, "no current linked reason");
    for (const source of new Set(signalsOf(v).map(s => s.source))) count(bySource, source);
    for (const kind of new Set(evidence(v).map(s => s.kind))) count(byReason, kind);
    count(bySector, v.sector);
    if (v.contact?.central) totals.central++;
    const n = ++totals.ready;
    const index = n <= 30 ? n - 1 : Math.floor(random() * n);
    if (index < 30) sample[index] = v;
  }
  return { add, totals, sample: () => sample.map(v => ({
    id: v.id, name: v.name, address: v.address, postcode: v.postcode, website: v.contact?.website,
    email: v.contact?.email, emailUrl: v.contact?.emailUrl, reasons: evidence(v),
  })) };
}
