import type { Contact, Lead, Org } from "./types.ts";
import { markStatus } from "./followup.ts";
import { normaliseRole } from "./jobs.ts";
import { findLeads } from "./leads.ts";
import { callScript, draftPitch, emailFor } from "./pitch.ts";
import { whoToAsk } from "./people.ts";
import { findContact } from "./contacts.ts";
import { sendEmail, testMode } from "./email.ts";
import { bounced, retire } from "./bounce.ts";
import { verifyBeforeSend } from "./hunter.ts";
import { db } from "./db.ts";
import { overLimitMessage, use } from "./limits.ts";
import { paying } from "./billing.ts";
import { nameKey, reachable, venueToLead } from "./venues.ts";
import { LONDON } from "./geo.ts";

// Who is talking. The pipeline is shared by everyone in the agency (org);
// each member keeps their own last search, so "pitch 1" means their own list.
// The public demo only ever sees sample data and cannot look up contacts or send email.
export type Ctx = { org: Org; userId: string; demo?: boolean };

const HELP =
  `I'm StaffScout. I find London venues hiring right now and write the outreach for you.\n\n` +
  `Try:\n• "hotels hiring chefs"\n• "security in Shoreditch"\n• "who should I call today?"\n• "write to" and a venue's name\n• "pitch 1" to research and draft\n• "email 1", "call 1" or "edit 1 shorter"\n• "wrong 1" if a contact is wrong, and I'll research it again\n• "pipeline" to see your deals\n• "morning off" to stop the daily summary`;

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


const fmtLead = (l: Lead, i: number) =>
  `${i + 1}. ${l.company} (${l.location.split(",")[0]})\n   ${l.why}`;

/** "Write to the Copper Kettle" → "the copper kettle". Empty when the text names no venue. */
function venueNamed(t: string): string {
  const rest = t.replace(/^\S+\s*/, "").replace(/^(a |an )?(message|email|pitch|note|draft|text)?\s*(to|for)\s+/, "").replace(/[?.!]+$/, "").trim();
  return /^(it|that|this|them|one|again|it again|something|now|me|details|us)?$/.test(rest) ? "" : rest;
}

function parseArea(t: string): string {
  const m = t.match(/\bin ([a-z][a-z\s'-]{2,30})$/i);
  return m ? `${m[1].trim().replace(/\b[a-z]/g, (c) => c.toUpperCase())}, London` : "London";
}

function pickIndex(t: string): number | null {
  const m = t.match(/(?:#|\b)(\d{1,2})\b/);
  return m ? parseInt(m[1], 10) - 1 : null;
}

// UK PECR: limited companies can be emailed about business services; sole traders and partnerships need consent.
const SOLE_TRADER_NOTE =
  "\n\nI couldn't confirm this venue is a limited company. If it's a sole trader or partnership, you need their consent before emailing them again.";

const defined = <T extends object>(o: T): Partial<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;

// One inbound text in, one reply out. Must finish well under 15s.
export async function handle(ctx: Ctx, text: string, store = db()): Promise<string> {
  const t = text.trim().toLowerCase();
  const { org, userId } = ctx;
  const orgId = org.id;
  const s = await store.getSearch(orgId, userId);
  // Contact details a source already gave (phone, website) come first; the website lookup fills the rest.
  // Venues researched overnight answer straight away.
  const lookup = async (lead: Lead): Promise<Contact> =>
    ctx.demo ? {} : lead.known?.checkedAt ? lead.known : { ...lead.known, ...defined(await findContact(lead.company, 6000, lead.known?.website)) };

  if (!t || /^(start|hi|hello|hey|help|\?)\b/.test(t)) return HELP;

  // "block someone@venue.com" after a reply asking not to be contacted again.
  const block = t.match(/^(block|unsubscribe|optout|opt out)\s+(\S+)/);
  if (block && EMAIL.test(block[2])) {
    if (ctx.demo) return "Blocking works in your own account, not the demo.";
    await store.suppress(orgId, block[2]);
    return `Done. I won't email ${block[2]} again from your agency.`;
  }

  const morning = t.match(/^morning\s+(on|off)$/);
  if (morning) {
    if (ctx.demo) return "Morning messages work in your own account, not the demo.";
    await store.setMorning(userId, orgId, morning[1] === "on");
    return morning[1] === "on"
      ? "Morning messages on. Each morning I'll text you the best new venues and any follow-ups due."
      : `Morning messages off. Text "morning on" to start them again.`;
  }

  // "Who should I call today?": today's best venues that nobody in the agency has contacted yet.
  if (/^(who|which (venue|venues|ones?))\b.*\b(call|contact|ring|phone|email|message|today)\b/.test(t)) {
    if (ctx.demo) return `In your own account I'll list today's best venues to call. Here, try "hotels hiring chefs".`;
    const worked = new Set((await store.pipeline(orgId)).filter((l) => !["new", "drafted"].includes(l.status)).map((l) => l.id));
    const best = (await store.venuesNear(LONDON, 25, 2000))
      .filter((v) => reachable(v) && !worked.has(v.id))
      .map((v) => venueToLead(v))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    if (!best.length) return `Nobody new to call today. Try a search, e.g. "restaurants hiring chefs".`;
    s.leads = best;
    await store.saveSearch(orgId, userId, s);
    return (
      `Today's best to call:\n\n` +
      best.map((l, i) => `${fmtLead(l, i)}${l.known?.phone ? `\n   ${l.known.phone}` : ""}`).join("\n\n") +
      `\n\nSay "pitch 1" and I'll write to the first one, or "call 1" for what to say.`
    );
  }

  if (/^(pipeline|deals|status|crm)\b/.test(t)) {
    const all = await store.pipeline(orgId);
    if (!all.length) return `Pipeline is empty. Find leads first, e.g. "hotels hiring housekeeping".`;
    return (
      `Pipeline (${all.length}):\n` +
      all.map((l, i) => `${i + 1}. ${l.company}: ${l.status}`).join("\n") +
      `\n\nUpdate with e.g. "won 1", "meeting 2", "lost 3".`
    );
  }

  // "wrong 2": the contact for a venue is wrong (left, bounced, a different venue). Its research is
  // redone tonight, before the others, and the agency's saved copy is cleared so the next pitch
  // uses what tonight finds.
  const wrong = t.match(/^wrong(?: contact| person| email| number)?\s*#?(\d{1,2})$/);
  if (wrong) {
    const found = s.leads[parseInt(wrong[1], 10) - 1];
    if (!found) return `No venue #${wrong[1]} in your last list. Search first, then say "wrong 1".`;
    if (ctx.demo) return "Thanks! In your own account that sends the venue back for research.";
    const venue = found.venueId ? await store.getVenue(found.venueId) : null;
    if (venue?.contact) {
      const { checkedAt: _c, v: _v, ...rest } = venue.contact;
      venue.contact = rest;
      await store.saveVenues([venue]);
    }
    const lead = await store.getLead(orgId, found.id);
    if (lead) {
      lead.contact = undefined;
      lead.known = undefined;
      await store.saveLead(orgId, lead);
    }
    return `Thanks, I'll research ${found.company} again tonight and look for the right person. Text "pitch ${wrong[1]}" tomorrow for the update.`;
  }

  const statusCmd = t.match(/^(replied|meeting|won|lost|contacted)\s*#?(\d{1,2})$/);
  if (statusCmd) {
    const all = await store.pipeline(orgId);
    const l = all[parseInt(statusCmd[2], 10) - 1];
    if (!l) return `No deal #${statusCmd[2]}. Text "pipeline" to see the list.`;
    markStatus(l, statusCmd[1] as Lead["status"]);
    await store.saveLead(orgId, l);
    return `${l.company} marked as ${l.status}.${l.status === "won" ? " Nice one." : ""}`;
  }

  if (/^(pitch|draft|write|contact|text|email|call|edit)\b/.test(t)) {
    const verb = t.split(/\s+/)[0];
    let i = pickIndex(t) ?? 0;
    // "write to the Copper Kettle": find it by name in the list, the agency's venues or the venue store.
    const named = verb !== "edit" && pickIndex(t) == null ? venueNamed(t) : "";
    if (named) {
      const key = nameKey(named);
      const same = (name: string) => key.length >= 3 && (nameKey(name) === key || nameKey(name).includes(key));
      i = s.leads.findIndex((l) => same(l.company));
      if (i < 0) {
        const hit =
          (await store.pipeline(orgId)).find((l) => same(l.company)) ??
          (ctx.demo ? undefined : (await store.venuesNear(LONDON, 25, 2000)).filter((v) => same(v.name)).map((v) => venueToLead(v)).sort((a, b) => b.score - a.score)[0]);
        if (!hit) return `I couldn't find ${named}. Try a search first, e.g. "restaurants hiring chefs", then "pitch 1".`;
        s.leads = [...s.leads, hit].slice(-30);
        i = s.leads.length - 1;
        await store.saveSearch(orgId, userId, s);
      }
    }
    const found = s.leads[i];
    if (!found) return `Search first, then say "pitch 1". e.g. "restaurants hiring chefs".`;
    // Keep what the team already knows about this venue: stage, draft, contact and owner.
    const lead = (await store.getLead(orgId, found.id)) ?? { ...found, owner: userId };
    const n = i + 1;
    s.selected = lead.id;
    const save = () => Promise.all([store.saveLead(orgId, lead), store.saveSearch(orgId, userId, s)]);
    const draft = async (instruction?: string) => {
      if (!ctx.demo && !(await use(orgId, "draft"))) return null;
      return draftPitch(lead, org, instruction);
    };

    if (verb === "edit") {
      const instruction = text.trim().replace(/^edit\s*#?\d{0,2}\s*/i, "").slice(0, 200);
      if (!instruction) return `Tell me what to change, e.g. "edit ${n} shorter".`;
      const d = await draft(instruction);
      if (!d) return overLimitMessage("draft");
      lead.draft = d;
      await save();
      return `New draft for ${lead.company}:\n\n"${lead.draft}"\n\nReply "email ${n}" to send it.`;
    }

    if (verb === "call") {
      lead.contact ??= await lookup(lead);
      await save();
      const { phone, website } = lead.contact;
      const how = phone
        ? `Call ${lead.company}: ${phone}`
        : `I couldn't find a number for ${lead.company}. ${website ? `Their website: ${website}` : "Search their name to get it."}`;
      return `${how}\n\n${callScript(lead, org)}\n\nThen text "contacted N" or "meeting N" using the number from "pipeline".`;
    }

    if (verb === "email") {
      if (ctx.demo) return "Sending email works in your own StaffScout account, not the demo. Start a free trial to try it.";
      const [d, contact] = await Promise.all([lead.draft ?? draft(), lead.contact ?? lookup(lead)]);
      if (!d) return overLimitMessage("draft");
      lead.draft = d;
      lead.contact = contact;
      const live = !testMode(org);
      if (live && contact.email && (await store.isSuppressed(orgId, contact.email))) {
        await save();
        return `Not sent: ${contact.email} asked not to be emailed again.`;
      }
      if (live && contact.email && (await bounced(contact.email))) {
        // Forget the dead address, so the next lookup reads the venue's fresh research.
        const dead = contact.email;
        const { email: _gone, ...rest } = lead.known ?? {};
        lead.contact = undefined;
        if (lead.known) lead.known = rest;
        await save();
        return `Not sent: ${dead} bounced before, so it doesn't exist any more. I'll look for a better address tonight. Try "call ${n}" meanwhile.`;
      }
      // Live only: Hunter checks the address first (free plan, cached 90 days, shared via the venue).
      // A clear "invalid" stops it; catch-all, unknown or no answer still sends.
      if (live && contact.email) {
        const venue = lead.venueId ? await store.getVenue(lead.venueId) : null;
        const check = await verifyBeforeSend(contact.email, [contact.verified, lead.known?.verified, venue?.contact?.verified]);
        if (check === "invalid") {
          const dead = contact.email;
          await retire(dead, orgId);
          const { email: _gone, verified: _check, ...rest } = lead.known ?? {};
          lead.contact = undefined;
          if (lead.known) lead.known = rest;
          await save();
          return `Not sent: ${dead} doesn't exist (Hunter's email check), so I've retired it. I'll look for a better address tonight. Try "call ${n}" meanwhile.`;
        }
        if (check) {
          contact.verified = check;
          if (venue?.contact?.email?.toLowerCase() === check.email && venue.contact.verified?.at !== check.at) {
            venue.contact.verified = check;
            await store.saveVenues([venue]);
          }
        }
      }
      const unpaid = !paying(org);
      if (!(await use(orgId, "email", new Date(), unpaid))) return overLimitMessage("email", unpaid);
      const res = await sendEmail(contact.email, emailFor(lead, org), org);
      if (res.ok) markStatus(lead, "contacted");
      else if (lead.status === "new") lead.status = "drafted";
      await save();
      if (!res.ok) return `Not sent: ${res.error}`;
      return !live
        ? `Test mode: sent the ${lead.company} email to your own inbox, not to the venue. Marked as contacted. Tick "Send emails to venues" in Settings when you're ready.`
        : `Sent to ${contact.email}. ${lead.company} marked as contacted.${lead.limitedCompany ? "" : SOLE_TRADER_NOTE}`;
    }

    const [d, contact] = await Promise.all([draft(), lead.contact ?? lookup(lead)]);
    if (!d) return overLimitMessage("draft");
    lead.draft = d;
    lead.contact = contact;
    if (lead.status === "new") lead.status = "drafted";
    await save();
    const bits = [contact.email, contact.phone].filter(Boolean).join(", ");
    const who = bits
      ? `Contact${contact.website ? ` (from ${contact.website}` : " (from public listings"}, please check): ${bits}`
      : contact.website
        ? `No email or phone found. Their website: ${contact.website}`
        : "I couldn't find their website.";
    const person = whoToAsk(lead.people)[0];
    const ask = person
      ? `\nAsk for: ${person.name} (${person.role}${person.email ? `, ${person.email}` : ""}, from ${person.source})`
      : "\nAsk for: the General Manager";
    return `Draft for ${lead.company}:\n\n"${lead.draft}"\n\n${who}${ask}\n\nReply "email ${n}", "call ${n}" or "edit ${n} shorter".`;
  }

  const selected = /^(sent|done|ok sent)\b/.test(t) && s.selected ? await store.getLead(orgId, s.selected) : null;
  if (selected) {
    const l = selected;
    markStatus(l, "contacted");
    await store.saveLead(orgId, l);
    return `Logged ${l.company} as contacted. I'll keep it in your pipeline. Text "pipeline" anytime.`;
  }

  if (/^(more|next)\b/.test(t) && s.leads.length > 3) {
    return s.leads.slice(3, 6).map((l, i) => fmtLead(l, i + 3)).join("\n\n") + `\n\nSay "pitch 4" to draft one.`;
  }

  const role = normaliseRole(t);
  if (role) {
    const area = parseArea(t);
    const hotels = /hotel/.test(t);
    if (!ctx.demo && !(await use(orgId, "search"))) return overLimitMessage("search");
    const { leads, live } = await findLeads(role, area, hotels, { demo: ctx.demo });
    s.leads = leads.slice(0, 10);
    await store.saveSearch(orgId, userId, s);
    if (!leads.length) return `No fresh ads for ${ROLE_LABEL[role]} near ${area.split(",")[0]} right now. Try another role or "in Westminster".`;
    return (
      `${leads.length} venue${leads.length > 1 ? "s" : ""} ${leads.every((l) => l.adCount > 0) ? "hiring" : "that may need"} ${ROLE_LABEL[role]} ${area === "London" ? "in" : "near"} ${area.split(",")[0]}${live ? "" : " (sample data)"}. Top picks:\n\n` +
      leads.slice(0, 3).map(fmtLead).join("\n\n") +
      `\n\nSay "pitch 1" and I'll write the outreach.`
    );
  }

  return `I didn't catch that. ${HELP}`;
}
