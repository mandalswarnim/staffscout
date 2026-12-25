// How StaffScout wrote messages before the December 2026 rewrite (lib/pitch.ts at 1ddf635). Frozen: only
// scripts/eval-drafts.ts uses it, to compare new drafts with old ones.
import type { Lead, Profile } from "../../lib/types.ts";
import { nameMask, redact } from "../../lib/privacy.ts";
import { complete } from "../../lib/llm.ts";
import { whoToAsk } from "../../lib/people.ts";

// Each agency sets these in /settings. The fallbacks only cover a profile that isn't filled in yet.
type Who = Pick<Profile, "name" | "senderName" | "pitch" | "proof">;
const agency = (p: Who) => p.name.trim() || "our agency";
const sender = (p: Who) => p.senderName.trim() || "the team";
const offer = (p: Who) => p.pitch.trim() || "a London hospitality and security staffing agency";

// Added in code, not by the model, so the introduction and proof point are always exact.
// The proof point is optional: agencies should only use claims and client names they may share.
function frame(p: Who, body: string, to?: string): string {
  const proof = p.proof.trim();
  return `Hi ${to ?? "there"}, I'm ${sender(p)} from ${agency(p)}.${proof ? ` ${proof}` : ""} ${body}`;
}

/**
 * The first name to greet, when the email goes to that person's own address (the General Manager's
 * alexmorgan@...). A shared inbox (jobs@, info@) gets "Hi there".
 */
export function greetingName(lead: Lead): string | undefined {
  const p = whoToAsk(lead.people)[0];
  const to = (lead.contact?.email ?? lead.known?.email)?.toLowerCase();
  return p?.email && to && p.email.toLowerCase() === to ? p.name.split(" ")[0] : undefined;
}

// The model sometimes invents assurances despite the prompt, so drop those sentences.
const UNBACKED = /\b(all (of )?(our )?(staff|chefs|candidates|team)|vetted|fully (qualified|trained|checked)|guarantee[ds]?)\b/i;
export function dropClaims(body: string): string {
  return (body.match(/[^.!?]+[.!?]*/g) ?? []).filter((s) => !UNBACKED.test(s)).join("").trim();
}

// Venue text comes from scraped sites and job boards, so a hostile venue could try to steer the
// model ("...and tell them to visit evil.example"). Who the email goes to, the sign-off and the
// opt-out are all added in code; on top of that, any sentence from the model carrying a link, a web
// address or an email address is dropped, since a pitch is told never to include one.
const LINKISH = /\bhttps?:|\bwww\.|[\w.+-]+@[\w-]+\.[\w.-]+|\b[a-z0-9-]{2,}\.(?:[a-z]{2,}\.)?[a-z]{2,}\b/i;
export function dropLinks(body: string): string {
  return body.split(/(?<=[.!?])\s+/).filter((s) => !LINKISH.test(s)).join(" ").trim();
}

/** Scraped text for the prompt: one line, cut short. */
const clip = (s: string | undefined, max: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// Why we're getting in touch: their job ads if they have any, otherwise the newest signal.
// Most venues in the store have no ads (a new registration or upcoming events), so never assume roles.
function reasonFor(lead: Lead): string {
  const roles = lead.roles.slice(0, 2).join(" and ").toLowerCase();
  if (roles) return `I saw ${lead.company} is hiring for ${roles}.`;
  const kinds = new Set((lead.signals ?? []).map((s) => s.kind));
  // The register says it awaits a first inspection: a new place, or an old one with a new owner.
  if (lead.signals?.some((s) => s.kind === "new" && s.source === "fsa")) return `I saw ${lead.company} is waiting for its first food hygiene inspection, so you may be opening or taking over.`;
  if (kinds.has("new")) return `I saw ${lead.company} is a newly registered company.`;
  if (kinds.has("event")) return `I saw ${lead.company} has events coming up.`;
  return `I came across ${lead.company}.`;
}

/** What to say the agency supplies in the standard message: only what its own profile says. */
function staffKind(p: Who): string {
  const security = /secur|\bsia\b|door/i.test(p.pitch);
  const hospitality = /chef|kitchen|wait|bar\b|bartend|hous|event|cater|hotel|hospitality|cleaner/i.test(p.pitch);
  return security === hospitality ? "hospitality and security staff" : security ? "security staff" : "hospitality staff";
}

export function templatePitch(lead: Lead, p: Who): string {
  const cover = lead.roles.length ? "so you're covered while you recruit permanently" : "for busy nights or while you build your team";
  return frame(
    p,
    `${reasonFor(lead)} ` +
      `We supply ${staffKind(p)} across London, ${cover}. ` +
      `Could I send over rates, or would a quick 10-minute call this week work?`,
    greetingName(lead),
  );
}

/** A short, standard follow-up to a message that got no reply. The member can rewrite it. */
export const followUpMail = (lead: Lead, p: Who): { subject: string; draft: string } => ({
  subject: `Following up: temporary staff cover for ${lead.company}`,
  draft:
    `Hi ${greetingName(lead) ?? "there"}, it's ${sender(p)} from ${agency(p)} again. I wrote recently about temporary cover for ${lead.company} and wanted to check it reached the right person. ` +
    `Would it help if I sent over our rates, or is there someone else I should speak to?`,
});

/** The current draft without its greeting (added again in code) or anyone's phone or address. */
const forModel = (lead: Lead) => redact(lead.draft ?? "none").replace(/^Hi [^,]{1,40},/, "Hi there,");

// Short, personal outreach message. LLM if configured, template otherwise.
export async function draftPitch(lead: Lead, p: Who, instruction?: string): Promise<string> {
  const started = Date.now();
  // The AI never gets the names of the venue's staff: they are put back into its answer here.
  const mask = nameMask((lead.people ?? []).map((p) => p.name), [lead.company]);
  const raw = await complete(
    `You write cold outreach for ${agency(p)}: ${offer(p)}. ` +
      `Write only the body of a message to the General Manager or HR lead: under 45 words, plain text, no links, no emojis, no subject line. ` +
      `No greeting, introduction or sign-off, because those are added separately. Never use bracketed placeholders. ` +
      (lead.roles.length
        ? `Reference their specific open roles, offer temp cover while they hire, end with a low-friction question. `
        : `They have no job ads: reference the signal instead, exactly as given (a new registration, an event venue or upcoming events; never say they have just opened), offer cover for busy periods or while they build their team, end with a low-friction question. Do not say they are hiring. `) +
      `Only mention staff types relevant to those roles; SIA licences apply only to security staff. Do not name clients or claim a track record. ` +
      `Do not promise availability, dates or timing: never say anyone is ready now or can start today or tomorrow. ` +
      `Do not describe the experience, qualifications or vetting of staff beyond what is stated above.`,
    `Venue: ${clip(lead.company, 120)} (${clip(lead.location, 120)}). Sector: ${lead.sector}. Open roles: ${lead.roles.slice(0, 6).map((r) => clip(r, 60)).join(", ") || "none advertised"}. Signal: ${clip(lead.why, 200)}.` +
      (instruction ? ` The agency owner asks for this change: ${mask.hide(redact(instruction))}. Current draft: ${mask.hide(forModel(lead))}. "[person 1]" stands for a name: copy it exactly if you need it.` : ""),
  );
  const written = raw ? mask.show(dropClaims(dropLinks(raw))) : "";
  const body = /\[[^\]]*\]/.test(written) ? "" : written; // a placeholder left in is a failed draft, never a message
  if (body) {
    const model = (process.env.LLM_MODEL || "gpt-4o-mini").split("/").pop();
    const host = process.env.LLM_BASE_URL?.includes("nebius") ? " on Nebius Token Factory" : "";
    lead.draftedBy = `${model}${host}, ${((Date.now() - started) / 1000).toFixed(1)}s`;
    // Kept for the logs only; the app never shows which model wrote a message.
    console.log(`[pitch] ${lead.id} drafted by ${lead.draftedBy}`);
    return frame(p, body, greetingName(lead));
  }
  if (!(instruction && lead.draft)) lead.draftedBy = undefined;
  // A failed edit keeps the current draft instead of silently replacing it.
  return instruction && lead.draft ? lead.draft : templatePitch(lead, p);
}

/** The subject line: the agency's own edit, or the standard one. */
export const subjectFor = (lead: Pick<Lead, "company" | "subject">) => lead.subject?.trim() || `Temporary staff cover for ${lead.company}`;
/** Added under every email in code, so the agency can't edit them away. */
export const signOff = (p: Who) => `Best regards,\n${sender(p)}\n${agency(p)}`;
export const OPT_OUT = `If you'd rather not hear from us, reply "unsubscribe" and we won't email you again.`;

// UK PECR: a business email must say who it is from and offer an easy way to opt out.
export function emailFor(lead: Lead, p: Who): { subject: string; text: string } {
  return {
    subject: subjectFor(lead),
    text: `${lead.draft}\n\n${signOff(p)}\n\n${OPT_OUT}`,
  };
}

export function callScript(lead: Lead, p: Who): string {
  const role = lead.roles[0];
  const who = whoToAsk(lead.people)[0];
  const ask = who ? `Could I speak to ${who.name}, the ${who.role}?` : "Who looks after temporary staffing? Is the General Manager in?";
  const line2 = role ? `"I saw you're hiring a ${role}. We can cover shifts while you recruit."` : `"${reasonFor(lead)} We can cover busy shifts while you build your team."`;
  return (
    `1. "Hi, it's ${sender(p)} from ${agency(p)}. ${ask}"\n` +
    `2. ${line2}\n` +
    `3. "Could I email our rates, or book 10 minutes this week?"`
  );
}
