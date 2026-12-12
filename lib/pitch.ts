import type { Lead } from "./types.ts";
import { complete } from "./llm.ts";

const agency = () => process.env.AGENCY_NAME || "Elite Professionals Team";
const sender = () => process.env.SENDER_NAME || "Swarnim";

// Added in code, not by the model, so the introduction and proof point are always exact.
// AGENCY_PROOF is optional: only set it to claims and client names you may share.
function frame(body: string): string {
  const proof = process.env.AGENCY_PROOF?.trim();
  return `Hi there, I'm ${sender()} from ${agency()}.${proof ? ` ${proof}` : ""} ${body}`;
}

// The model sometimes invents assurances despite the prompt, so drop those sentences.
const UNBACKED = /\b(all (of )?(our )?(staff|chefs|candidates|team)|vetted|fully (qualified|trained|checked)|guarantee[ds]?)\b/i;
export function dropClaims(body: string): string {
  return (body.match(/[^.!?]+[.!?]*/g) ?? []).filter((s) => !UNBACKED.test(s)).join("").trim();
}

export function templatePitch(lead: Lead): string {
  const roles = lead.roles.slice(0, 2).join(" and ").toLowerCase();
  return frame(
    `I saw ${lead.company} is hiring for ${roles}. ` +
      `We supply vetted hospitality and security staff across London, often within 24 hours, so you're covered while you recruit permanently. ` +
      `Could I send over rates, or would a quick 10-minute call this week work?`,
  );
}

// Short, personal outreach message. LLM if configured, template otherwise.
export async function draftPitch(lead: Lead, instruction?: string): Promise<string> {
  const started = Date.now();
  const raw = await complete(
    `You write cold outreach for ${agency()}: ${process.env.AGENCY_PITCH || "a London hospitality and security staffing agency"}. ` +
      `Write only the body of a message to the General Manager or HR lead: under 45 words, plain text, no links, no emojis, no subject line. ` +
      `No greeting, introduction or sign-off, because those are added separately. Never use bracketed placeholders. ` +
      `Reference their specific open roles, offer temp cover while they hire, end with a low-friction question. ` +
      `Only mention staff types relevant to those roles; SIA licences apply only to security staff. Do not name clients or claim a track record. ` +
      `Do not promise availability, dates or timing: never say anyone is ready now or can start today or tomorrow. ` +
      `Do not describe the experience, qualifications or vetting of staff beyond what is stated above.`,
    `Venue: ${lead.company} (${lead.location}). Sector: ${lead.sector}. Open roles: ${lead.roles.join(", ")}. Signal: ${lead.why}.` +
      (instruction ? ` The agency owner asks for this change: ${instruction}. Current draft: ${lead.draft ?? "none"}` : ""),
  );
  const body = raw ? dropClaims(raw) : "";
  if (body) {
    const model = (process.env.LLM_MODEL || "gpt-4o-mini").split("/").pop();
    const host = process.env.LLM_BASE_URL?.includes("nebius") ? " on Nebius Token Factory" : "";
    lead.draftedBy = `${model}${host}, ${((Date.now() - started) / 1000).toFixed(1)}s`;
    return frame(body);
  }
  if (!(instruction && lead.draft)) lead.draftedBy = undefined;
  // A failed edit keeps the current draft instead of silently replacing it.
  return instruction && lead.draft ? lead.draft : templatePitch(lead);
}

export function emailFor(lead: Lead): { subject: string; text: string } {
  return {
    subject: `Temporary staff cover for ${lead.company}`,
    text: `${lead.draft}\n\nBest regards,\n${sender()}\n${agency()}`,
  };
}

export function callScript(lead: Lead): string {
  const role = lead.roles[0];
  return (
    `1. "Hi, it's ${sender()} from ${agency()}. Who looks after temporary staffing?"\n` +
    `2. "I saw you're hiring a ${role}. We can cover shifts while you recruit."\n` +
    `3. "Could I email our rates, or book 10 minutes this week?"`
  );
}
