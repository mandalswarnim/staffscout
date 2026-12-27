import { db } from "./db.ts";
import { converse } from "./converse.ts";
import { access, blockedMessage } from "./billing.ts";
import { venueToLead } from "./venues.ts";
import { blockedEmails, SOLE_TRADER_NOTE, STOPPED, usableFor } from "./donotemail.ts";
import { nextStep, OPT_OUT, refreshNames, signOff, subjectFor } from "./pitch.ts";
import { proofOf, type Proof } from "./reason.ts";
import { readReply, type Reading } from "./read-reply.ts";
import { canReply, OUTCOMES, recordReply, standardAnswer, undoReply, writeTo, type Outcome } from "./replies.ts";
import type { Lead, Org } from "./types.ts";
import { markStatus, remindIn } from "./followup.ts";
import { recordSent, startFollowUp } from "./sent.ts";
import { run, STAGE_WORD, UNDO_MS } from "./brain.ts";

// Buttons on the dashboard. "Write a message", "Make it shorter" and "Call" run the same agent
// command as a text ("pitch 3", "edit 3 shorter"), so every rule applies and the result shows in the
// conversation. StaffScout never sends the email: the member opens it in their own email app, then
// says it was sent (`sent`), which is the only thing that marks the venue contacted.

export const VERBS = ["pitch", "call", "edit"] as const;
export type Verb = (typeof VERBS)[number];
export const STAGES: Lead["status"][] = ["new", "drafted", "contacted", "replied", "meeting", "won", "lost"];
export const REMIND_DAYS = [0, 1, 3, 7, 14];
type Me = { org: Org; userId: string };

/** A message as the review sheet shows it: the editable part, and the lines code always adds. */
export type MessageView = {
  id: string;
  company: string;
  /** Left out when there is none, or when it must not be emailed (lib/donotemail.ts). */
  email?: string;
  subject: string;
  text: string;
  signOff: string;
  optOut: string;
  status: Lead["status"];
  /** What to check before emailing this venue, if anything. */
  warning?: string;
  /** Why now, with the date and where it came from, so the member can check it before they write. */
  proof: Proof[];
  /** 0 for a first message, 1 for the first follow-up... */
  followUp: number;
};

export type ActResult = { ok: boolean; reply: string; command?: string; message?: MessageView };
/** After "They replied": an answer to send from the member's own email, and whether they can add a better address. */
export type ReplyResult = ActResult & { answer?: { subject: string; text: string; to?: string } | null; signOff?: string; reading?: Reading };

const viewOf = async (l: Lead, org: Org): Promise<MessageView> => ({
  id: l.id,
  company: l.company,
  email: usableFor(l, { ...l.known, ...l.contact }, await blockedEmails(org.id)).email,
  subject: subjectFor(l, org),
  text: l.draft ?? "",
  signOff: signOff(org),
  optOut: OPT_OUT,
  status: l.status,
  proof: proofOf(l).slice(0, 3),
  followUp: nextStep(l),
  ...(l.limitedCompany ? {} : { warning: SOLE_TRADER_NOTE }),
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
  const extra = verb === "edit" ? ` ${instruction.replace(/\s+/g, " ").trim().slice(0, 200) || "shorter"}` : "";
  const command = `${verb} ${i + 1}${extra}`;
  const reply = await converse(me, command);
  const after = await db().getLead(me.org.id, id);
  return { ok: true, reply, command, message: after?.draft ? await viewOf(after, me.org) : undefined };
}

/** The message for the review sheet: the saved one if there is one, otherwise a fresh draft. */
export async function message(me: Me, id: string): Promise<ActResult> {
  if (!access(me.org).ok) return { ok: false, reply: blockedMessage(me.org) };
  const saved = await db().getLead(me.org.id, id);
  if (saved?.doNotEmail) return { ok: false, reply: STOPPED };
  // That message has gone already: start the follow-up from a short standard one.
  // One not sent yet follows any change to the agency's names.
  if (saved && ((await startFollowUp(saved, me.org)) || refreshNames(saved, me.org))) await db().saveLead(me.org.id, saved);
  if (saved?.draft) return { ok: true, reply: "", message: await viewOf(saved, me.org) };
  return act(me, id, "pitch");
}

/** Keeps the agency's own edits to the subject and message before a rewrite, a copy or opening it in their email app. */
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

const notListed: ActResult = { ok: false, reply: "That venue is no longer listed. Search again to refresh it." };

/** The member's saved copy of a venue, and their working state so the change can be undone. */
async function owned(me: Me, id: string, label: string) {
  const lead = await db().getLead(me.org.id, id);
  if (!lead) return null;
  const s = await db().getSearch(me.org.id, me.userId);
  s.undo = { kind: "stage", at: new Date().toISOString(), label, lead: structuredClone(lead) };
  return { lead, save: () => Promise.all([db().saveLead(me.org.id, lead), db().saveSearch(me.org.id, me.userId, s)]) };
}

/** "I've sent it": the member sent this message, as edited, from their own email. */
export async function sent(me: Me, id: string, edits: { subject?: string; draft?: string }): Promise<ActResult> {
  if (!access(me.org).ok) return { ok: false, reply: blockedMessage(me.org) };
  await keepEdits(me, id, edits);
  const own = await owned(me, id, "the sent message");
  if (!own?.lead.draft) return notListed;
  const { lead } = own;
  if (lead.doNotEmail) return { ok: false, reply: STOPPED };
  if (recordSent(lead, me.org, me.userId, (await viewOf(lead, me.org)).email)) {
    await own.save();
    await db().addUsage(me.org.id, "sent");
  }
  return { ok: true, reply: `${lead.company} is ${STAGE_WORD[lead.status]}.`, message: await viewOf(lead, me.org) };
}

/** When to follow up: in `days`, or 0 for never. */
export async function remind(me: Me, id: string, days: number): Promise<ActResult> {
  if (!access(me.org).ok) return { ok: false, reply: blockedMessage(me.org) };
  const own = await owned(me, id, "the reminder");
  if (!own || !(own.lead.status === "contacted" || own.lead.checkInAt)) return notListed;
  remindIn(own.lead, days);
  await own.save();
  return { ok: true, reply: days ? `We'll remind you in ${days === 1 ? "1 day" : `${days} days`}.` : "No more reminders for this venue." };
}

/** "They replied": records what the venue said, does the next thing, and suggests an answer. */
export async function replied(me: Me, id: string, outcome: Outcome): Promise<ReplyResult> {
  if (!access(me.org).ok) return { ok: false, reply: blockedMessage(me.org) };
  const own = await owned(me, id, "the reply");
  if (!own || !canReply(own.lead)) return notListed;
  const { lead } = own;
  if (recordReply(lead, outcome, me.userId)) await own.save();
  const view = await viewOf(lead, me.org);
  const text = standardAnswer(outcome);
  const asked = lead.sends?.at(-1)?.subject;
  return {
    ok: true,
    reply: OUTCOMES[outcome].next,
    answer: text ? { subject: `Re: ${asked ?? view.subject}`, text, to: view.email } : null,
    signOff: view.signOff,
  };
}

/** Reads a pasted reply and suggests what it means. Saves nothing: the member confirms with `replied`. */
export async function read(me: Me, id: string, text: string): Promise<ReplyResult> {
  if (!access(me.org).ok) return { ok: false, reply: blockedMessage(me.org) };
  const lead = await db().getLead(me.org.id, id);
  if (!lead || !canReply(lead)) return notListed;
  const reading = await readReply(me.org, lead, text);
  return { ok: true, reply: reading.outcome ? "" : "We couldn't tell what they meant. Pick the closest one.", reading };
}

/** Takes back the reply just recorded for this venue, and only that. */
export async function unreply(me: Me, id: string): Promise<ActResult> {
  if (!access(me.org).ok) return { ok: false, reply: blockedMessage(me.org) };
  const s = await db().getSearch(me.org.id, me.userId);
  const u = s.undo;
  const lead = await db().getLead(me.org.id, id);
  if (!lead || !u?.lead || u.lead.id !== id || u.label !== "the reply" || Date.now() - Date.parse(u.at) > UNDO_MS)
    return { ok: false, reply: "That can't be undone any more. You can still move the venue to another stage." };
  s.undo = undefined;
  await Promise.all([db().saveLead(me.org.id, undoReply(lead, u.lead)), db().saveSearch(me.org.id, me.userId, s)]);
  return { ok: true, reply: `Undone. ${lead.company} is back to ${STAGE_WORD[lead.status]}.` };
}

const ADDRESS = /^[^\s@<>",;:]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
/** The better address a venue gave: the next message goes there. */
export async function newContact(me: Me, id: string, email: string): Promise<ActResult> {
  if (!access(me.org).ok) return { ok: false, reply: blockedMessage(me.org) };
  const to = email.trim().toLowerCase();
  if (!ADDRESS.test(to) || to.length > 200) return { ok: false, reply: "That doesn't look like an email address. Check it and try again." };
  const lead = await db().getLead(me.org.id, id);
  if (!lead || !canReply(lead)) return notListed;
  if (lead.doNotEmail) return { ok: false, reply: STOPPED };
  if ((await blockedEmails(me.org.id)).has(to)) return { ok: false, reply: "That address asked not to be emailed, or doesn't work." };
  // "Undo" still takes back the reply and this together.
  await db().saveLead(me.org.id, writeTo(lead, to));
  return { ok: true, reply: `Saved. Your next message to ${lead.company} will go to ${to}.` };
}

/**
 * "They asked not to be emailed" or "The email bounced": the address is never shown to this agency
 * again. A bounce also sends the venue back for research. Other agencies aren't affected by either,
 * since it is only this member's word.
 */
export async function stopEmailing(me: Me, id: string, why: "asked" | "bounced"): Promise<ActResult> {
  if (!access(me.org).ok) return { ok: false, reply: blockedMessage(me.org) };
  const lead = await db().getLead(me.org.id, id);
  // The one the last message went to, else the one we'd offer now.
  const email = lead?.sends?.at(-1)?.to ?? (lead && (await viewOf(lead, me.org)).email);
  if (!lead || !email) return notListed;
  await db().suppress(me.org.id, email);
  if (why === "asked") {
    lead.doNotEmail = { at: new Date().toISOString(), emails: [email.toLowerCase()] };
    await db().saveLead(me.org.id, markStatus(lead, "lost"));
    return { ok: true, reply: `We won't show ${email} again, and ${lead.company} is now under Not now.` };
  }
  await run(me, { kind: "wrong", target: { id } });
  return { ok: true, reply: `Thanks. We'll look for a better address for ${lead.company} tonight.` };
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
