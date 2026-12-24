import { db, type Db } from "./db.ts";
import type { Contact, Person } from "./types.ts";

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

// UK PECR: limited companies can be emailed about business services; sole traders and partnerships need consent.
export const SOLE_TRADER_NOTE =
  "We couldn't confirm this venue is a limited company. If it's a sole trader or partnership, get their consent before you email.";
