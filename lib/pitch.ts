import type { Lead } from "./types.ts";
import { complete } from "./llm.ts";

const agency = () => process.env.AGENCY_NAME || "Elite Professionals Team";
const sender = () => process.env.SENDER_NAME || "Swarnim";

export function templatePitch(lead: Lead): string {
  const roles = lead.roles.slice(0, 2).join(" and ").toLowerCase();
  return (
    `Hi, I'm ${sender()} from ${agency()}. I saw ${lead.company} is hiring for ${roles}. ` +
    `We supply vetted hospitality and security staff across London, often within 24 hours, so you're covered while you recruit permanently. ` +
    `Could I send over rates, or would a quick 10-minute call this week work?`
  );
}

// Short, personal outreach message. LLM if configured, template otherwise.
export async function draftPitch(lead: Lead): Promise<string> {
  const out = await complete(
    `You write cold outreach for ${agency()}: ${process.env.AGENCY_PITCH || "a London hospitality and security staffing agency"}. ` +
      `Write ONE message under 70 words to the General Manager or HR lead. Plain text, no links, no emojis, no subject line. ` +
      `Reference their specific open roles, offer temp cover while they hire, end with a low-friction question. Sign as ${sender()}.`,
    `Venue: ${lead.company} (${lead.location}). Sector: ${lead.sector}. Open roles: ${lead.roles.join(", ")}. Signal: ${lead.why}.`,
  );
  return out || templatePitch(lead);
}
