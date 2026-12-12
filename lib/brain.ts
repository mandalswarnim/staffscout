import type { Lead } from "./types.ts";
import { normaliseRole, searchJobs } from "./jobs.ts";
import { toLeads } from "./score.ts";
import { draftPitch } from "./pitch.ts";
import { loadUser, saveUser } from "./store.ts";

const HELP =
  `I'm StaffScout. I find London venues hiring right now and write the outreach for you.\n\n` +
  `Try:\n• "hotels hiring chefs"\n• "security in Shoreditch"\n• "pitch 1" to draft a message\n• "pipeline" to see your deals`;

const ROLE_LABEL: Record<string, string> = {
  chef: "chefs",
  waiter: "waiting staff",
  bartender: "bartenders",
  housekeeping: "housekeeping staff",
  security: "security staff",
  events: "event staff",
  any: "hospitality staff",
};

const fmtLead = (l: Lead, i: number) =>
  `${i + 1}. ${l.company} (${l.location.split(",")[0]}), score ${l.score}\n   ${l.why}`;

function parseArea(t: string): string {
  const m = t.match(/\bin ([a-z][a-z\s'-]{2,30})$/i);
  return m ? `${m[1].trim()}, London` : "London";
}

function pickIndex(t: string): number | null {
  const m = t.match(/(?:#|\b)(\d{1,2})\b/);
  return m ? parseInt(m[1], 10) - 1 : null;
}

// One inbound text in, one reply out. Must finish well under 15s.
export async function handle(user: string, text: string): Promise<string> {
  const t = text.trim().toLowerCase();
  const s = await loadUser(user);

  if (!t || /^(start|hi|hello|hey|help|\?)\b/.test(t)) return HELP;

  if (/^(pipeline|deals|status|crm)\b/.test(t)) {
    const all = Object.values(s.pipeline);
    if (!all.length) return `Pipeline is empty. Find leads first, e.g. "hotels hiring housekeeping".`;
    return (
      `Pipeline (${all.length}):\n` +
      all.map((l, i) => `${i + 1}. ${l.company}: ${l.status}`).join("\n") +
      `\n\nUpdate with e.g. "won 1", "meeting 2", "lost 3".`
    );
  }

  const statusCmd = t.match(/^(replied|meeting|won|lost|contacted)\s*#?(\d{1,2})$/);
  if (statusCmd) {
    const all = Object.values(s.pipeline);
    const l = all[parseInt(statusCmd[2], 10) - 1];
    if (!l) return `No deal #${statusCmd[2]}. Text "pipeline" to see the list.`;
    l.status = statusCmd[1] as Lead["status"];
    await saveUser(user, s);
    return `${l.company} marked as ${l.status}.${l.status === "won" ? " Nice one." : ""}`;
  }

  if (/^(pitch|draft|write|contact|text|email)\b/.test(t)) {
    const i = pickIndex(t) ?? 0;
    const lead = s.lastSearch[i];
    if (!lead) return `Search first, then say "pitch 1". e.g. "restaurants hiring chefs".`;
    lead.draft = await draftPitch(lead);
    lead.status = "drafted";
    s.pipeline[lead.id] = lead;
    s.selected = lead.id;
    await saveUser(user, s);
    return `Draft for ${lead.company}:\n\n"${lead.draft}"\n\nReply "sent" once you've sent it and I'll track it in your pipeline.`;
  }

  if (/^(sent|done|ok sent)\b/.test(t) && s.selected && s.pipeline[s.selected]) {
    const l = s.pipeline[s.selected];
    l.status = "contacted";
    await saveUser(user, s);
    return `Logged ${l.company} as contacted. I'll keep it in your pipeline. Text "pipeline" anytime.`;
  }

  if (/^(more|next)\b/.test(t) && s.lastSearch.length > 3) {
    return s.lastSearch.slice(3, 6).map((l, i) => fmtLead(l, i + 3)).join("\n\n") + `\n\nSay "pitch 4" to draft one.`;
  }

  const role = normaliseRole(t);
  if (role) {
    const area = parseArea(t);
    const { ads, live } = await searchJobs(role, area);
    let leads = toLeads(ads);
    if (/hotel/.test(t)) leads = leads.filter((l) => l.sector === "hotel").concat(leads.filter((l) => l.sector !== "hotel"));
    s.lastSearch = leads.slice(0, 10);
    await saveUser(user, s);
    if (!leads.length) return `No fresh ads for ${ROLE_LABEL[role]} in ${area} right now. Try another role or "in Westminster".`;
    return (
      `${leads.length} venue${leads.length > 1 ? "s" : ""} hiring ${ROLE_LABEL[role]} in ${area.split(",")[0]}${live ? "" : " (sample data)"}. Top picks:\n\n` +
      leads.slice(0, 3).map(fmtLead).join("\n\n") +
      `\n\nSay "pitch 1" and I'll write the outreach.`
    );
  }

  return `I didn't catch that. ${HELP}`;
}
