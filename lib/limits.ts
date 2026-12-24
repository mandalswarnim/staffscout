import { subscriptionsOpen } from "./billing.ts";
import { db } from "./db.ts";

// Fair-use caps per agency. They protect Adzuna, LLM and email costs and the sending domain's
// reputation. Override with env vars; the defaults suit a team of up to 5.
export const LIMITS = {
  search: { per: "month", env: "LIMIT_SEARCHES_PER_MONTH", fallback: 3000 },
  draft: { per: "month", env: "LIMIT_DRAFTS_PER_MONTH", fallback: 1500 },
  email: { per: "day", env: "LIMIT_EMAILS_PER_DAY", fallback: 100 },
  // Messages the AI reads (not exact commands, which cost nothing).
  chat: { per: "month", env: "LIMIT_CHATS_PER_MONTH", fallback: 1500 },
} as const;
// Until an agency pays, it may send fewer emails a day: a free sign-up must not be able to send a
// lot of mail from StaffScout's domain.
export const TRIAL_EMAILS_PER_DAY = () => Number(process.env.LIMIT_EMAILS_PER_DAY_TRIAL) || 20;
export type UsageKind = keyof typeof LIMITS;

const full = (k: UsageKind) => Number(process.env[LIMITS[k].env]) || LIMITS[k].fallback;
export const cap = (k: UsageKind, unpaid = false) => (k === "email" && unpaid ? Math.min(TRIAL_EMAILS_PER_DAY(), full(k)) : full(k));
export const since = (k: UsageKind, now: Date) =>
  LIMITS[k].per === "day"
    ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

/**
 * Records one use and returns false, without recording, when the agency is over its cap.
 * `unpaid`: the agency has no subscription yet (see `paying()`), so the lower trial email cap applies.
 */
export async function use(orgId: string, kind: UsageKind, now = new Date(), unpaid = false): Promise<boolean> {
  return db().reserveUsage(orgId, kind, since(kind, now), cap(kind, unpaid));
}

export function overLimitMessage(kind: UsageKind, unpaid = false): string {
  if (kind === "email" && unpaid) {
    return `That's today's ${cap(kind, true)} trial emails sent. They reset tomorrow${subscriptionsOpen() ? `, or subscribe in Settings to send up to ${full(kind)} a day` : ""}.`;
  }
  const what = { search: "searches", draft: "drafts", email: "emails", chat: "chat messages" }[kind];
  const reset = LIMITS[kind].per === "day" ? "tomorrow" : "on the 1st";
  return `That's this ${LIMITS[kind].per}'s ${cap(kind)} ${what} used up. They reset ${reset}; reply to your invoice email if you need more.`;
}
