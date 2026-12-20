import type { Org } from "../types.ts";
import type { Reply, StreamEvent } from "./types.ts";
import { db, memoryDb, type Db } from "../db.ts";
import { access, blockedMessage } from "../billing.ts";
import { redact } from "../privacy.ts";
import { route, say, START, unknownReply } from "../brain.ts";
import { asText } from "./format.ts";

// The conversational entry point for the app chat, iMessage and the evaluation script.
// One text in, one Reply out:
//   1. access(): a lapsed agency gets the billing message and nothing runs.
//   2. Shortcuts: a bare "1", "2" or "3" picks that quick reply; "yes" takes the first.
//   3. The fast path: exact commands ("pitch 1", "pipeline", "won 2") run with no AI call.
//   4. Anything else falls back to the command router, then a short, warm help reply.
// Both turns are stored redacted, and the quick replies offered are kept with the member's state.

export type ChatCtx = { org: Org; userId: string; demo?: boolean };
export type ChatOpts = { onEvent?: (e: StreamEvent) => void; store?: Db };

const NUMBER = /^\s*(?:#|no\.?\s*|number\s*|option\s*)?([1-3])\s*[.)!]?\s*$/i;
const YES_WORD = "yes|yeah|yea|yep|yup|ye|go on|go for it|do it|go ahead|sure|ok|okay|please do|please|sounds good|perfect|great|lovely|then|mate|that one";
const YES = new RegExp(`^(?:\\s*(?:${YES_WORD})\\b[\\s,.!]*)+$`, "i");
const NO = /^\s*(no|nah|nope|not now|no thanks|no thank you|leave it|skip it|cancel)\b[\s.!]*$/i;

/** What the member's text means once shortcuts are read: the command to run instead, if any. */
export function expand(text: string, quick: { send: string }[] | undefined): string | null {
  const num = text.match(NUMBER);
  if (num && quick?.[Number(num[1]) - 1]) return quick[Number(num[1]) - 1].send;
  if (YES.test(text) && quick?.length) return quick[0].send;
  return null;
}

async function respond(ctx: ChatCtx, text: string, store: Db): Promise<Reply> {
  const s = await store.getSearch(ctx.org.id, ctx.userId);
  if (NO.test(text)) return say("no", ["No problem. Just say when you want something else."], START);
  const command = expand(text, s.quick) ?? text;
  return (await route(ctx, command, store)) ?? (await route(ctx, command, store, { loose: true })) ?? unknownReply();
}

export async function chat(ctx: ChatCtx, text: string, opts: ChatOpts = {}): Promise<Reply> {
  const t0 = Date.now();
  // The demo never touches the shared store unless its caller hands it one (see lib/demo.ts).
  const store = opts.store ?? (ctx.demo ? memoryDb() : db());
  const input = String(text ?? "").slice(0, 500);
  let reply: Reply;
  try {
    reply = !ctx.demo && !access(ctx.org).ok ? say("blocked", [blockedMessage(ctx.org)]) : await respond(ctx, input, store);
  } catch (e) {
    console.error("chat failed", (e as Error).message);
    opts.onEvent?.({ type: "error", text: "Sorry, something went wrong there. Try again in a moment." });
    throw e;
  }
  reply.meta = { ...reply.meta, ms: Date.now() - t0 };

  if (!ctx.demo) {
    // Keep the quick replies offered, so "2" or "yes" next time means one of them.
    const s = await store.getSearch(ctx.org.id, ctx.userId);
    s.quick = reply.quick;
    await store.saveSearch(ctx.org.id, ctx.userId, s);
    const at = new Date().toISOString();
    await store.addTurn(ctx.org.id, { at, user: ctx.userId, role: "user", text: redact(input) });
    await store.addTurn(ctx.org.id, { at, user: ctx.userId, role: "agent", text: redact(asText(reply)) });
  }
  opts.onEvent?.({ type: "done", reply });
  return reply;
}
