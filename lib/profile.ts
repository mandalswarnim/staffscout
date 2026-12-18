import type { Org } from "./types.ts";

/** An agency name left as a placeholder ("test") reads badly in a message, so it counts as unset. */
const PLACEHOLDER = /^(test|testing|tester|demo|agency|my agency|our agency|company|my company|example|asdf|abc|xxx|none|n\/a)$/i;

/** True while a message can't be signed properly: no sender name, or no real agency name. */
export const needsProfile = (o: Pick<Org, "name" | "senderName">) =>
  !o.senderName.trim() || !o.name.trim() || PLACEHOLDER.test(o.name.trim());
