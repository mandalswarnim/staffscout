import type { Lead } from "./types.ts";

// Follow-up reminders: a lead marked contacted with no reply gets one nudge at 3 days and one at
// 7. Moving it on (replied, meeting, won, lost) stops them.

export const NUDGE_DAYS = [3, 7];

/** Sets a lead's stage; only entering contacted from another stage starts the follow-up clock. */
export function markStatus(lead: Lead, status: Lead["status"], now = new Date()): Lead {
  if (status === "contacted" && lead.status !== "contacted") {
    lead.contactedAt = now.toISOString();
    lead.followUps = 0;
  }
  lead.status = status;
  return lead;
}

/** Days since contact, when a reminder is due now; otherwise null. */
export function followUpDue(lead: Lead, now = Date.now()): number | null {
  if (lead.status !== "contacted" || !lead.contactedAt) return null;
  const days = Math.floor((now - Date.parse(lead.contactedAt)) / 864e5);
  const sent = lead.followUps ?? 0;
  return sent < NUDGE_DAYS.length && days >= NUDGE_DAYS[sent] ? days : null;
}
