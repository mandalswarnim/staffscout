import { db } from "./db.ts";
import { access, type Access } from "./billing.ts";
import { LONDON } from "./geo.ts";
import { isLead, reachable, venueToLead } from "./venues.ts";
import { needsProfile } from "./profile.ts";
import { foundSince, progressOf, trendOf, type Day, type Progress } from "./overview.ts";
import type { Contact, Lead, Org } from "./types.ts";

// What the dashboard shows a member: today's best venues from the nightly store, their own last
// search and the agency's pipeline. Contacts and people are included only while the agency has
// access (trial or paid), and only for signed-in members of that agency.

export type LeadView = Omit<Lead, "known" | "contact"> & { contact?: Contact };
export type Dash = {
  access: Access;
  today: LeadView[];
  venues: LeadView[];
  pipeline: LeadView[];
  draft: { company: string; text: string } | null;
  /** The names messages are signed with; `ready` is false while either is missing or a placeholder. */
  profile: { ready: boolean; name: string; senderName: string; canEdit: boolean };
  /** Whether this member has connected iMessage, and the shared StaffScout number to text. */
  imessage: { linked: boolean; number: string };
  /** Venues needing staff per day, last 14 days; venues found in the last day; pipeline progress. */
  trend: Day[];
  found: number;
  /** Venues that need staff but still lack an email, phone or address: shown once research finds them. */
  researching: number;
  progress: Progress;
};

export async function dashboard(me: { org: Org; userId: string; isAdmin?: boolean }, now = Date.now()): Promise<Dash> {
  const a = access(me.org, now);
  const [s, pipeline, near, linked] = await Promise.all([
    db().getSearch(me.org.id, me.userId),
    db().pipeline(me.org.id),
    db().venuesNear(LONDON, 25, 2000),
    db().isLinked(me.userId, me.org.id),
  ]);
  const byId = new Map(pipeline.map((l) => [l.id, l]));
  const view = ({ known, contact, ...l }: Lead): LeadView => {
    const merged = { ...known, ...contact };
    const { checkedAt: _c, v: _v, ...shown } = merged;
    return a.ok
      ? { ...l, status: byId.get(l.id)?.status ?? l.status, contact: Object.keys(shown).length ? shown : undefined }
      : { ...l, status: byId.get(l.id)?.status ?? l.status, people: undefined };
  };
  // The chart counts every venue that needs staff; the list shows only venues with an email, a
  // phone and their own address, so anything there can be pitched or called straight away.
  const leads = near.filter(isLead);
  const ready = leads.filter(reachable);
  const today = ready.map((v) => venueToLead(v, now)).sort((x, y) => y.score - x.score).slice(0, 30);
  const selected = s.selected ? byId.get(s.selected) : undefined;
  const latest = selected?.draft ? selected : [...pipeline].reverse().find((l) => l.draft);
  return {
    access: a,
    today: today.map(view),
    venues: s.leads.map(view),
    pipeline: pipeline.map(view),
    draft: latest ? { company: latest.company, text: latest.draft! } : null,
    profile: { ready: !needsProfile(me.org), name: me.org.name, senderName: me.org.senderName, canEdit: !!me.isAdmin },
    imessage: { linked, number: process.env.LINQ_PHONE_NUMBER ?? "" },
    trend: trendOf(leads, now),
    found: foundSince(leads, now),
    researching: leads.length - ready.length,
    progress: progressOf(pipeline, now),
  };
}
