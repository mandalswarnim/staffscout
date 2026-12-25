import { db } from "../db.ts";
import { access } from "../billing.ts";
import { londonDay } from "../overview.ts";
import { nextFollowUp } from "../followup.ts";
import { stillMember, type OrgLister } from "../membership.ts";
import type { Lead, Venue } from "../types.ts";
import { email } from "./email.ts";
import { push } from "./push.ts";
import type { Channel, Note } from "./types.ts";

// The weekday reminder (/api/cron/daily), only for members who switched it on in Settings: how many
// new venues there are and how many follow-ups are due. Counts only: it shows on a locked phone, so
// it never names a venue, a person or the agency. Nothing new, nothing sent.

const CHANNELS: Channel[] = [push, email];
const HOUR = 3600_000;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What to say, or null when there is nothing new since the last weekday. */
export function noteFor(userId: string, pipeline: Lead[], venues: Pick<Venue, "id">[], now: Date, since: Date): Note | null {
  const known = new Set(pipeline.map((l) => l.id));
  const fresh = venues.filter((v) => !known.has(v.id)).length;
  const today = londonDay(now.getTime());
  const due = pipeline.filter((l) => (l.owner ?? userId) === userId).map(nextFollowUp).filter((d): d is string => !!d && londonDay(d) <= today);
  const newlyDue = due.some((d) => londonDay(d) > londonDay(since.getTime())); // don't repeat the same reminder every day
  if (!fresh && !newlyDue) return null;
  const parts = [fresh ? count(fresh, "new venue", "new venues") : "", due.length ? count(due.length, "follow-up due", "follow-ups due") : ""].filter(Boolean);
  return { title: "StaffScout", body: `${parts.join(" and ")} today.`, url: "/dashboard" };
}

export async function runDaily(now = new Date(), { channels = CHANNELS, list }: { channels?: Channel[]; list?: OrgLister } = {}) {
  const on = channels.filter((c) => c.ready());
  const out = { members: 0, sent: 0, failed: 0 };
  if (!on.length) return out;
  const members = (await db().reachable()).filter((m) => on.some((c) => c.wants(m)));
  if (!members.length) return out;
  out.members = members.length;
  // Monday covers the weekend.
  const since = new Date(now.getTime() - (now.getUTCDay() === 1 ? 3 : 1) * 24 * HOUR);
  const venues = await db().readyVenues({ limit: 100, since: since.toISOString() });
  for (const m of members) {
    try {
      const org = await db().getOrg(m.orgId);
      if (!org || org.id === "demo" || !access(org, now.getTime()).ok) continue;
      const note = noteFor(m.userId, await db().pipeline(m.orgId), venues, now, since);
      // Never write about an agency to someone who has left it.
      if (!note || !(await stillMember(m.userId, m.orgId, list))) continue;
      for (const c of on.filter((c) => c.wants(m))) {
        // Once a day each, even if the job runs twice.
        const id = `daily:${c.name}:${m.orgId}:${m.userId}:${londonDay(now.getTime())}`;
        if (!(await db().firstTime(id))) continue;
        const ok = await c.send(m, note).catch((e) => (console.warn("reminder not sent", c.name, (e as Error).message), false));
        if (ok) out.sent++;
        else {
          out.failed++;
          await db().forget(id);
        }
      }
    } catch (e) {
      out.failed++;
      console.error("daily reminder failed", m.orgId, (e as Error).message);
    }
  }
  return out;
}
