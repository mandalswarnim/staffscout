import type { Org } from "../types.ts";
import type { Reply, StreamEvent } from "./types.ts";
import { db, memoryDb, type Db, type Search } from "../db.ts";
import { access, blockedMessage } from "../billing.ts";
import { redact } from "../privacy.ts";
import { overLimitMessage, use } from "../limits.ts";
import { llmReady } from "../llm.ts";
import { helpReply, parse, run, say, SENT, START, unknownReply } from "../brain.ts";
import { overBudget } from "./budget.ts";
import { understand, type Decision } from "./ai.ts";
import { asText } from "./format.ts";
import { pastedReply } from "../replies.ts";

// The conversational entry point for the app chat and the evaluation script.
// One text in, one Reply out:
//   1. access(): a lapsed agency gets the billing reply and nothing runs.
//   2. Shortcuts: a bare "1", "2" or "3" picks that quick reply; "yes" takes the first one, except
//      that only a clear "sent" ever records a message as sent.
//   3. The fast path: exact commands ("pitch 1", "pipeline", "won 2") run with no AI call.
//   4. The AI reads anything else and picks one allowed action (lib/chat/ai.ts), which runs through
//      the same code as a command. Nothing here can send an email: that is the member's to do.
//   5. If the AI is off, over budget or over the agency's chat cap, slow, or returns nonsense: the
//      old command router, then a short, warm help reply.
// Both turns are stored redacted, and the quick replies offered are kept with the member's state.

export type ChatCtx = { org: Org; userId: string; demo?: boolean };
export type ChatOpts = {
  onEvent?: (e: StreamEvent) => void;
  store?: Db;
};

const NUMBER = /^\s*(?:#|no\.?\s*|number\s*|option\s*)?([1-3])\s*[.)!]?\s*$/i;
const YES_WORD = "yes|yeah|yea|yep|yup|ye|go on|go for it|do it|go ahead|sure|ok|okay|please do|please|sounds good|perfect|great|lovely|then|that one";
const YES = new RegExp(`^(?:\\s*(?:${YES_WORD})\\b[\\s,.!]*)+$`, "i");
const NO = /^\s*(no|nah|nope|not now|not yet|no thanks|no thank you|leave it|leave it for now|skip it|cancel|don't|do not|hold off|hold on|wait|stop|don't send( it| that)?|do not send( it| that)?|not that one)\b[\s.!]*$/i;
const AI_MS = 6000;
/** What the member's text means once shortcuts are read: the command to run instead, if any. */
export function expand(text: string, quick: { send: string }[] | undefined): string | null {
  const num = text.match(NUMBER);
  if (num && quick?.[Number(num[1]) - 1]) return quick[Number(num[1]) - 1].send;
  if (YES.test(text) && quick?.length) return quick[0].send;
  return null;
}

/** A Reply from what the AI decided: its own words, or the action's result after an optional line. */
async function fromDecision(ctx: ChatCtx, d: Decision, store: Db, status: (t: string) => void): Promise<Reply> {
  const meta = { action: d.kind, ...d.meta };
  if (!d.action) return { parts: d.say, ...(d.quick.length ? { quick: d.quick } : { quick: START }), meta };
  const r = await run(ctx, d.action, store, status);
  // Only a search keeps the model's line ("I've taken that as chefs in Soho."), so the model can
  // never word a result itself (it might say "sent" when it was only asked).
  const lead = d.action.kind === "search" && r.meta?.action === "search" ? d.say.slice(0, 1) : [];
  const parts = lead.length ? (r.parts.length < 3 ? [...lead, ...r.parts] : [`${lead[0]} ${r.parts[0]}`, ...r.parts.slice(1)]) : r.parts;
  return { ...r, parts, meta: { ...meta, action: r.meta?.action ?? d.kind } };
}

async function respond(ctx: ChatCtx, text: string, store: Db, opts: ChatOpts): Promise<Reply> {
  const status = (t: string) => opts.onEvent?.({ type: "status", text: t });
  const { org, userId } = ctx;
  const s: Search = await store.getSearch(org.id, userId);
  const command = expand(text, s.quick) ?? text;
  // "great" or "ok" isn't proof the email went.
  if (command === SENT.send && !NUMBER.test(text) && YES.test(text)) {
    return say("confirm", [`Has it gone? Say "sent" once you've sent it from your own email and I'll mark it as contacted.`], [SENT, { label: "Not yet", send: "no" }]);
  }
  // "yes" doesn't say which venue replied.
  const [a, b] = s.quick ?? [];
  if (a && b && YES.test(text) && !NUMBER.test(text) && a.send.includes(": ") && a.send.split(": ")[0] === b.send.split(": ")[0]) return { ...say("reply", ["Which one? Tap it, or tell me its name."]), quick: s.quick };
  if (NO.test(command)) return say("no", ["No problem. Just say when you want something else."], START);
  // "yeah", "go on" or "2" with nothing offered: say what's on offer rather than guess.
  if (command === text && (YES.test(text) || NUMBER.test(text)) && !s.quick?.length) return helpReply();

  const action = parse(command);
  if (action) return run(ctx, action, store, status);

  let off = "";
  if (!ctx.demo && llmReady()) {
    // Without the AI, commands still work: say so rather than seem to misunderstand.
    if (await overBudget()) off = "I'm having a quiet moment, so I can only read short commands for now.";
    else if (!(await use(org, "chat"))) off = `${overLimitMessage("chat", org)} Short commands still work.`;
    else {
      status("On it…");
      const onSay = opts.onEvent ? (t: string) => opts.onEvent!({ type: "delta", text: t }) : undefined;
      const d = await understand(ctx, command, s, store, { timeoutMs: AI_MS, onSay });
      if (d) return fromDecision(ctx, d, store, status);
    }
  }
  const loose = parse(command, { loose: true });
  if (loose) return run(ctx, loose, store, status);
  return off ? say("limit", [off, `Try "hotels hiring chefs", "pitch 1" or "pipeline".`], START) : unknownReply();
}

/** What is stored of a member's message: a venue's reply they pasted in is never kept. */
const kept = (input: string) => (pastedReply(input) ? "They replied: [their message, not kept]" : redact(input));

export async function chat(ctx: ChatCtx, text: string, opts: ChatOpts = {}): Promise<Reply> {
  const t0 = Date.now();
  // The demo never touches the shared store unless its caller hands it one (see lib/demo.ts).
  const store = opts.store ?? (ctx.demo ? memoryDb() : db());
  const input = String(text ?? "").slice(0, 500);
  let reply: Reply;
  try {
    reply = !ctx.demo && !access(ctx.org).ok ? say("blocked", [blockedMessage(ctx.org)]) : await respond(ctx, input, store, opts);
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
    await store.addTurn(ctx.org.id, { at, user: ctx.userId, role: "user", text: kept(input) });
    await store.addTurn(ctx.org.id, { at, user: ctx.userId, role: "agent", text: redact(asText(reply)) });
  }
  opts.onEvent?.({ type: "done", reply });
  return reply;
}
