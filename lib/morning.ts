import { db, type Member } from "./db.ts";
import { access } from "./billing.ts";
import { LONDON } from "./geo.ts";
import { stillMember, type OrgLister } from "./membership.ts";
import { sendToChat } from "./linq.ts";
import { redact } from "./privacy.ts";
import { followUpDue } from "./followup.ts";
import { reachable, venueToLead } from "./venues.ts";
import type { Lead, Org, Venue } from "./types.ts";

// The morning iMessage (/api/cron/morning): for each linked member, the best venues that are new
// since yesterday plus follow-ups due on leads they contacted. The list becomes their "pitch 1" list,
// so they can act straight from the text. Members turn it off with "morning off".

const NEW_WITHIN_MS = 36 * 3600_000;
const MAX_NEW = 5;

/** New since yesterday: first seen, or a fresh job ad. */
const fresh = (v: Venue, now: number) =>
  now - Date.parse(v.firstSeen) < NEW_WITHIN_MS || v.signals.some((s) => s.kind === "hiring" && now - Date.parse(s.at) < NEW_WITHIN_MS);

export async function morningFor(m: Member, org: Org, venues: Venue[], now = new Date()): Promise<string | null> {
  const t = now.getTime();
  const pipeline = await db().pipeline(org.id);
  const known = new Set(pipeline.map((l) => l.id));
  const picks = venues
    .filter((v) => reachable(v) && !known.has(v.id) && fresh(v, t))
    .map((v) => venueToLead(v, t))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_NEW);
  const due = pipeline
    .filter((l) => (l.owner ?? m.userId) === m.userId)
    .map((l) => ({ l, days: followUpDue(l, t) }))
    .filter((x): x is { l: Lead; days: number } => x.days !== null);
  if (!picks.length && !due.length) return null;

  // The numbers in the text are the member's list, so "pitch 2" works straight away.
  const s = await db().getSearch(org.id, m.userId);
  s.leads = [...picks, ...due.map((x) => x.l)];
  await db().saveSearch(org.id, m.userId, s);
  for (const { l } of due) await db().saveLead(org.id, { ...l, followUps: (l.followUps ?? 0) + 1 });

  const lines: string[] = ["Good morning."];
  if (picks.length) {
    lines.push(`${picks.length} new venue${picks.length > 1 ? "s" : ""} that may need staff:`);
    picks.forEach((l, i) => lines.push(`${i + 1}. ${l.company} (${l.location.split(",")[0]}), score ${l.score}\n   ${l.why}`));
  }
  if (due.length) {
    lines.push(`Follow up${due.length > 1 ? " these" : ""}, no reply yet:`);
    due.forEach(({ l, days }, i) => lines.push(`${picks.length + i + 1}. ${l.company}: contacted ${days} days ago`));
  }
  const f = picks.length + 1;
  if (picks.length) lines.push(`Say "pitch 1" to write to the first one.${due.length ? ` For a follow-up: "edit ${f} short follow-up", then "email ${f}".` : ""}`);
  else lines.push(`For a follow-up: "edit 1 short follow-up", then "email 1".`);
  lines.push(`Text "morning off" to stop these.`);
  return lines.join("\n\n");
}

export async function runMorning(now = new Date(), list?: OrgLister): Promise<{ members: number; sent: number; skipped: number }> {
  const members = await db().morningMembers();
  const venues = await db().venuesNear(LONDON, 25, 400);
  const orgs = new Map<string, Org | null>();
  const day = now.toISOString().slice(0, 10);
  let sent = 0;
  let skipped = 0;
  for (const m of members) {
    if (!orgs.has(m.orgId)) orgs.set(m.orgId, await db().getOrg(m.orgId));
    const org = orgs.get(m.orgId);
    if (!org || org.id === "demo" || !access(org, now.getTime()).ok) {
      skipped++;
      continue;
    }
    // Never send an agency's leads to someone who has left it.
    if (!(await stillMember(m.userId, m.orgId, list))) {
      skipped++;
      continue;
    }
    // Once a day per member, even if the job runs twice.
    const id = `morning:${m.orgId}:${m.userId}:${day}`;
    if (!(await db().firstTime(id))) {
      skipped++;
      continue;
    }
    try {
      const text = await morningFor(m, org, venues, now);
      if (!text) {
        skipped++;
        continue;
      }
      if (!(await sendToChat(m.chatId, text))) throw new Error("Linq did not accept the message");
      await db().addTurn(org.id, { at: now.toISOString(), user: m.userId, role: "agent", text: redact(text) });
      sent++;
    } catch (e) {
      await db().forget(id);
      console.error("morning failed", m.orgId, (e as Error).message);
    }
  }
  return { members: members.length, sent, skipped };
}
