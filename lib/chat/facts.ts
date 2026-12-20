import type { Db } from "../db.ts";
import type { Org } from "../types.ts";
import { access, paying } from "../billing.ts";
import { followUpDue } from "../followup.ts";
import { cap, since, type UsageKind } from "../limits.ts";
import { testMode } from "../email.ts";
import { STAGE_WORD } from "../brain.ts";

// What the AI may know when it answers a question ("how many did I contact this week?"): figures
// about this agency only, computed here in code. Nothing about other agencies ever goes in.

const DAY = 864e5;

export async function factsFor(org: Org, userId: string, store: Db, now = new Date()): Promise<Record<string, unknown>> {
  const t = now.getTime();
  const all = await store.pipeline(org.id);
  const byStage: Record<string, number> = {};
  for (const l of all) byStage[STAGE_WORD[l.status]] = (byStage[STAGE_WORD[l.status]] ?? 0) + 1;
  const contactedWithin = (days: number) => all.filter((l) => l.contactedAt && t - Date.parse(l.contactedAt) < days * DAY).length;
  const used = async (k: UsageKind) => ({ used: await store.usageSince(org.id, k, since(k, now)), limit: cap(k, k === "email" && !paying(org)) });
  const a = access(org, t);
  return {
    today: now.toISOString().slice(0, 10),
    agency: org.name || "not set yet",
    venuesWorked: all.length,
    byStage,
    contactedLast7Days: contactedWithin(7),
    contactedLast30Days: contactedWithin(30),
    contactedByThisMemberLast7Days: all.filter((l) => l.owner === userId && l.contactedAt && t - Date.parse(l.contactedAt) < 7 * DAY).length,
    followUpsDueNow: all.filter((l) => followUpDue(l, t) !== null).length,
    emailsToday: await used("email"),
    searchesThisMonth: await used("search"),
    draftsThisMonth: await used("draft"),
    plan: a.ok ? (a.state === "active" ? "subscribed" : `${a.state}, ${a.daysLeft} days left`) : "lapsed",
    emailMode: testMode(org) ? "test mode: emails go to the agency's own inbox" : "live: emails go to venues",
  };
}
