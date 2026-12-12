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

export function templatePitch(lead: Lead): string {
  const roles = lead.roles.slice(0, 2).join(" and ").toLowerCase();
  return frame(
    `I saw ${lead.company} is hiring for ${roles}. ` +
      `We supply vetted hospitality and security staff across London, often within 24 hours, so you're covered while you recruit permanently. ` +
      `Could I send over rates, or would a quick 10-minute call this week work?`,
  );
}

// Short, personal outreach message. LLM if configured, template otherwise.
export async function draftPitch(lead: Lead): Promise<string> {
  const body = await complete(
    `You write cold outreach for ${agency()}: ${process.env.AGENCY_PITCH || "a London hospitality and security staffing agency"}. ` +
      `Write only the body of a message to the General Manager or HR lead: under 45 words, plain text, no links, no emojis, no subject line. ` +
      `No greeting, introduction or sign-off, because those are added separately. Never use bracketed placeholders. ` +
      `Reference their specific open roles, offer temp cover while they hire, end with a low-friction question. ` +
      `Only mention staff types relevant to those roles; SIA licences apply only to security staff. Do not name clients or claim a track record.`,
    `Venue: ${lead.company} (${lead.location}). Sector: ${lead.sector}. Open roles: ${lead.roles.join(", ")}. Signal: ${lead.why}.`,
  );
  return body ? frame(body) : templatePitch(lead);
}
