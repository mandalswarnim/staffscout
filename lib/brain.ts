import type { Contact, Lead, Org } from "./types.ts";
import type { QuickReply, Reply } from "./chat/types.ts";
import { blockedEmails, SOLE_TRADER_NOTE, STOPPED, usableFor, usablePeopleFor } from "./donotemail.ts";
import { canReply, OUTCOME_KEYS, OUTCOMES, pastedReply, recordReply, replyTalk, SAY, standardAnswer, undoReply, type Outcome } from "./replies.ts";
import { readReply } from "./read-reply.ts";
import { markStatus } from "./followup.ts";
import { recordSent, startFollowUp } from "./sent.ts";
import { normaliseRole } from "./jobs.ts";
import { findLeads } from "./leads.ts";
import { callScript, draftPitch, emailFor, nextStep, refreshNames, templatePitch } from "./pitch.ts";
import { dropPerson, whoToAsk } from "./people.ts";
import { addressOf, research } from "./contacts.ts";
import { db, type Search } from "./db.ts";
import { overLimitMessage, use } from "./limits.ts";
import { nameKey, venueToLead } from "./venues.ts";

// The agent's commands. Each one is a named action that takes parsed arguments and returns a Reply
// in StaffScout's voice: a friendly colleague, short, plain British English. The command parser
// below (the fast path) and the AI layer (lib/chat) both run actions through `run`, so every rule
// (org scoping, fair use, opt-outs, the PECR note) lives in one place.
//
// Who is talking: the pipeline is shared by everyone in the agency (org); each member keeps their
// own last search, so "pitch 1" means their own list. The public demo only ever sees sample data
// and cannot look up contacts.
//
// StaffScout never sends email. "email 1" hands over the finished message for the member to send
// from their own account, and only "sent" (or the "I've sent it" button) marks a venue contacted.
export type Ctx = { org: Org; userId: string; demo?: boolean };

/** Which venue a command means: a number on the member's list (or the agency's list), a name, or an id. */
export type Target = { n?: number; list?: "search" | "pipeline"; name?: string; id?: string };

export type Action =
  | { kind: "help" }
  | { kind: "unknown" }
  | { kind: "search"; role: string; area: string; hotels: boolean }
  | { kind: "more" }
  | { kind: "pitch"; target: Target }
  | { kind: "call"; target: Target }
  /** The finished message, for the member to send from their own email. */
  | { kind: "email"; target: Target }
  | { kind: "undo" }
  | { kind: "edit"; target: Target; instruction: string }
  | { kind: "wrong"; target: Target }
  | { kind: "stage"; target: Target; status: Lead["status"] }
  | { kind: "sent" }
  /** What a venue said back. No target: the one venue waiting on a reply, or ask which. */
  | { kind: "reply"; outcome: Outcome | null; target?: Target }
  /** Their reply, pasted in: read once to suggest an outcome, never stored. */
  | { kind: "read"; text: string; target?: Target }
  | { kind: "pipeline" }
  | { kind: "today" }
  | { kind: "block"; email: string };

const ROLE_LABEL: Record<string, string> = {
  chef: "chefs",
  porter: "kitchen porters",
  waiter: "waiting staff",
  bartender: "bartenders",
  housekeeping: "housekeeping staff",
  security: "security staff",
  events: "event staff",
  any: "hospitality staff",
};

/** How a stage reads in a reply. */
export const STAGE_WORD: Record<Lead["status"], string> = {
  new: "to contact",
  drafted: "message ready",
  contacted: "contacted",
  replied: "replied",
  meeting: "meeting booked",
  won: "won",
  lost: "not now",
};

export const Q = {
  today: { label: "See who to call today", send: "who should I call today" } as QuickReply,
  chefs: { label: "Find hotels hiring chefs", send: "hotels hiring chefs" } as QuickReply,
  venues: { label: "See my venues", send: "pipeline" } as QuickReply,
  more: { label: "See more", send: "more" } as QuickReply,
  pitch: (n: number, label = `Write to number ${n}`): QuickReply => ({ label, send: `pitch ${n}` }),
  send: (n: number): QuickReply => ({ label: "Get it ready to send", send: `email ${n}` }),
  shorter: (n: number): QuickReply => ({ label: "Make it shorter", send: `edit ${n} shorter` }),
  friendlier: (n: number): QuickReply => ({ label: "Make it friendlier", send: `edit ${n} friendlier` }),
  call: (n: number): QuickReply => ({ label: "Get the call script", send: `call ${n}` }),
};
export const START: QuickReply[] = [Q.today, Q.chefs, Q.venues];
export const UNDO: QuickReply = { label: "Undo", send: "undo" };
export const UNDO_MS = 10 * 60_000;
export const SENT: QuickReply = { label: "I've sent it", send: "sent" };

export const say = (action: string, parts: (string | false | undefined | null)[], quick?: QuickReply[]): Reply => ({
  parts: parts.filter((p): p is string => !!p && !!p.trim()),
  ...(quick?.length ? { quick: quick.slice(0, 3) } : {}),
  meta: { action },
});

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const area = (l: Lead) => clip(l.location.split(",")[0], 22);
const line = (l: Lead, i: number) => `${i + 1}. ${clip(l.company, 40)} (${area(l)})\n   ${clip(l.why, 64)}`;
const listOf = (leads: Lead[], from = 0) => leads.map((l, i) => line(l, i + from)).join("\n");

export const helpReply = (): Reply =>
  say("help", [
    `I'm StaffScout. I find London venues that may need staff and help you get in touch. Tell me what you're after, like "hotels hiring chefs" or "security in Shoreditch".`,
  ], START);

export const unknownReply = (): Reply =>
  say("unknown", [
    "Sorry, I didn't quite follow that. I can find venues that may need staff, write to them for you and keep track of who you've contacted.",
  ], START);

// ---------- The fast path: exact commands, no AI ----------

function venueNamed(t: string): string {
  const rest = t.replace(/^\S+\s*/, "").replace(/^(a |an )?(message|email|pitch|note|draft|text)?\s*(to|for)\s+/, "").replace(/[?.!]+$/, "").trim();
  return /^(it|that|this|them|one|again|it again|something|now|me|details|us)?$/.test(rest) ? "" : rest;
}

export function parseArea(t: string): string {
  const m = t.match(/\bin ([a-z][a-z\s'-]{2,30})$/i);
  return m ? `${m[1].trim().replace(/\b[a-z]/g, (c) => c.toUpperCase())}, London` : "London";
}

function pickIndex(t: string): number | null {
  const m = t.match(/(?:#|\b)(\d{1,2})\b/);
  return m ? parseInt(m[1], 10) : null;
}

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
// Sentences that mention a role but aren't a search ("mention we've got two chefs free").
const CHATTY = /^(write|pitch|draft|email|call|contact|text|edit|mention|say|add|include|make|change|put|use|ask|they|they're|they've|we've|we're|we|just|also|and|but|so|actually|no|not)\b/;
const QUESTIONY = /\?|^(how|what|why|when|where|which|should|could|can|would|will|do|does|did|is|are|tell|give|any|i|i'm|im|we|my|our|please|thanks|cheers)\b/;

/**
 * Text that is an exact command, parsed into an action. `loose` also takes any text that mentions a
 * role as a search, as the router did before the AI layer (used when the AI is off or fails).
 */
export function parse(text: string, { loose = false } = {}): Action | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (!t || /^(start|hi|hello|hey|help|\?)$/.test(t) || (loose && /^(start|hi|hello|hey|help)\b/.test(t))) return { kind: "help" };

  const pasted = pastedReply(text);
  if (pasted) return { kind: "read", text: pasted.body, ...(pasted.name ? { target: { name: pasted.name } } : {}) };

  const block = t.match(/^(block|unsubscribe|optout|opt out)\s+(\S+)$/);
  if (block && EMAIL.test(block[2])) return { kind: "block", email: block[2].match(EMAIL)![0] };

  if (/^(who|which (venue|venues|ones?))\b.*\b(call|contact|ring|phone|email|message|today)\b/.test(t)) return { kind: "today" };
  if (/^(pipeline|deals|status|crm|my venues|venues)$/.test(t)) return { kind: "pipeline" };

  const wrong = t.match(/^wrong(?: contact| person| email| number)?\s*#?(\d{1,2})$/);
  if (wrong) return { kind: "wrong", target: { n: parseInt(wrong[1], 10) } };

  const stage = t.match(/^(replied|meeting|won|lost|contacted)\s*#?(\d{1,2})$/);
  if (stage) return { kind: "stage", status: stage[1] as Lead["status"], target: { n: parseInt(stage[2], 10), list: "pipeline" } };

  const talk = replyTalk(text);
  if (talk) return { kind: "reply", outcome: talk.outcome, ...(talk.n ? { target: { n: talk.n, list: "pipeline" } } : talk.name ? { target: { name: talk.name } } : {}) };

  const cmd = t.match(/^(pitch|draft|write|contact|text|email|call|edit)\b/);
  // Strictly: "pitch 2", "edit 1 shorter", a bare "pitch", or "write to <venue name>". Anything
  // chattier ("email them the shorter one") is left to the AI.
  const strictCmd =
    /^\S+\s*#?\d{1,2}\b/.test(t) ||
    /^\S+$/.test(t) ||
    (t.split(" ").length <= 7 && /^(write|pitch|draft|email|call|contact|text) (a message |an email )?(to |for )?(?!(to|for|it|them|that|this|him|her|they|me|my|our|something|some|a|an|the (first|second|third|last|next|same|other) ?\w*)\b)[^?]{2,48}$/.test(t));
  if (cmd && (loose || strictCmd)) {
    const verb = cmd[1];
    const n = pickIndex(t);
    if (verb === "edit") {
      const instruction = text.trim().replace(/^edit\s*#?\d{0,2}\s*/i, "").slice(0, 200);
      return { kind: "edit", target: { n: n ?? 1 }, instruction };
    }
    const named = n == null ? venueNamed(t) : "";
    const target: Target = named ? { name: named } : { n: n ?? 1 };
    return { kind: verb === "email" ? "email" : verb === "call" ? "call" : "pitch", target };
  }

  if (/^(sent|done|ok sent)$/.test(t) || (loose && /^(sent|done|ok sent)\b/.test(t))) return { kind: "sent" };
  if (/^(more|next)$/.test(t)) return { kind: "more" };
  if (/^(undo|undo that|undo it)$/.test(t)) return { kind: "undo" };

  // A search: "hotels hiring chefs", "security in Shoreditch". Without `loose`, only short
  // command-like text; questions and longer sentences go to the AI.
  const role = normaliseRole(t);
  if (role && (loose || (!QUESTIONY.test(t) && !CHATTY.test(t) && t.split(" ").length <= 7))) {
    return { kind: "search", role, area: parseArea(t), hotels: /hotel/.test(t) };
  }
  return null;
}

// ---------- Running an action ----------

type Found = { lead: Lead; n: number } | { error: Reply };

/** The venue a target means, put on the member's list so its number works in the next command. */
async function resolve(ctx: Ctx, s: Search, target: Target, store: ReturnType<typeof db>): Promise<Found> {
  const orgId = ctx.org.id;
  const onList = async (lead: Lead): Promise<Found> => {
    let i = s.leads.findIndex((l) => l.id === lead.id);
    if (i < 0) {
      s.leads = [...s.leads, lead].slice(-30);
      i = s.leads.length - 1;
      await store.saveSearch(orgId, ctx.userId, s);
    }
    return { lead: s.leads[i], n: i + 1 };
  };
  if (target.id) {
    const lead =
      s.leads.find((l) => l.id === target.id) ??
      (await store.getLead(orgId, target.id)) ??
      (ctx.demo ? null : await store.getVenue(target.id).then((v) => (v ? venueToLead(v) : null)));
    return lead ? onList(lead) : { error: say("missing", ["I can't find that venue any more. Try a new search and I'll find it again."], START) };
  }
  if (target.name) {
    const key = nameKey(target.name);
    const same = (name: string) => key.length >= 3 && (nameKey(name) === key || nameKey(name).includes(key));
    const listed = s.leads.find((l) => same(l.company));
    if (listed) return onList(listed);
    const hit =
      (await store.pipeline(orgId)).find((l) => same(l.company)) ??
      (ctx.demo || key.length < 3 ? undefined : await store.venueNamed(key).then((v) => (v ? venueToLead(v) : undefined)));
    if (!hit) return { error: say("missing", [`I couldn't find ${target.name}. Try a search first, like "restaurants hiring chefs", and pick it from the list.`], [Q.chefs, Q.today]) };
    return onList(hit);
  }
  const n = target.n ?? 1;
  if (target.list === "pipeline") {
    const all = await store.pipeline(orgId);
    const lead = all[n - 1];
    if (!lead) return { error: say("missing", [all.length ? `There's no number ${n} in your venues; you've got ${all.length}.` : "You haven't worked any venues yet."], [Q.venues]) };
    return onList(lead);
  }
  if (!s.leads.length) return { error: say("missing", [`You haven't got a list yet. Search first, like "restaurants hiring chefs", then say "pitch 1".`], [Q.chefs, Q.today]) };
  const lead = s.leads[n - 1];
  if (!lead) return { error: say("missing", [`There's no number ${n} on your list; it has ${s.leads.length}. Say "pitch 1" for the first one.`], [Q.pitch(1)]) };
  return { lead, n };
}

/** The venue a reply is about: the one named, or the only one it can be. Asks when it isn't clear. */
async function whoReplied(ctx: Ctx, action: { target?: Target; outcome?: Outcome | null }, store: ReturnType<typeof db>): Promise<Lead | Reply> {
  const all = await store.pipeline(ctx.org.id);
  const s = await store.getSearch(ctx.org.id, ctx.userId);
  const open = all.filter((l) => canReply(l) && l.status !== "lost");
  const { target } = action;
  let hits = open.length ? open : all.filter((l) => l.status === "drafted");
  if (target?.id) hits = all.filter((l) => l.id === target.id);
  else if (target?.n) hits = [target.list === "pipeline" ? all[target.n - 1] : all.find((l) => l.id === s.leads[target.n! - 1]?.id)].filter((l) => !!l);
  else if (target?.name) {
    const key = nameKey(target.name);
    const exact = all.filter((l) => nameKey(l.company) === key);
    hits = exact.length ? exact : key.length >= 3 ? all.filter((l) => nameKey(l.company).includes(key)) : [];
    if (!hits.length) return say("reply", [`I can't find ${clip(target.name, 40)} in your venues. Say "pipeline" to see them.`], [Q.venues]);
  }
  if (hits.length === 1) return hits[0];
  if (!hits.length) return say("reply", ["You haven't written to a venue yet, so I can't tell who that was. Tell me its name once it's on your list."], [Q.venues, Q.today]);
  // Most likely first: the venue they're on, then the one written to last.
  hits = [...hits].sort((a, b) => Number(b.id === s.selected) - Number(a.id === s.selected) || (b.contactedAt ?? "").localeCompare(a.contactedAt ?? ""));
  const words = SAY[action.outcome ?? "replied"];
  const twice = new Set(hits.filter((l) => hits.some((m) => m !== l && nameKey(m.company) === nameKey(l.company))));
  return say("reply", [hits.length > 3 ? "Which venue was that? Pick one, or tell me its name." : "Which venue was that?"], hits.slice(0, 3).map((l) => ({
    label: clip(twice.has(l) ? `${l.company}, ${area(l)}` : l.company, 32),
    send: `${words}: ${twice.has(l) ? `#${all.indexOf(l) + 1}` : l.company}`,
  })));
}

/** The quick look at a venue's own website, without anyone who asked not to be collected. */
async function findContact(lead: Lead, store: ReturnType<typeof db>): Promise<Contact> {
  const [r, objected] = await Promise.all([research(lead.company, { timeoutMs: 6000, website: lead.known?.website }), store.optOuts("person")]);
  for (const name of objected) dropPerson(r, name, addressOf);
  return r.contact;
}

const defined = <T extends object>(o: T): Partial<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

/**
 * Runs one action for this member. Every read and write is scoped to their agency.
 * `status` hears what it is doing ("Looking for venues near Soho…"), for the app's streaming chat.
 */
export async function run(ctx: Ctx, action: Action, store = db(), status: (text: string) => void = () => {}): Promise<Reply> {
  const { org, userId } = ctx;
  const orgId = org.id;
  const s = await store.getSearch(orgId, userId);
  // Contact details a source already gave (phone, website) come first; the website lookup fills the rest.
  // Venues researched overnight answer straight away.
  const lookup = async (lead: Lead): Promise<Contact> =>
    ctx.demo ? {} : lead.known?.checkedAt ? lead.known : { ...lead.known, ...defined(await findContact(lead, store)) };

  switch (action.kind) {
    case "help":
      return helpReply();
    case "unknown":
      return unknownReply();

    case "block": {
      if (ctx.demo) return say("block", ["Blocking works in your own account, not the demo."]);
      await store.suppress(orgId, action.email);
      return say("block", [`Done. I won't show ${action.email} to anyone in your agency again.`]);
    }

    case "today": {
      // Today's best venues that nobody in the agency has contacted yet.
      status("Checking today's best venues…");
      if (ctx.demo) return say("today", [`In your own account I'll list today's best venues to call. Here, try "hotels hiring chefs".`], [Q.chefs]);
      const worked = (await store.pipeline(orgId)).filter((l) => !["new", "drafted"].includes(l.status)).map((l) => l.id);
      const best = (await store.readyVenues({ limit: 30, not: worked }))
        .map((v) => venueToLead(v))
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);
      if (!best.length) return say("today", [`Nobody new to call today. Try a search, like "restaurants hiring chefs".`], [Q.chefs, Q.venues]);
      s.leads = best;
      await store.saveSearch(orgId, userId, s);
      const list = best.map((l, i) => `${line(l, i)}${l.known?.phone ? `\n   ${l.known.phone}` : ""}`).join("\n");
      return say("today", [`Today's best to call:\n\n${list}`, "Want me to write to the first one?"], [Q.pitch(1, "Write to the first one"), Q.call(1), Q.pitch(2, "Write to the second one")]);
    }

    case "pipeline": {
      const all = await store.pipeline(orgId);
      if (!all.length) return say("pipeline", [`Nothing on your list yet. Find some venues first, like "hotels hiring housekeeping".`], [Q.today, Q.chefs]);
      const lines: string[] = [];
      let used = 0;
      for (const [i, l] of all.entries()) {
        const row = `${i + 1}. ${clip(l.company, 40)}: ${STAGE_WORD[l.status]}`;
        if (used + row.length > 260) break;
        lines.push(row);
        used += row.length + 1;
      }
      const rest = all.length - lines.length;
      return say("pipeline", [
        `Your venues (${all.length}):\n${lines.join("\n")}${rest ? `\n…and ${rest} more on the dashboard.` : ""}`,
        `To update one, say "won 1" or "meeting 2".`,
      ], [Q.today]);
    }

    case "wrong": {
      const found = await resolve(ctx, s, action.target, store);
      if ("error" in found) return found.error;
      if (ctx.demo) return say("wrong", ["Thanks. In your own account that sends the venue back for research."]);
      const { lead: listed, n } = found;
      // Its research is redone tonight, before the others, and the agency's saved copy is cleared
      // so the next pitch uses what tonight finds.
      const venue = listed.venueId ? await store.getVenue(listed.venueId) : null;
      if (venue?.contact) {
        const { checkedAt: _c, v: _v, ...rest } = venue.contact;
        venue.contact = rest;
        await store.saveVenues([venue]);
      }
      const lead = await store.getLead(orgId, listed.id);
      if (lead) {
        lead.contact = undefined;
        lead.known = undefined;
        await store.saveLead(orgId, lead);
      }
      return say("wrong", [`Thanks, leave it with me. I'll research ${listed.company} again tonight and look for the right person. Say "pitch ${n}" tomorrow for the update.`]);
    }

    case "stage": {
      const found = await resolve(ctx, s, action.target, store);
      if ("error" in found) return found.error;
      const lead = (await store.getLead(orgId, found.lead.id)) ?? { ...found.lead, owner: userId };
      s.undo = { kind: "stage", at: new Date().toISOString(), label: "the stage change", lead: structuredClone(lead) };
      markStatus(lead, action.status);
      await Promise.all([store.saveLead(orgId, lead), store.saveSearch(orgId, userId, s)]);
      return say("stage", [`${lead.company} marked as ${STAGE_WORD[lead.status]}.${lead.status === "won" ? " Nice one." : ""}`], [UNDO, Q.venues]);
    }

    case "read": {
      if (ctx.demo) return say("reply", ["In your own account I'll read their reply and suggest an answer."]);
      const lead = await whoReplied(ctx, action, store);
      if ("parts" in lead) return { ...lead, parts: ["Which venue was that? Tap it, then tell me what they said."], quick: lead.quick };
      status("Reading their reply…");
      const { outcome } = await readReply(org, lead, action.text);
      if (!outcome) return say("reply", [`I couldn't tell what ${lead.company} meant. Which is closest?`], (["interested", "rates", "not_interested"] as const).map((o) => ({ label: OUTCOMES[o].label, send: `${SAY[o]}: ${lead.company}` })));
      const others = OUTCOME_KEYS.filter((o) => o !== outcome && ["interested", "not_interested"].includes(o)).slice(0, 2);
      return say("reply", [`That sounds like "${OUTCOMES[outcome].label.toLowerCase()}". Shall I note that for ${lead.company}? I haven't kept their message.`], [
        { label: `Yes, ${OUTCOMES[outcome].label.toLowerCase()}`, send: `${SAY[outcome]}: ${lead.company}` },
        ...others.map((o) => ({ label: OUTCOMES[o].label, send: `${SAY[o]}: ${lead.company}` })),
      ]);
    }

    case "reply": {
      if (ctx.demo) return say("reply", ["In your own account I'll note what they said and suggest an answer."]);
      const lead = await whoReplied(ctx, action, store);
      if ("parts" in lead) return lead;
      const { outcome } = action;
      s.undo = { kind: "stage", at: new Date().toISOString(), label: "the reply", lead: structuredClone(lead) };
      if (!outcome) {
        // Follow-ups stop now, whether or not they tell us what was said.
        if (lead.status !== "meeting") markStatus(lead, "replied");
        await Promise.all([store.saveLead(orgId, lead), store.saveSearch(orgId, userId, s)]);
        return say("reply", [`Noted, ${lead.company} replied. I won't remind you to chase them.`, `What did they say? You can also tell me "not now", "wrong person" or "don't email us".`], (["interested", "rates", "not_interested"] as const).map((o) => ({ label: OUTCOMES[o].label, send: `${SAY[o]}: ${lead.company}` })));
      }
      if (!recordReply(lead, outcome, userId)) return say("reply", [`Already noted for ${lead.company}.`], [UNDO, Q.venues]);
      await Promise.all([store.saveLead(orgId, lead), store.saveSearch(orgId, userId, s)]);
      const answer = standardAnswer(outcome);
      return say("reply", [
        `${lead.company}: ${OUTCOMES[outcome].label.toLowerCase()}. ${OUTCOMES[outcome].next}`,
        answer && `Here's an answer you could send from your own email:\n\n"${answer}"`,
      ], [UNDO, Q.venues, Q.today]);
    }

    case "undo": {
      const u = s.undo;
      if (!u || Date.now() - Date.parse(u.at) > UNDO_MS) {
        return say("undo", ["There's nothing to undo from the last 10 minutes."], [Q.venues]);
      }
      s.undo = undefined;
      if (u.kind === "search") {
        s.leads = u.leads ?? [];
        await store.saveSearch(orgId, userId, s);
        return say("undo", ["Done, your previous list is back."], [Q.pitch(1, "Write to the first one"), Q.venues]);
      }
      const before = u.lead!;
      const now = (await store.getLead(orgId, before.id)) ?? before;
      if (u.kind === "stage" && u.label === "the reply") {
        undoReply(now, before);
      } else if (u.kind === "stage") {
        markStatus(now, before.status);
        const { contactedAt, followUps, followUpAt, checkInAt, sends, referred } = before;
        Object.assign(now, { contactedAt, followUps, followUpAt, checkInAt, sends, referred });
      } else {
        now.draft = before.draft;
        now.draftedBy = before.draftedBy;
        now.signedAs = before.signedAs;
        // Only a stage the draft set is put back; being contacted since then stands.
        if (["new", "drafted"].includes(now.status)) now.status = before.status;
      }
      await Promise.all([store.saveLead(orgId, now), store.saveSearch(orgId, userId, s)]);
      return say("undo", [u.kind === "stage" ? `Done, ${now.company} is back to ${STAGE_WORD[now.status]}.` : `Done, ${now.company}'s message is back to how it was.`], [Q.venues]);
    }

    case "sent": {
      const l = s.selected ? await store.getLead(orgId, s.selected) : null;
      if (!l) return say("sent", [`Which venue was that? Say "pitch 1" on one first and I'll log it when you're done.`], [Q.venues]);
      if (!l.draft) return say("sent", [`I haven't got a message for ${l.company}. If you called them, say "contacted" and its number in your venues.`], [Q.venues]);
      s.undo = { kind: "stage", at: new Date().toISOString(), label: "the sent message", lead: structuredClone(l) };
      if (l.doNotEmail) return say("sent", [STOPPED], [Q.venues]);
      const to = usableFor(l, l.contact ?? l.known, await blockedEmails(orgId, store)).email;
      if (!recordSent(l, org, userId, to)) return say("sent", [`Already logged: ${l.company} is ${STAGE_WORD[l.status]}.`], [Q.today, Q.venues]);
      await Promise.all([store.saveLead(orgId, l), store.saveSearch(orgId, userId, s)]);
      if (!ctx.demo) await store.addUsage(orgId, "sent");
      return say("sent", [`Logged your message to ${l.company}.${l.status === "contacted" ? " I'll remind you when it's time to follow up." : ""}`], [UNDO, Q.today, Q.venues]);
    }

    case "more": {
      if (s.leads.length <= 3) return say("more", [`That's everything on this list. Try a new search, like "bars hiring in Camden".`], [Q.today]);
      const next = s.leads.slice(3, 6);
      return say("more", [listOf(next, 3), "Want me to write to one of these?"], next.map((_, i) => Q.pitch(i + 4)));
    }

    case "search": {
      const { role, area: place, hotels } = action;
      status(`Looking for venues near ${place === "London" ? "you in London" : place.split(",")[0]}…`);
      if (!ctx.demo && !(await use(org, "search"))) return say("limit", [overLimitMessage("search", org)]);
      const { leads, live, total, hiring } = await findLeads(role, place, hotels, { demo: ctx.demo });
      if (s.leads.length) s.undo = { kind: "search", at: new Date().toISOString(), label: "the search", leads: s.leads };
      s.leads = leads.slice(0, 10);
      await store.saveSearch(orgId, userId, s);
      const where = place.split(",")[0];
      if (!leads.length) {
        return say("search", [`Nothing fresh for ${ROLE_LABEL[role]} near ${where} right now. Another role might do better, or somewhere like "in Westminster".`], [Q.today]);
      }
      const head =
        `${total} venue${total > 1 ? "s" : ""} ${hiring === total ? "hiring" : "that may need"} ${ROLE_LABEL[role]} ` +
        `${place === "London" ? "in" : "near"} ${where}${live ? "" : " (sample data)"}. ${leads.length > 3 ? "The best three:" : leads.length > 1 ? "Here they are:" : "Here it is:"}`;
      const top = leads.slice(0, 3);
      return say("search", [`${head}\n\n${listOf(top)}`, "Want me to write to the first one?"], [
        Q.pitch(1, "Write to the first one"),
        ...(top.length > 1 ? [Q.pitch(2, "Write to the second one")] : []),
        ...(leads.length > 3 ? [Q.more] : []),
      ]);
    }

    case "pitch":
    case "call":
    case "email":
    case "edit": {
      const found = await resolve(ctx, s, action.target, store);
      if ("error" in found) return found.error;
      const { n } = found;
      // Keep what the team already knows about this venue: stage, draft, contact and owner.
      const lead = (await store.getLead(orgId, found.lead.id)) ?? { ...found.lead, owner: userId };
      s.selected = lead.id;
      if (lead.doNotEmail && action.kind !== "call") return say(action.kind, [`${lead.company} asked you not to email them, so I won't write to them.`], [Q.venues, Q.today]);
      refreshNames(lead, org);
      // A new draft can be undone: keep the message as it was.
      if (action.kind === "pitch" || action.kind === "edit") s.undo = { kind: "draft", at: new Date().toISOString(), label: "the draft", lead: structuredClone(lead) };
      const save = () => Promise.all([store.saveLead(orgId, lead), store.saveSearch(orgId, userId, s)]);
      const draft = async (instruction?: string) => {
        if (ctx.demo) return templatePitch(lead, org); // sample data: no AI, nothing to pay for
        if (action.kind === "pitch" && (await startFollowUp(lead, org))) return lead.draft!;
        if (!(await use(org, "draft"))) return null;
        const had = lead.draft;
        // Already written to: never swap their follow-up for a first message.
        if (!instruction && had && (lead.sends?.length || nextStep(lead))) return had;
        return draftPitch(lead, org, instruction);
      };

      status(
        action.kind === "pitch" ? `Researching ${lead.company} and writing a draft…`
        : action.kind === "edit" ? "Rewriting the draft…"
        : action.kind === "call" ? `Finding a number for ${lead.company}…`
        : `Getting your message to ${lead.company} ready…`,
      );
      if (action.kind === "edit") {
        if (!action.instruction.trim()) return say("edit", [`What should I change? For example "edit ${n} shorter".`], [Q.shorter(n), Q.friendlier(n)]);
        if (ctx.demo) return say("edit", ["In your own account I rewrite the message the way you ask, and you can edit every word yourself. The demo keeps its sample draft."], [Q.call(n)]);
        const before = lead.draft;
        const d = await draft(action.instruction);
        if (!d) return say("limit", [overLimitMessage("draft", org)]);
        if (d === before) return say("edit", [`I couldn't rewrite it just now, so your draft for ${lead.company} is unchanged. Try again in a minute, or edit it yourself on the dashboard.`], [Q.shorter(n), Q.call(n)]);
        lead.draft = d;
        await save();
        return say("edit", [`New draft for ${lead.company}:\n\n"${lead.draft}"`, "Happy with it?"], [Q.send(n), Q.shorter(n), Q.call(n)]);
      }

      if (action.kind === "call") {
        lead.contact ??= await lookup(lead);
        await save();
        const { phone, website } = lead.contact;
        const how = phone
          ? `Call ${lead.company} on ${phone}.`
          : `I couldn't find a number for ${lead.company}.${website ? ` Their website is ${website}.` : " Searching their name should turn one up."}`;
        const p = (await store.pipeline(orgId)).findIndex((l) => l.id === lead.id) + 1;
        return say("call", [how, `Here's what to say:\n${callScript(lead, org)}`, "Let me know how it goes."], p
          ? [{ label: "Mark it contacted", send: `contacted ${p}` }, { label: "Mark a meeting booked", send: `meeting ${p}` }, Q.pitch(n, "Write to them instead")]
          : undefined);
      }

      if (action.kind === "email") {
        if (ctx.demo) return say("email", ["In your own account I get the message ready for you to send from your own email. Start a free trial to try it."]);
        const [d, contact] = await Promise.all([lead.draft ?? draft(), lead.contact ?? lookup(lead)]);
        if (!d) return say("limit", [overLimitMessage("draft", org)]);
        lead.draft = d;
        lead.contact = contact;
        if (lead.status === "new") lead.status = "drafted";
        const [blocked] = await Promise.all([blockedEmails(orgId, store), save()]);
        const to = usableFor(lead, contact, blocked).email;
        if (!to) return say("email", [`I haven't got an email address I can give you for ${lead.company}. Calling is best.`], [Q.call(n), Q.venues]);
        const mail = emailFor(lead, org);
        return say("email", [
          `Draft for ${lead.company}:\n\n"${mail.text}"`,
          `Send it from your own email to ${to}, with the subject "${mail.subject}". The dashboard has a button that opens it in your email app.${lead.limitedCompany ? "" : ` ${SOLE_TRADER_NOTE}`}`,
          `Say "sent" once it's gone and I'll keep track.`,
        ], [SENT, Q.shorter(n), Q.call(n)]);
      }

      // pitch: research and draft.
      const [d, looked, blocked] = await Promise.all([draft(), lead.contact ?? lookup(lead), ctx.demo ? new Set<string>() : blockedEmails(orgId, store)]);
      if (!d) return say("limit", [overLimitMessage("draft", org)]);
      lead.draft = d;
      lead.contact = looked;
      if (lead.status === "new") lead.status = "drafted";
      await save();
      const contact = usableFor(lead, looked, blocked);
      const from = contact.website ? "from their website" : "from public listings";
      const who = contact.email
        ? `Their email is ${contact.email} (${from}, worth a quick check).${contact.phone ? ` Their number is ${contact.phone}.` : ""}`
        : contact.phone
          ? `I couldn't find an email, but their number is ${contact.phone} (${from}).`
          : contact.website
            ? `I couldn't find an email or number. Their website is ${contact.website}.`
            : "I couldn't find their website.";
      const person = whoToAsk(usablePeopleFor(lead, lead.people, blocked))[0];
      const ask = person ? ` Ask for ${person.name}, ${person.role}${person.email ? ` (${person.email})` : ""}.` : " Ask for the General Manager.";
      return say("pitch", [
        `Draft for ${lead.company}:\n\n"${lead.draft}"`,
        `${who}${ask}`,
        contact.email ? "Happy with it?" : "Want the call script?",
      ], contact.email ? [Q.send(n), Q.shorter(n), Q.call(n)] : [Q.call(n), Q.shorter(n)]);
    }
  }
}

/** The fast path: an exact command run as an action, or null when the text isn't one. */
export async function route(ctx: Ctx, text: string, store = db(), opts: { loose?: boolean } = {}): Promise<Reply | null> {
  const action = parse(text, opts);
  return action ? run(ctx, action, store) : null;
}

/** One inbound text in, one plain reply out (commands only). Kept for the demo, scripts and tests. */
export async function handle(ctx: Ctx, text: string, store = db()): Promise<string> {
  const reply = (await route(ctx, text, store, { loose: true })) ?? unknownReply();
  return reply.parts.join("\n\n");
}
