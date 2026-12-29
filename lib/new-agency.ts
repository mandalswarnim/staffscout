import { subscriptionsOpen } from "./billing.ts";
import { db } from "./db.ts";
import { seatsOf } from "./plans.ts";
import { hashUser } from "./privacy.ts";
import { syncSeats } from "./seats.ts";

/** An agency's first appearance, from the Clerk webhook or its first page view, whichever is first. */
export async function newAgency(id: string, name = "", createdBy?: string): Promise<void> {
  const store = db();
  const known = await store.getOrg(id);
  // Once we can take cards, a new agency adds one to start its trial (lib/stripe.ts). Until then it needs none.
  const org = await store.ensureOrg(id, name, subscriptionsOpen());
  // Safe to repeat. An older agency is left alone, so a trial we extended by hand stays extended.
  if (createdBy && !org.cardFirst && (!known || Date.now() - Date.parse(known.createdAt ?? "") < 864e5)) await store.startTrial(id, hashUser(createdBy));
  if (known) return;
  await syncSeats(id, seatsOf(org)).catch((e) => console.error("seats not set", id, (e as Error).message));
}
