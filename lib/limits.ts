import { db } from "./db.ts";

// Fair-use caps per agency. They protect Adzuna, LLM and email costs and the sending domain's
// reputation. Override with env vars; the defaults suit a team of up to 5.
export const LIMITS = {
  search: { per: "month", env: "LIMIT_SEARCHES_PER_MONTH", fallback: 3000 },
  draft: { per: "month", env: "LIMIT_DRAFTS_PER_MONTH", fallback: 1500 },
  email: { per: "day", env: "LIMIT_EMAILS_PER_DAY", fallback: 100 },
} as const;
export type UsageKind = keyof typeof LIMITS;

const cap = (k: UsageKind) => Number(process.env[LIMITS[k].env]) || LIMITS[k].fallback;
const since = (k: UsageKind, now: Date) =>
  LIMITS[k].per === "day"
    ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

/** Records one use and returns false, without recording, when the agency is over its cap. */
export async function use(orgId: string, kind: UsageKind, now = new Date()): Promise<boolean> {
  if ((await db().usageSince(orgId, kind, since(kind, now))) >= cap(kind)) return false;
  await db().addUsage(orgId, kind);
  return true;
}

export function overLimitMessage(kind: UsageKind): string {
  const what = { search: "searches", draft: "drafts", email: "emails" }[kind];
  return `You've hit this ${LIMITS[kind].per}'s limit of ${cap(kind)} ${what}. It resets at the start of next ${LIMITS[kind].per}; reply to your invoice email if you need more.`;
}
