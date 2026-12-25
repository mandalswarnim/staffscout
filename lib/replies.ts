import type { Lead } from "./types.ts";
import { markStatus } from "./followup.ts";
import { REASON_LABEL, type ReasonKind } from "./reason.ts";

// "They replied": what the venue said, as one of a few plain outcomes, and the right next thing for
// each. Only the outcome, the date and which message it answered are kept, never the venue's words.
// Reading a pasted reply is in lib/read-reply.ts. Pure and safe for the browser.

export type Outcome = "interested" | "rates" | "wrong_person" | "not_now" | "not_interested" | "stop";

type Rule = {
  label: string;
  /** Said by the member in chat, and shown under the button. */
  hint: string;
  status: Lead["status"];
  /** Look at it again in this many days. */
  checkIn?: number;
  /** What happens next, once it is saved. */
  next: string;
};

export const OUTCOMES: Record<Outcome, Rule> = {
  interested: { label: "Interested", hint: "They want to talk", status: "replied", checkIn: 2, next: "Moved to Talking. We'll remind you in 2 days in case it goes quiet." },
  rates: { label: "Wants rates", hint: "They asked what you charge", status: "replied", checkIn: 1, next: "Moved to Talking. We'll remind you tomorrow to send your rates." },
  wrong_person: { label: "Wrong person", hint: "Someone else looks after it", status: "replied", checkIn: 2, next: "Moved to Talking while you find the right person." },
  not_now: { label: "Not now", hint: "Maybe another time", status: "lost", checkIn: 30, next: "Moved to Not now. We'll remind you in a month." },
  not_interested: { label: "Not interested", hint: "It's a no", status: "lost", next: "Moved to Not now, with no more reminders." },
  stop: { label: "Don’t email us", hint: "They asked you to stop", status: "lost", next: "We won't show their email address to your agency again." },
};
export const OUTCOME_KEYS = Object.keys(OUTCOMES) as Outcome[];
export const isOutcome = (v: unknown): v is Outcome => typeof v === "string" && Object.hasOwn(OUTCOMES, v);

/** Venues a reply can be recorded for: anything written to or called. */
export const canReply = (l: Pick<Lead, "status" | "contactedAt">) =>
  l.status === "contacted" || l.status === "replied" || l.status === "meeting" || (l.status === "lost" && !!l.contactedAt);

const DAY = 864e5;
const KEPT = 10;

/** Every address we hold for a venue, for when it asks not to be emailed. */
const addresses = (l: Lead) =>
  [l.sends?.at(-1)?.to, l.contact?.email, ...(l.contact?.emails ?? []), l.known?.email, ...(l.known?.emails ?? []), ...(l.people ?? []).map((p) => p.email)].flatMap((e) => (e ? [e.trim().toLowerCase()] : []));

/** Records what the venue said and does the next thing. False when it is the same answer to the same message tapped twice. */
export function recordReply(lead: Lead, outcome: Outcome, by: string, now = new Date()): boolean {
  const last = lead.replies?.at(-1);
  const answered = lead.sends?.at(-1);
  if (last && last.outcome === outcome && last.sentAt === answered?.at && now.getTime() - Date.parse(last.at) < 10 * 60_000) return false;
  const rule = OUTCOMES[outcome];
  lead.replies = [
    ...(lead.replies ?? []),
    {
      at: now.toISOString(),
      by,
      outcome,
      ...(answered ? { sentAt: answered.at, ...(answered.reason ? { reason: answered.reason } : {}), followUp: answered.followUp ?? 0 } : {}),
    },
  ].slice(-KEPT);
  // A reply that is only "yes, tell me more" never takes a booked meeting backwards.
  if (!(lead.status === "meeting" && rule.status === "replied")) markStatus(lead, rule.status, now);
  delete lead.checkInAt;
  if (rule.checkIn && lead.status === rule.status) lead.checkInAt = new Date(now.getTime() + rule.checkIn * DAY).toISOString();
  if (outcome === "stop") lead.doNotEmail = { at: now.toISOString(), emails: [...new Set(addresses(lead))] };
  return true;
}

/** The venue gave a better address: start again with the right person. */
export function writeTo(lead: Lead, email: string): Lead {
  const old = lead.contact ?? lead.known ?? {};
  lead.contact = { ...old, email, emails: [email], via: undefined, verified: undefined };
  markStatus(lead, "new");
  lead.referred = true;
  delete lead.draft;
  delete lead.subject;
  delete lead.draftReason;
  return lead;
}

/** Everything a reply, or a better address, can change; put back by "undo". */
export function undoReply(now: Lead, before: Lead): Lead {
  const { status, contactedAt, followUps, followUpAt, checkInAt, sends, replies, doNotEmail, contact, referred, draft, subject, draftReason } = before;
  return Object.assign(now, { status, contactedAt, followUps, followUpAt, checkInAt, sends, replies, doNotEmail, contact, referred, draft, subject, draftReason });
}

// ---------- The suggested answer, without AI ----------

/** A short answer for the member to send from their own email; null when none should go. */
export function standardAnswer(outcome: Outcome): string | null {
  switch (outcome) {
    case "interested":
      return "Thanks for getting back to me.\n\nSo I can put something useful together, which roles do you need, and for which days and hours?";
    case "rates":
      return "Thanks for getting back to me.\n\nOur rates depend on the role, the day and the hours, so I'd like to give you the right ones. Which roles and shifts should I price for you?";
    case "wrong_person":
      return "Thanks for letting me know, and sorry to have troubled you.\n\nWho looks after temporary staff, and what's the best way to reach them?";
    case "not_now":
      return "Thanks for letting me know.\n\nI'll check back in a month or so. If something comes up before then, just reply to this email.";
    case "not_interested":
      return "Thanks for letting me know. I'll leave it there.";
    case "stop":
      return null;
  }
}

// ---------- Reading a reply without AI ----------

/** They asked for the emails to stop. This always wins, whatever else the reply says or an AI thinks. */
export const STOP_WORDS =
  /\b(unsubscribe|opt(ing)?[ -]?(me |us )?out|(stop|quit|cease) (e-?mailing|contacting|messaging|writing|sending)|(do not|don'?t|never|not to|no longer) (e-?mail|contact|message|write to|send)( (to )?(me|us|them|this|any(thing)?|again|more))|(remove|take|delete) (me|us|my|our|this|them)\b.{0,40}\b(list|database|records|address|e-?mail|details)|no (more|further) (e-?mails|contact|messages))\b/i;

const SIGNS: [Outcome, RegExp][] = [
  ["wrong_person", /\b(wrong (person|address|department|contact)|not the right (person|contact)|(don'?t|do not|no longer) (deal|look after|handle|work (here|there|at))|(speak|talk|write|get in touch|contact|email) (to |with )?(our|my) (\w+ ){0,3}(manager|team|colleague|department|head|office)|has left|no longer (with|works)|forward(ed|ing)? (this|your|it) (on )?to|passed (this|it|you) (on )?to|someone else (deals|looks after|handles))\b/i],
  ["not_now", /\b(not (right now|now|at the moment|at this time|currently|yet|just yet|this (month|year))|(try|contact|email|check|come|get) (us |me |back )*(again |back )?(in|after|next|later)|maybe (later|in|next|another time)|(in|after) the new year|keep (you|your (details|email)) (in mind|on file)|on file|all set for now|covered (for now|at the moment)|bad time|right time)\b/i],
  ["not_interested", /\b((not|aren'?t|isn'?t|no longer|n'?t) (be )?(interested|looking|something we|for us|needed|required)|no,? thank(s| you)|no thanks|(don'?t|do not|never) (use|need|work with|require|want) (any |an |external |temp\w* )*(agenc\w+|staff|temps|help|this|cover)|we'?re (all )?(fine|sorted|good)|already (have|use|work with)|(gone|going) with (someone|another)|turned (us|me) down|said no)\b/i],
  ["rates", /\b(rates?|prices?|pricing|costs?|charges?|quote|how much|fees?|margin|per hour|hourly)\b/i],
  ["interested", /\b(interested|yes|yeah|sounds (good|great|useful|interesting)|tell (me|us) more|more (info|information|details)|give (me|us) a (call|ring)|call (me|us)|(could|can|would) you (help|cover|supply|send|provide)|let'?s (talk|chat|speak|meet)|happy to (talk|chat|speak|meet)|when (are|can|could) you|free (for|on|to)|we (do |could |would |might )?need|looking for)\b/i],
];

/** The likeliest outcome from the words alone; null when it can't tell. */
export function guessOutcome(text: string): Outcome | null {
  const t = text.replace(/[’‘]/g, "'").replace(/\s+/g, " ");
  if (STOP_WORDS.test(t)) return "stop";
  return SIGNS.find(([, re]) => re.test(t))?.[0] ?? null;
}

// ---------- What works: counts for Reports and `npm run usage` ----------

export type Row = { key: string; label: string; sent: number; replied: number };
export type ReplyStats = { sent: number; replied: number; byReason: Row[]; byStep: Row[]; byVenue: Row[]; outcomes: { key: Outcome; label: string; count: number }[] };

/** Fewer messages than this say nothing about what works, so no percentage is shown. */
export const ENOUGH_FOR_RATE = 100;
export const stepLabel = (n: number) => (n === 0 ? "First message" : n === 1 ? "First follow-up" : n === 2 ? "Second follow-up" : "Later follow-ups");
const VENUE: Record<Lead["sector"], string> = { hotel: "Hotels", restaurant: "Restaurants", events: "Event venues", security: "Clubs and security", other: "Other venues" };
export const venueLabel = (sector: string) => VENUE[sector as Lead["sector"]] ?? "Other venues";
export const reasonLabel = (reason: string) => REASON_LABEL[reason as ReasonKind] ?? "Not recorded";

/** Messages sent and answered. A message counts as answered once, however many replies it got. */
export function replyStats(pipeline: Pick<Lead, "sends" | "replies" | "sector">[]): ReplyStats {
  const count = () => new Map<string, Row>();
  const [reasons, steps, venues] = [count(), count(), count()];
  const add = (m: Map<string, Row>, key: string, label: string, replied: boolean) => {
    const row = m.get(key) ?? { key, label, sent: 0, replied: 0 };
    row.sent++;
    if (replied) row.replied++;
    m.set(key, row);
  };
  const last = new Map<Outcome, number>();
  let sent = 0;
  let replied = 0;
  for (const l of pipeline) {
    const answered = new Set((l.replies ?? []).map((r) => r.sentAt));
    for (const [i, s] of (l.sends ?? []).entries()) {
      const got = answered.has(s.at);
      const step = Math.min(s.followUp ?? i, 3);
      sent++;
      if (got) replied++;
      add(reasons, s.reason ?? "unknown", reasonLabel(s.reason ?? "unknown"), got);
      add(steps, String(step), stepLabel(step), got);
      add(venues, l.sector, venueLabel(l.sector), got);
    }
    const o = l.replies?.at(-1)?.outcome;
    if (o && isOutcome(o)) last.set(o, (last.get(o) ?? 0) + 1);
  }
  const most = (m: Map<string, Row>) => [...m.values()].sort((a, b) => b.sent - a.sent || a.label.localeCompare(b.label));
  return {
    sent,
    replied,
    byReason: most(reasons),
    byStep: [...steps.values()].sort((a, b) => Number(a.key) - Number(b.key)),
    byVenue: most(venues),
    outcomes: OUTCOME_KEYS.filter((k) => last.has(k)).map((k) => ({ key: k, label: OUTCOMES[k].label, count: last.get(k)! })),
  };
}

// ---------- Saying it in chat ----------

/** How each outcome is said in chat: what a button sends, and what `replyTalk` reads back. */
export const SAY: Record<Outcome | "replied", string> = {
  replied: "they replied",
  interested: "they're interested",
  rates: "they want rates",
  wrong_person: "they said wrong person",
  not_now: "they said not now",
  not_interested: "they're not interested",
  stop: "they asked us not to email",
};

const TALK: [Outcome | null, string][] = [
  ["stop", "(?:asked|told|want|wants) (?:us|me)? ?(?:not to (?:email|contact|message|write to) ?(?:them|him|her)?(?: again| any ?more)?|to stop(?: (?:emailing|contacting|messaging)(?: them)?)?)|asked not to be (?:emailed|contacted)|(?:have |has )?(?:unsubscribed|opted out)|(?:said )?(?:unsubscribe|don't email (?:us|them|me)(?: again)?|do not email (?:us|them|me)(?: again)?|stop emailing(?: us| them)?)"],
  ["not_interested", "(?:are |is )?(?:not|aren't|isn't) interested|not interested|(?:said )?no,? thanks|said no|(?:don't|do not) (?:want|need|use) (?:agencies|an agency|temps|temp staff|agency staff|staff|anyone)"],
  ["not_now", "(?:said )(?:not (?:now|right now|at the moment|yet)|(?:maybe |perhaps |try again )?(?:later|another time|next (?:week|month|year)|(?:in |after )?the new year|in (?:a few|\\d+|two|three) (?:weeks|months)))|(?:not (?:right now|at the moment))"],
  ["wrong_person", "(?:said )?(?:it's |it is |that's |i've got |i got )?(?:the )?wrong person|passed (?:me|us|it) on|(?:said )?someone else (?:deals with|looks after|handles) (?:it|that|staffing|this)"],
  ["rates", "(?:want|wants|wanted|need|needs|asked for|asked about|asking for|are asking for|is asking for|would like|'d like)(?: to know| to see)?(?: our| my| your| the| some)? (?:rates?|prices?|pricing|costs?|a quote|quote|rate card)"],
  ["interested", "(?:are |is |sound |sounds |seem |seems )?(?:very |really |quite )?(?:interested|keen)|want(?:s)? (?:to (?:talk|chat|know more|hear more|meet)|more (?:info|information|details))"],
  [null, "(?:have |has |'ve |'s )?(?:replied|responded|answered|(?:got|written|wrote|emailed|come|came) back(?: to (?:me|us))?)(?: to (?:me|us|my email|our email))?"],
];
const SAYS = TALK.map(([outcome, phrase]) => ({
  outcome,
  re: new RegExp(`^(?:(.{2,48}?)(?:\\s+|(?='re|'ve|'s)))??(?:'re |'ve |'s )?(?:just )?(?:said (?:that )?(?:they're|they are|they|it's|he's|she's) )?(?:${phrase})(?:\\s*(?:[:,–-]|from|at)\\s*(.{2,60}))?$`, "i"),
}));
const PRONOUN = /^(they|he|she|it|the venue|the manager|and they|so they|ok they|the last one)$/i;
/** "Ivy never replied", "has Oak Grill replied", "nobody replied": not news that a reply came. */
const NOT_A_VENUE = /\b(never|not|n't|hasn't|haven't|no ?(one|body)|any(one|body)?|who|which|when|if|why|how|did|does|has|have|is|are|i|i'm|we|we're|you|what|mark|move|put|set|find|show|until|before|unless|should|could|would|will|might|think|hope|they|them|mention|say|tell|add|include|rang|called|phoned|but|then)\b|[?,;]/i;

export type ReplyTalk = { outcome: Outcome | null; name?: string; n?: number };
/** "they want rates", "Oak Grill replied", "not interested: Ivy Hotel"; null when it isn't one of these. */
export function replyTalk(text: string): ReplyTalk | null {
  const t = text.trim().replace(/[’‘]/g, "'").replace(/\s+/g, " ").replace(/[.!]+$/, "");
  if (!t || t.length > 120) return null;
  for (const { outcome, re } of SAYS) {
    const m = t.match(re);
    if (!m) continue;
    const before = m[1]?.trim();
    const who = m[2]?.trim() || (before && !PRONOUN.test(before) ? before : undefined);
    if (who && (NOT_A_VENUE.test(who) || who.split(" ").length > 7)) return null;
    const n = who?.match(/^(?:number |no\.? ?|#)?(\d{1,2})$/i);
    return { outcome, ...(n ? { n: Number(n[1]) } : who ? { name: who } : {}) };
  }
  return null;
}

const PASTED = /^\s*(they|he|she|.{2,40}?)\s+(just )?(replied|said|wrote|wrote back|answered|came back|emailed back)( back)?( with)?( this)?\s*(:|\n)\s*/i;
/** A venue's reply pasted into the chat, and who it was from: read once, never kept. */
export function pastedReply(text: string): { body: string; name?: string } | null {
  const m = text.match(PASTED);
  const rest = m && text.slice(m[0].length).trim();
  // "They replied: Ivy Hotel" is a name; more than that is their message.
  if (m && rest && (rest.split(/\s+/).length > 5 || /\n/.test(rest))) return { body: rest, ...(PRONOUN.test(m[1].trim()) ? {} : { name: m[1].trim() }) };
  // A whole email, greeting on its own line first.
  if (/^(hi|hello|hey|dear|good (morning|afternoon|evening))\b[^\n]{0,40}\n/i.test(text.trim()) && text.trim().split(/\s+/).length > 6) return { body: text };
  if (/^on .{4,160}\bwrote:|^(from|sent|subject): .+$/im.test(text) || (/\n/.test(text.trim()) && /^(kind |best |warm )?regards,?$|^many thanks,?$|^sent from my /im.test(text))) return { body: text };
  return null;
}
