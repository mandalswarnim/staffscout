import { db } from "./db.ts";

// Resend's webhook (POST /api/resend/webhook) for email.bounced and email.complained.
// Only live emails count: a test email goes to the agency's own inbox, never to a venue.
// - A hard bounce: the address doesn't exist. It is never collected or emailed again by any agency
//   (optouts, kind "email"), it is taken off every venue that has it, and those venues are
//   researched again the next night for a better address.
// - A spam complaint: that agency never emails the address again (its do-not-email list).
// Soft bounces (a full mailbox, a server down for a while) change nothing.

export type ResendEvent = {
  type?: string;
  data?: {
    to?: string[] | string;
    tags?: Record<string, string> | { name: string; value: string }[];
    bounce?: { type?: string };
  };
};

/** Tags as sent (a list of name/value) or as some payloads give them back (an object). */
function tagsOf(tags: NonNullable<ResendEvent["data"]>["tags"]): Record<string, string> {
  if (Array.isArray(tags)) return Object.fromEntries(tags.map((t) => [t.name, t.value]));
  return tags && typeof tags === "object" ? tags : {};
}

export type BounceResult = { action: "ignored" | "bounced" | "complained"; emails: string[]; venues: number };

export async function handleResendEvent(event: ResendEvent): Promise<BounceResult> {
  const none: BounceResult = { action: "ignored", emails: [], venues: 0 };
  const kind = event.type === "email.bounced" ? "bounced" : event.type === "email.complained" ? "complained" : null;
  if (!kind) return none;
  const tags = tagsOf(event.data?.tags);
  if (tags.mode !== "live") return none;
  const to = event.data?.to;
  const emails = (Array.isArray(to) ? to : to ? [to] : []).map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@"));
  if (!emails.length) return none;
  const store = db();
  const org = tags.org && (await store.getOrg(tags.org)) ? tags.org : undefined;

  if (kind === "complained") {
    if (!org) return none;
    for (const e of emails) await store.suppress(org, e);
    return { action: "complained", emails, venues: 0 };
  }
  // "Transient" is a soft bounce: try again another day. Permanent or unknown: the address is dead.
  if (/transient/i.test(event.data?.bounce?.type ?? "")) return none;
  let venues = 0;
  for (const e of emails) venues += await retire(e, org);
  return { action: "bounced", emails, venues };
}

/**
 * An address that doesn't exist (a hard bounce, or Hunter's check said invalid): never collected or
 * emailed again by any agency, taken off every venue that has it (they are researched again the
 * next night), and added to the sending agency's do-not-email list. Returns the venues changed.
 */
export async function retire(email: string, org?: string): Promise<number> {
  const store = db();
  const e = email.trim().toLowerCase();
  await store.optOut("email", e);
  if (org) await store.suppress(org, e);
  return store.dropEmail(e);
}

/** True when the address bounced before (for any agency) and must not be emailed. */
export async function bounced(email: string): Promise<boolean> {
  return (await db().optOuts("email")).has(email.trim().toLowerCase());
}
