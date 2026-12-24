import type { Lead, Org } from "./types.ts";
import { contactedNow, markStatus } from "./followup.ts";
import { emailFor } from "./pitch.ts";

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
  lead.sends = [...(lead.sends ?? []), { at: now.toISOString(), by, ...(to ? { to } : {}), subject, text }].slice(-SENDS_KEPT);
  if (lead.status === "contacted") contactedNow(lead, now, (lead.followUps ?? 0) + 1);
  else if (["new", "drafted", "lost"].includes(lead.status)) markStatus(lead, "contacted", now);
  return true;
}
