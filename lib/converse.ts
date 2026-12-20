import { chat } from "./chat/index.ts";
import { asText } from "./chat/format.ts";
import type { Org } from "./types.ts";

/**
 * One web message to the agent, as plain text (the dashboard buttons in lib/act.ts use this).
 * chat() checks access, records both turns redacted and keeps the quick replies.
 */
export async function converse(me: { org: Org; userId: string }, text: string, opts: { confirmed?: boolean } = {}): Promise<string> {
  return asText(await chat({ org: me.org, userId: me.userId }, text, opts));
}
