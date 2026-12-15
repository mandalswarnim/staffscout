import { handle } from "./brain.ts";
import { db } from "./db.ts";
import { access, blockedMessage } from "./billing.ts";
import { redact } from "./privacy.ts";
import type { Org } from "./types.ts";

/** One web message to the agent, recorded in the agency's conversation (redacted). */
export async function converse(me: { org: Org; userId: string }, text: string): Promise<string> {
  const reply = access(me.org).ok ? await handle({ org: me.org, userId: me.userId }, text) : blockedMessage(me.org);
  const at = new Date().toISOString();
  await db().addTurn(me.org.id, { at, user: me.userId, role: "user", text: redact(text) });
  await db().addTurn(me.org.id, { at, user: me.userId, role: "agent", text: redact(reply) });
  return reply;
}
