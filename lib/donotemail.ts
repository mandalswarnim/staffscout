import { db, type Db } from "./db.ts";
import type { Contact, Lead, Person } from "./types.ts";

// Addresses this agency must not email: people who asked it not to, and addresses that don't exist
// (they bounced, for any agency). Members email from their own account, so the only way to keep to
// this is never to show or fill in such an address anywhere.

export async function blockedEmails(orgId: string, store: Db = db()): Promise<Set<string>> {
  const [own, dead] = await Promise.all([store.suppressions(orgId), store.optOuts("email")]);
  return new Set([...own, ...dead]);
}

/** The contact without blocked addresses: the next usable one is offered instead, if there is one. */
export function usable<T extends Contact | undefined>(c: T, blocked: Set<string>): T {
  if (!c || !blocked.size) return c;
  const ok = (e?: string) => !!e && !blocked.has(e.trim().toLowerCase());
  const { email, emails, ...rest } = c;
  const left = emails?.filter(ok);
  const first = ok(email) ? email : left?.[0];
  return { ...rest, ...(first ? { email: first } : {}), ...(left?.length ? { emails: left } : {}) } as T;
}

export const usablePeople = (people: Person[] | undefined, blocked: Set<string>) =>
  people?.map((p) => {
    if (!p.email || !blocked.has(p.email.trim().toLowerCase())) return p;
    const { email: _blocked, ...rest } = p;
    return rest;
  });

/** What this agency may use for one venue: nothing to email once the venue has asked it to stop. */
export function usableFor(lead: Pick<Lead, "doNotEmail">, c: Contact | undefined, blocked: Set<string>): Contact {
  const ok = usable({ ...c }, blocked);
  if (!lead.doNotEmail) return ok;
  const { email: _e, emails: _all, ...rest } = ok;
  return rest;
}
export const usablePeopleFor = (lead: Pick<Lead, "doNotEmail">, people: Person[] | undefined, blocked: Set<string>) =>
  lead.doNotEmail ? people?.map(({ email: _e, ...p }) => p) : usablePeople(people, blocked);

export const STOPPED = "They asked you not to email them, so there's no message to send.";

const SETTLE_MS = 10 * 60_000;
/**
 * "Don't email us" can be undone for 10 minutes, and a do-not-email entry can't be removed again. So
 * it is held on the venue first, and joins the agency's list once the time to undo has passed. Until
 * then its addresses count as blocked wherever this result is used. Runs when the dashboard is read.
 */
export async function withStops(orgId: string, pipeline: Lead[], blocked: Set<string>, now: number, store: Db = db()): Promise<Set<string>> {
  const all = new Set(blocked);
  for (const { doNotEmail: stop } of pipeline) {
    for (const email of stop?.emails ?? []) {
      if (all.has(email)) continue;
      all.add(email);
      if (now - Date.parse(stop!.at) > SETTLE_MS) await store.suppress(orgId, email);
    }
  }
  return all;
}

// UK PECR: limited companies can be emailed about business services; sole traders and partnerships need consent.
export const SOLE_TRADER_NOTE =
  "We couldn't confirm this venue is a limited company. If it's a sole trader or partnership, get their consent before you email.";
