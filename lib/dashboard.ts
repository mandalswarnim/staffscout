import { db, type VenueOverview } from "./db.ts";
import { access, type Access } from "./billing.ts";
import { blockedEmails, usableFor, usablePeopleFor, withStops } from "./donotemail.ts";
import { followUpDue, nextFollowUp } from "./followup.ts";
import { licensedKey } from "./licensed.ts";
import { venueToLead } from "./venues.ts";
import { replyStats, type ReplyStats } from "./replies.ts";
import { needsProfile } from "./profile.ts";
import { londonDay, progressOf, type Day, type Progress } from "./overview.ts";
import type { Contact, Lead, Org, Venue } from "./types.ts";
import { createHash } from "node:crypto";

// What the dashboard shows a member: today's best venues from the nightly store, their own last
// search and the agency's pipeline. Contacts and people are included only while the agency has
// access (trial or paid), and only for signed-in members of that agency.

export type LeadView = Omit<Lead, "known" | "contact" | "sends" | "doNotEmail"> & {
  contact?: Contact;
  /** Days since it was contacted, when a follow-up is due; and when the next one is. */
  due?: number;
  next?: string;
};
export type Dash = {
  access: Access;
  today: LeadView[];
  venues: LeadView[];
  pipeline: LeadView[];
  draft: { company: string; text: string } | null;
  /** The names messages are signed with; `ready` is false while either is missing or a placeholder. */
  profile: { ready: boolean; name: string; senderName: string; canEdit: boolean };
  /** Venues needing staff per day, last 14 days; venues found in the last day; pipeline progress. */
  trend: Day[];
  found: number;
  /** Venues that need staff but still lack an email, phone or address: shown once research finds them. */
  researching: number;
  progress: Progress;
  /** Messages sent and answered, by reason and by first message or follow-up. */
  replies: ReplyStats;
};

type Me = { org: Org; userId: string; isAdmin?: boolean };

// The public half of the dashboard, the same for every agency: kept while no venue has changed.
let shared: { key: string; overview: VenueOverview; ready: Venue[] } | undefined;
async function publicVenues(revision: string, now: number) {
  const key = `${revision}|${Math.floor(now / 3600_000)}`; // "found in the last day" moves on hourly
  if (shared?.key === key) return shared;
  // A few more than shown, because the stored order is last night's score and the shown one is today's.
  const [overview, ready] = await Promise.all([db().venueOverview(now), db().readyVenues({ limit: 45 })]);
  return (shared = { key, overview, ready });
}

const DEPLOY = process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "";

/**
 * The dashboard, or null when it is the one the browser already has (`seen`, the tag it was given).
 * The tag covers the agency, the member, their access and the day, so it can never match another
 * agency's data or outlive a trial.
 */
export async function dashboardIfChanged(me: Me, seen: string | null, now = Date.now()): Promise<{ tag: string; dash: Dash | null }> {
  const rev = await db().dashRevision(me.org.id, me.userId);
  const parts = [DEPLOY, me.org, me.userId, !!me.isAdmin, access(me.org, now), londonDay(now), rev, process.env.LEAD_NEEDS, licensedKey()];
  const tag = `"${createHash("sha256").update(JSON.stringify(parts)).digest("base64url").slice(0, 27)}"`;
  // Something on the way (compression) may mark the tag as weak: W/"...".
  return seen?.replace(/^W\//, "") === tag ? { tag, dash: null } : { tag, dash: await build(me, rev.venues, now) };
}

export async function dashboard(me: Me, now = Date.now()): Promise<Dash> {
  return (await dashboardIfChanged(me, null, now)).dash!;
}

async function build(me: Me, revision: string, now: number): Promise<Dash> {
  const a = access(me.org, now);
  const [s, pipeline, { overview, ready }, listed] = await Promise.all([
    db().getSearch(me.org.id, me.userId),
    db().pipeline(me.org.id),
    publicVenues(revision, now),
    blockedEmails(me.org.id),
  ]);
  const blocked = await withStops(me.org.id, pipeline, listed, now);
  const byId = new Map(pipeline.map((l) => [l.id, l]));
  const view = ({ known, contact, sends: _s, doNotEmail: _d, ...raw }: Lead): LeadView => {
    const own = byId.get(raw.id);
    const { checkedAt: _c, v: _v, ...details } = usableFor(own ?? {}, { ...known, ...contact }, blocked);
    const l = { ...raw, status: own?.status ?? raw.status, replies: own?.replies };
    if (!a.ok) return { ...l, people: undefined };
    return {
      ...l,
      people: usablePeopleFor(own ?? {}, l.people, blocked),
      contact: Object.keys(details).length ? details : undefined,
      due: (own && followUpDue(own, now)) ?? undefined,
      next: (own && nextFollowUp(own)) ?? undefined,
    };
  };
  // The chart counts every venue that needs staff; the list shows only venues with an email, a
  // phone and their own address, so anything there can be pitched or called straight away.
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
    trend: overview.trend,
    found: overview.found,
    researching: overview.leads - overview.ready,
    // A venue that wrote back to say no replied too, though it is under Not now.
    progress: { ...progressOf(pipeline, now), replied: pipeline.filter((l) => l.replies?.length || ["replied", "meeting", "won"].includes(l.status)).length },
    replies: replyStats(pipeline),
  };
}
