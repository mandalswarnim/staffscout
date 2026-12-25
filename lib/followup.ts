import type { Lead } from "./types.ts";
import { londonDay } from "./overview.ts";

// Follow-ups: a venue marked contacted with no reply is due a nudge 3 days later, and a last one 7
// days after that. The member can pick another day, or none. Moving it on (replied, meeting, won,
// lost) stops them. A reply can set a check-in instead (lib/replies.ts): "not now" comes back in a
// month. Why 3 and 7 days: docs/MESSAGES_THAT_GET_REPLIES.md. Safe for the browser.

export const NUDGE_DAYS = [3, 7];
const DAY = 864e5;

/** (Re)starts the follow-up clock. */
export function contactedNow(lead: Lead, now: Date, followUps: number) {
  lead.contactedAt = now.toISOString();
  lead.followUps = followUps;
  delete lead.followUpAt;
}

/** Sets a lead's stage; only entering contacted from another stage starts the follow-up clock. */
export function markStatus(lead: Lead, status: Lead["status"], now = new Date()): Lead {
  if (status !== lead.status) delete lead.checkInAt;
  if (status === "contacted" && lead.status !== "contacted") contactedNow(lead, now, 0);
  lead.status = status;
  return lead;
}

/** When the next follow-up is due (ISO), or null when none is planned. */
export function nextFollowUp(lead: Lead): string | null {
  if (lead.checkInAt && (lead.status === "replied" || lead.status === "lost") && !lead.doNotEmail) return lead.checkInAt;
  if (lead.status !== "contacted" || !lead.contactedAt) return null;
  if (lead.followUpAt !== undefined) return lead.followUpAt;
  const wait = NUDGE_DAYS[lead.followUps ?? 0];
  return wait ? new Date(Date.parse(lead.contactedAt) + wait * DAY).toISOString() : null;
}

/** Days since contact (or since their reply), when a follow-up is due today or overdue (London days); otherwise null. */
export function followUpDue(lead: Lead, now = Date.now()): number | null {
  const next = nextFollowUp(lead);
  if (!next || londonDay(next) > londonDay(now)) return null;
  return Math.max(0, Math.floor((now - Date.parse((lead.checkInAt && lead.replies?.at(-1)?.at) || lead.contactedAt || next)) / DAY));
}

/** The member's own choice: remind me in `days`, or 0 for no more reminders. */
export function remindIn(lead: Lead, days: number, now = new Date()): Lead {
  if (lead.status === "replied" || lead.status === "lost") {
    if (days > 0) lead.checkInAt = new Date(now.getTime() + days * DAY).toISOString();
    else delete lead.checkInAt;
    return lead;
  }
  lead.followUpAt = days > 0 ? new Date(now.getTime() + days * DAY).toISOString() : null;
  return lead;
}
