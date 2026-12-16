import { db } from "./db.ts";
import { converse } from "./converse.ts";
import { access, blockedMessage } from "./billing.ts";
import { venueToLead } from "./venues.ts";
import type { Lead, Org } from "./types.ts";
import { markStatus } from "./followup.ts";

// Buttons on the dashboard. "Pitch", "Email" and "Call" run the same agent command as a text, so every
// rule (fair use, test mode, opt-outs, PECR note) applies, and the result shows in the conversation.

export const VERBS = ["pitch", "email", "call"] as const;
export const STAGES: Lead["status"][] = ["new", "drafted", "contacted", "replied", "meeting", "won", "lost"];
type Me = { org: Org; userId: string };

/** The lead as this agency knows it: its pipeline copy, the member's last search, or the venue store. */
export async function findLead(me: Me, id: string): Promise<Lead | null> {
  const owned = await db().getLead(me.org.id, id);
  if (owned) return owned;
  const s = await db().getSearch(me.org.id, me.userId);
  const searched = s.leads.find((l) => l.id === id);
  if (searched) return searched;
  const v = await db().getVenue(id);
  return v ? venueToLead(v) : null;
}

export async function act(me: Me, id: string, verb: (typeof VERBS)[number]): Promise<{ ok: boolean; reply: string; command?: string }> {
  if (!access(me.org).ok) return { ok: false, reply: blockedMessage(me.org) };
  const lead = await findLead(me, id);
  if (!lead) return { ok: false, reply: "That venue is no longer listed. Search again to refresh it." };
  // Put it in the member's list so the command's number points at it; their list order is kept.
  const s = await db().getSearch(me.org.id, me.userId);
  let i = s.leads.findIndex((l) => l.id === id);
  if (i < 0) {
    s.leads = [...s.leads, lead].slice(-30);
    i = s.leads.length - 1;
    await db().saveSearch(me.org.id, me.userId, s);
  }
  // The same command works by text, so the dashboard can show it.
  const command = `${verb} ${i + 1}`;
  return { ok: true, reply: await converse(me, command), command };
}

export async function setStage(me: Me, id: string, status: Lead["status"]): Promise<boolean> {
  if (!access(me.org).ok || !STAGES.includes(status)) return false;
  const lead = await db().getLead(me.org.id, id);
  if (!lead) return false;
  await db().saveLead(me.org.id, markStatus({ ...lead }, status));
  return true;
}
