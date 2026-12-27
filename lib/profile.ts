import type { Org } from "./types.ts";

/** A name left as a placeholder ("test") reads badly in a message, so it counts as unset. */
const PLACEHOLDER = /^(test|testing|tester|demo|agency|my agency|our agency|company|my company|example|asdf|abc|xxx|none|n\/a)$/i;

export const unset = (name: string) => !name.trim() || PLACEHOLDER.test(name.trim());

/** True while a message can't be signed properly: no real sender or agency name. */
export const needsProfile = (o: Pick<Org, "name" | "senderName">) =>
  unset(o.senderName) || unset(o.name);

/** The staff an agency can say it supplies when it signs up. */
export const STAFF = ["Chefs", "Kitchen porters", "Waiting staff", "Bar staff", "Housekeeping", "Event staff", "SIA-licensed security"];
/** "London staffing agency supplying chefs, bar staff and SIA-licensed security." */
export function supplies(staff: string[]): string {
  const list = STAFF.filter((s) => staff.includes(s)).map((s) => (s.startsWith("SIA") ? s : s.toLowerCase()));
  const last = list.pop();
  return `London staffing agency supplying ${list.length ? `${list.join(", ")} and ${last}` : last}.`;
}
