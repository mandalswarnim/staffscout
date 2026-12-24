import { db, type Member } from "./db.ts";
import { access } from "./billing.ts";
import { stillMember, type OrgLister } from "./membership.ts";
import { sendBubbles } from "./linq.ts";
import { asText, forIMessage } from "./chat/format.ts";
import type { QuickReply, Reply } from "./chat/types.ts";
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

async function morningFor(m: Member, org: Org, venues: Venue[], now = new Date()): Promise<Reply | null> {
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
  for (const { l } of due) await db().saveLead(org.id, { ...l, followUps: (l.followUps ?? 0) + 1 });

  // One bubble for the new venues, one for follow-ups, then the next step as quick replies.
  const f = picks.length + 1;
  const parts: string[] = [];
  if (picks.length) {
    parts.push(
      `Good morning. ${picks.length} new venue${picks.length > 1 ? "s" : ""} that may need staff:\n\n` +
        picks.map((l, i) => `${i + 1}. ${l.company} (${l.location.split(",")[0]})\n   ${l.why}`).join("\n"),
    );
  }
  if (due.length) {
    parts.push(
      `${picks.length ? "" : "Good morning. "}Worth a follow-up, no reply yet:\n` +
        due.map(({ l, days }, i) => `${picks.length + i + 1}. ${l.company}: contacted ${days} days ago`).join("\n"),
    );
  }
  parts.push(picks.length ? `Want me to write to the first one? (Say "morning off" to stop these.)` : `Want me to write a short follow-up? (Say "morning off" to stop these.)`);
  const quick: QuickReply[] = [
    ...(picks.length ? [{ label: "Write to the first one", send: "pitch 1" }] : []),
    ...(due.length ? [{ label: "Write a follow-up", send: `edit ${f} short follow-up` }] : []),
    ...(picks.length > 1 ? [{ label: "Write to the second one", send: "pitch 2" }] : []),
  ].slice(0, 3);
  // The quick replies are kept with the list, so "1" works as a reply to the text.
  s.quick = quick;
  await db().saveSearch(org.id, m.userId, s);
  return { parts, quick, meta: { action: "morning" } };
}

export async function runMorning(now = new Date(), list?: OrgLister): Promise<{ members: number; sent: number; skipped: number }> {
  const members = await db().morningMembers();
  if (!members.length) return { members: 0, sent: 0, skipped: 0 };
  const venues = await db().readyVenues({ limit: 200, since: new Date(now.getTime() - NEW_WITHIN_MS).toISOString() });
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
      const reply = await morningFor(m, org, venues, now);
      if (!reply) {
        skipped++;
        continue;
      }
      if (!(await sendBubbles(m.chatId, forIMessage(reply)))) throw new Error("Linq did not accept the message");
      await db().addTurn(org.id, { at: now.toISOString(), user: m.userId, role: "agent", text: redact(asText(reply)) });
      sent++;
    } catch (e) {
      await db().forget(id);
      console.error("morning failed", m.orgId, (e as Error).message);
    }
  }
  return { members: members.length, sent, skipped };
}
