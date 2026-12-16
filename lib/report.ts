import type { Contact, Person } from "./types.ts";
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
