import { db } from "./db.ts";
import { paying, subscriptionsOpen } from "./billing.ts";
import type { Org } from "./types.ts";

// Fair-use caps per agency and month. They keep AI and data costs predictable, and are far above
// what one busy member uses. A trial gets fewer, with or without a card, until the first payment. Override with env vars.
export const LIMITS = {
  search: { env: "LIMIT_SEARCHES_PER_MONTH", fallback: 3000, trial: 500, what: "searches" },
  draft: { env: "LIMIT_DRAFTS_PER_MONTH", fallback: 1500, trial: 100, what: "drafts" },
  // Messages the AI reads (not exact commands, which cost nothing).
  chat: { env: "LIMIT_CHATS_PER_MONTH", fallback: 1500, trial: 150, what: "chat messages" },
} as const;
export type UsageKind = keyof typeof LIMITS;
type Who = Pick<Org, "id" | "subStatus">;

export function cap(kind: UsageKind, org: Pick<Org, "subStatus">): number {
  const { env, fallback, trial } = LIMITS[kind];
  const full = Number(process.env[env]) || fallback;
  return paying(org) && org.subStatus !== "trialing" ? full : Math.min(full, Number(process.env[`${env}_TRIAL`]) || trial);
}
export const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

/** Records one use and returns false, without recording, when the agency is over its cap. */
export const use = (org: Who, kind: UsageKind, now = new Date()): Promise<boolean> =>
  db().reserveUsage(org.id, kind, monthStart(now), cap(kind, org));

export function overLimitMessage(kind: UsageKind, org: Pick<Org, "subStatus"> & { id?: string }): string {
  const used = `That's this month's ${cap(kind, org)} ${paying(org) && org.subStatus !== "trialing" ? "" : "trial "}${LIMITS[kind].what} used up.`;
  if (org.subStatus === "trialing") return `${used} You get the full amount from your first payment.`;
  return paying(org) ? `${used} They reset on the 1st; reply to your invoice email if you need more.` : `${used} ${subscriptionsOpen(org) ? "Subscribe in Settings, under Billing, for more." : "They reset on the 1st."}`;
}

const seen = new Set<string>();
/** Notes that an agency used StaffScout today: one row a day, for `npm run usage`. Never in the way. */
export async function visited(orgId: string, now = new Date()): Promise<void> {
  const day = now.toISOString().slice(0, 10);
  const id = `${day}|${orgId}`;
  if (orgId === "demo" || seen.has(id)) return;
  if (seen.size > 5000) seen.clear();
  seen.add(id);
  await db().reserveUsage(orgId, "visit", new Date(day), 1).catch(() => seen.delete(id));
}
