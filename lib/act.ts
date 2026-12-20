import { db } from "./db.ts";
import { converse } from "./converse.ts";
import { access, blockedMessage } from "./billing.ts";
import { venueToLead } from "./venues.ts";
import { testMode } from "./email.ts";
import { OPT_OUT, signOff, subjectFor } from "./pitch.ts";
import type { Lead, Org } from "./types.ts";
import { markStatus } from "./followup.ts";

// Buttons on the dashboard. "Send message", "Make it shorter", "Call" and the rest run the same
// agent command as a text ("pitch 3", "edit 3 shorter", "email 3"), so every rule (fair use, test
// mode, opt-outs, the PECR note) applies, and the result shows in the conversation.

export const VERBS = ["pitch", "email", "call", "edit"] as const;
export type Verb = (typeof VERBS)[number];
export const STAGES: Lead["status"][] = ["new", "drafted", "contacted", "replied", "meeting", "won", "lost"];
type Me = { org: Org; userId: string };

/** A message as the review sheet shows it: the editable part, and the lines code always adds. */
export type MessageView = {
  id: string;
  company: string;
  email?: string;
  subject: string;
  text: string;
  signOff: string;
  optOut: string;
  status: Lead["status"];
  /** Test mode: the email goes to the agency's own inbox, not the venue. */
  test: boolean;
};

export type ActResult = { ok: boolean; reply: string; command?: string; message?: MessageView; sent?: boolean };

const viewOf = (l: Lead, org: Org): MessageView => ({
  id: l.id,
  company: l.company,
  email: l.contact?.email ?? l.known?.email,
  subject: subjectFor(l),
  text: l.draft ?? "",
  signOff: signOff(org),
  optOut: OPT_OUT,
  status: l.status,
  test: testMode(org),
});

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

export async function act(me: Me, id: string, verb: Verb, instruction = ""): Promise<ActResult> {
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
  const extra = verb === "edit" ? ` ${instruction.replace(/\s+/g, " ").trim().slice(0, 200) || "shorter"}` : "";
  const command = `${verb} ${i + 1}${extra}`;
  // The Send button comes after the member has seen the message, so it is the confirmation.
  const reply = await converse(me, command, { confirmed: verb === "email" });
  const after = await db().getLead(me.org.id, id);
  return { ok: true, reply, command, message: after?.draft ? viewOf(after, me.org) : undefined };
}

/** The message for the review sheet: the saved one if there is one, otherwise a fresh draft. */
export async function message(me: Me, id: string): Promise<ActResult> {
  if (!access(me.org).ok) return { ok: false, reply: blockedMessage(me.org) };
  const saved = await db().getLead(me.org.id, id);
  if (saved?.draft) return { ok: true, reply: "", message: viewOf(saved, me.org) };
  return act(me, id, "pitch");
}

/** Keeps the agency's own edits to the subject and message before a rewrite or a send. */
export async function keepEdits(me: Me, id: string, edits: { subject?: string; draft?: string }): Promise<boolean> {
  if (!access(me.org).ok) return false;
  const lead = await db().getLead(me.org.id, id);
  if (!lead) return false;
  const draft = edits.draft?.trim().slice(0, 2000);
  if (draft) lead.draft = draft;
  if (edits.subject !== undefined) lead.subject = edits.subject.trim().slice(0, 150) || undefined;
  await db().saveLead(me.org.id, lead);
  return true;
}

/** Sends the message as the agency left it, through the same "email N" command as a text. */
export async function send(me: Me, id: string, edits: { subject?: string; draft?: string }): Promise<ActResult> {
  if (!access(me.org).ok) return { ok: false, reply: blockedMessage(me.org) };
  await keepEdits(me, id, edits);
  const r = await act(me, id, "email");
  return { ...r, sent: r.ok && /^(Sent to|Test mode: sent)/.test(r.reply) };
}

export async function setStage(me: Me, id: string, status: Lead["status"]): Promise<boolean> {
  if (!access(me.org).ok || !STAGES.includes(status)) return false;
  // A venue not worked yet (one of today's) joins the agency's list, e.g. as "Not now".
  const lead = (await db().getLead(me.org.id, id)) ?? (await findLead(me, id));
  if (!lead) return false;
  lead.owner ??= me.userId;
  await db().saveLead(me.org.id, markStatus({ ...lead }, status));
  return true;
}
