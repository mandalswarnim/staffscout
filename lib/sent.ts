import type { Lead, Org } from "./types.ts";
import { contactedNow, markStatus, NUDGE_DAYS } from "./followup.ts";
import { db } from "./db.ts";
import { signalsOf } from "./licensed.ts";
import { emailFor, followUpMail, nextStep } from "./pitch.ts";
import { reasonOf } from "./reason.ts";

const SENDS_KEPT = 10;
/**
 * The member says they sent this message from their own email. Keeps a copy, moves the venue to
 * Contacted (or restarts the clock when it was a follow-up) and never moves a venue backwards.
 * False when it is the same message confirmed twice in a row.
 */
export function recordSent(lead: Lead, org: Org, by: string, to?: string, now = new Date()): boolean {
  const { subject, text } = emailFor(lead, org);
  const last = lead.sends?.at(-1);
  if (last && last.text === text && last.subject === subject && now.getTime() - Date.parse(last.at) < 10 * 60_000) return false;
  const followUp = nextStep(lead);
  const reason = lead.draftReason ?? reasonOf(lead, now.getTime()).kind;
  lead.sends = [...(lead.sends ?? []), { at: now.toISOString(), by, ...(to ? { to } : {}), subject, text, reason, followUp }].slice(-SENDS_KEPT);
  delete lead.referred;
  delete lead.checkInAt;
  if (lead.status === "lost" && followUp) {
    // Checking back after "not now": once, with no reminders after it.
    lead.status = "contacted";
    contactedNow(lead, now, NUDGE_DAYS.length);
  } else if (lead.status === "contacted") contactedNow(lead, now, (lead.followUps ?? 0) + 1);
  else if (["new", "drafted", "lost"].includes(lead.status)) markStatus(lead, "contacted", now);
  return true;
}

/** Once a message has gone, the next one is a follow-up: swaps the sent draft for it. False when there is nothing to follow up, or the member is already writing the next one. */
export async function startFollowUp(lead: Lead, org: Org): Promise<boolean> {
  const last = lead.sends?.at(-1);
  if (!last || !["contacted", "lost"].includes(lead.status) || (lead.draft && !last.text.startsWith(lead.draft))) return false;
  const { reason, ...mail } = followUpMail(lead, org, await newsSince(lead));
  Object.assign(lead, mail, { draftReason: reason.kind, draftedBy: undefined });
  return true;
}

/** A reason that has turned up since the last message, added to the agency's copy of the venue. */
async function newsSince(lead: Lead) {
  const venue = lead.venueId ? await db().getVenue(lead.venueId) : null;
  if (!venue) return undefined;
  const had = new Set((lead.signals ?? []).map((s) => `${s.source}:${s.ref}`));
  const news = signalsOf(venue).filter((s) => ["hiring", "event"].includes(s.kind) && !had.has(`${s.source}:${s.ref}`));
  if (!news.length) return undefined;
  lead.signals = [...(lead.signals ?? []), ...news].slice(-10);
  const r = reasonOf({ signals: news, roles: [], newestAd: "" });
  return r.kind === "none" || r.old ? undefined : r;
}
