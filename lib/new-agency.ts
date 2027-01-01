import { db } from "./db.ts";
import { seatsOf } from "./plans.ts";
import { syncSeats } from "./seats.ts";

/**
 * An agency's first appearance, from the Clerk webhook or its first page view, whichever is first.
 * It can't use anything until an admin adds a card, which starts the free trial (lib/stripe.ts).
 */
export async function newAgency(id: string, name = ""): Promise<void> {
  const store = db();
  const known = await store.getOrg(id);
  const org = await store.ensureOrg(id, name);
  if (known) return;
  await syncSeats(id, seatsOf(org)).catch((e) => console.error("seats not set", id, (e as Error).message));
}
