import type { Lead } from "./types.ts";
import { normaliseRole, searchJobs } from "./jobs.ts";
import { toLeads } from "./score.ts";
import { callScript, draftPitch, emailFor } from "./pitch.ts";
import { findContact } from "./contacts.ts";
import { sendEmail, testMode } from "./email.ts";
import { canSendOutreach } from "./privacy.ts";
import { loadUser, saveUser } from "./store.ts";

const HELP =
  `I'm StaffScout. I find London venues hiring right now and write the outreach for you.\n\n` +
  `Try:\n• "hotels hiring chefs"\n• "security in Shoreditch"\n• "pitch 1" to research and draft\n• "email 1", "call 1" or "edit 1 shorter"\n• "pipeline" to see your deals`;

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

const byline = (l: Lead) => (l.draftedBy ? `\n\nDrafted by ${l.draftedBy}` : "");

const fmtLead = (l: Lead, i: number) =>
  `${i + 1}. ${l.company} (${l.location.split(",")[0]}), score ${l.score}\n   ${l.why}`;

function parseArea(t: string): string {
  const m = t.match(/\bin ([a-z][a-z\s'-]{2,30})$/i);
  return m ? `${m[1].trim().replace(/\b[a-z]/g, (c) => c.toUpperCase())}, London` : "London";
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

  if (/^(pitch|draft|write|contact|text|email|call|edit)\b/.test(t)) {
    const verb = t.split(/\s+/)[0];
    const i = pickIndex(t) ?? 0;
    const found = s.lastSearch[i];
    if (!found) return `Search first, then say "pitch 1". e.g. "restaurants hiring chefs".`;
    // Keep what we already know about this venue: stage, draft and contact.
    const lead = s.pipeline[found.id] ?? found;
    const n = i + 1;
    s.pipeline[lead.id] = lead;
    s.selected = lead.id;
    const save = () => saveUser(user, s);

    if (verb === "edit") {
      const instruction = text.trim().replace(/^edit\s*#?\d{0,2}\s*/i, "").slice(0, 200);
      if (!instruction) return `Tell me what to change, e.g. "edit ${n} shorter".`;
      lead.draft = await draftPitch(lead, instruction);
      await save();
      return `New draft for ${lead.company}:\n\n"${lead.draft}"${byline(lead)}\n\nReply "email ${n}" to send it.`;
    }

    if (verb === "call") {
      lead.contact ??= await findContact(lead.company);
      await save();
      const { phone, website } = lead.contact;
      const how = phone
        ? `Call ${lead.company}: ${phone}`
        : `I couldn't find a number for ${lead.company}. ${website ? `Their website: ${website}` : "Search their name to get it."}`;
      return `${how}\n\n${callScript(lead)}\n\nThen text "contacted N" or "meeting N" using the number from "pipeline".`;
    }

    if (verb === "email") {
      if (!canSendOutreach(user)) return "Sending email only works from the agency's iMessage, not the web tester.";
      const [draft, contact] = await Promise.all([
        lead.draft ?? draftPitch(lead),
        lead.contact ?? findContact(lead.company),
      ]);
      lead.draft = draft;
      lead.contact = contact;
      const res = await sendEmail(contact.email, emailFor(lead));
      if (res.ok) lead.status = "contacted";
      else if (lead.status === "new") lead.status = "drafted";
      await save();
      if (!res.ok) return `Not sent: ${res.error}`;
      return testMode()
        ? `Test mode: sent the ${lead.company} email to your test inbox, not to the venue. Marked as contacted.`
        : `Sent to ${contact.email}. ${lead.company} marked as contacted.`;
    }

    const [draft, contact] = await Promise.all([draftPitch(lead), lead.contact ?? findContact(lead.company)]);
    lead.draft = draft;
    lead.contact = contact;
    if (lead.status === "new") lead.status = "drafted";
    await save();
    const bits = [contact.email, contact.phone].filter(Boolean).join(", ");
    const who = bits
      ? `Contact (from ${contact.website}, please check): ${bits}`
      : contact.website
        ? `No email or phone found. Their website: ${contact.website}`
        : "I couldn't find their website.";
    return `Draft for ${lead.company}:\n\n"${lead.draft}"${byline(lead)}\n\n${who}\n\nReply "email ${n}", "call ${n}" or "edit ${n} shorter".`;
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
    const hotels = /hotel/.test(t);
    const { ads, live } = await searchJobs(role, area, hotels);
    let leads = toLeads(ads);
    // Show hotels only when there are enough of them; otherwise keep the pure score order.
    const onlyHotels = leads.filter((l) => l.sector === "hotel");
    if (hotels && onlyHotels.length >= 3) leads = onlyHotels;
    s.lastSearch = leads.slice(0, 10);
    await saveUser(user, s);
    if (!leads.length) return `No fresh ads for ${ROLE_LABEL[role]} near ${area.split(",")[0]} right now. Try another role or "in Westminster".`;
    return (
      `${leads.length} venue${leads.length > 1 ? "s" : ""} hiring ${ROLE_LABEL[role]} ${area === "London" ? "in" : "near"} ${area.split(",")[0]}${live ? "" : " (sample data)"}. Top picks:\n\n` +
      leads.slice(0, 3).map(fmtLead).join("\n\n") +
      `\n\nSay "pitch 1" and I'll write the outreach.`
    );
  }

  return `I didn't catch that. ${HELP}`;
}
