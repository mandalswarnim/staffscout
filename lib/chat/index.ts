import type { Org } from "../types.ts";
import type { Reply, StreamEvent } from "./types.ts";
import { db, memoryDb, type Db, type Search } from "../db.ts";
import { access, blockedMessage } from "../billing.ts";
import { redact } from "../privacy.ts";
import { use } from "../limits.ts";
import { llmReady } from "../llm.ts";
import { helpReply, parse, PENDING_MS, run, say, START, unknownReply } from "../brain.ts";
import { overBudget } from "./budget.ts";
import { understand, type Decision } from "./ai.ts";
import { asText } from "./format.ts";

// The conversational entry point for the app chat, iMessage and the evaluation script.
// One text in, one Reply out:
//   1. access(): a lapsed agency gets the billing reply and nothing runs.
//   2. Shortcuts: a bare "1", "2" or "3" picks that quick reply; "yes" confirms a pending send or
//      takes the first quick reply; "no" drops a pending send.
//   3. The fast path: exact commands ("pitch 1", "pipeline", "won 2") run with no AI call.
//   4. The AI reads anything else and picks one allowed action (lib/chat/ai.ts), which runs through
//      the same code as a command. A send it infers is only ever a question: "Reply yes to send."
//   5. If the AI is off, over budget or over the agency's chat cap, slow, or returns nonsense: the
//      old command router, then a short, warm help reply.
// Both turns are stored redacted, and the quick replies offered are kept with the member's state.

export type ChatCtx = { org: Org; userId: string; demo?: boolean; outreachKey?: string };
export type ChatOpts = {
  onEvent?: (e: StreamEvent) => void;
  store?: Db;
  /** Only the dashboard's Send button (lib/act.ts), after the member reviewed the message: "email N" sends at once. */
  confirmed?: boolean;
};

const NUMBER = /^\s*(?:#|no\.?\s*|number\s*|option\s*)?([1-3])\s*[.)!]?\s*$/i;
const YES_WORD = "yes|yeah|yea|yep|yup|ye|go on|go for it|do it|go ahead|sure|ok|okay|please do|please|sounds good|perfect|great|lovely|then|that one";
const YES = new RegExp(`^(?:\\s*(?:${YES_WORD})\\b[\\s,.!]*)+$`, "i");
// A send needs a clear yes: "great", "lovely" or "please" can be a reply to something else.
const SEND_YES = /^\s*(yes|yeah|yep|yup|yes please|send|send it|send it now|go ahead|do it|go for it)\b[\s,.!]*$/i;
const NO = /^\s*(no|nah|nope|not now|not yet|no thanks|no thank you|leave it|leave it for now|skip it|cancel|don't|do not|hold off|hold on|wait|stop|don't send( it| that)?|do not send( it| that)?|not that one)\b[\s.!]*$/i;
const AI_MS = 6000;
// The same options as the send question in lib/brain.ts ("confirmSend").
const SEND_QUICK = [{ label: "Send it", send: "yes" }, { label: "Leave it for now", send: "no" }];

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
  let command = expand(text, s.quick) ?? text;

  // A send waiting for "yes": only an explicit yes (or its quick reply) within 10 minutes sends.
  if (s.pending) {
    const p = s.pending;
    const stale = Date.now() - Date.parse(p.at) > PENDING_MS;
    // Judge what they typed, not what it expands to: "great" must not become the "Send it" reply.
    // A number counts only when it picks that "Send it" option.
    const yes = SEND_YES.test(text) || (NUMBER.test(text) && SEND_YES.test(command));
    // "ok", "great" or a number that isn't an option: not a clear answer. Nothing is sent and the
    // question stands, and the reply says so, since the member may think it went.
    const unclear = !yes && !NO.test(command) && (YES.test(text) || NUMBER.test(text));
    if (unclear && !stale) {
      return say("confirm", [`I haven't sent it yet. Reply yes to send it to ${p.email} at ${p.company}, or no to leave it.`], SEND_QUICK);
    }
    s.pending = undefined;
    await store.saveSearch(org.id, userId, s);
    if (yes || unclear) {
      if (stale) {
        return say("confirm", [`That was a while ago, so I didn't send it. Say "send it" again if you still want it to go to ${p.company}.`], [{ label: "See my venues", send: "pipeline" }]);
      }
      return run(ctx, { kind: "email", target: { id: p.leadId }, confirmEmail: p.email }, store, status);
    }
    if (NO.test(command)) return say("no", [`Fine, I won't send it. The draft for ${p.company} is saved if you change your mind.`], START);
    // Anything else is a new message: the question's quick replies no longer apply to it.
    command = text;
  }
  if (NO.test(command)) return say("no", ["No problem. Just say when you want something else."], START);
  // "yeah", "go on" or "2" with nothing offered: say what's on offer rather than guess.
  if (command === text && (YES.test(text) || NUMBER.test(text)) && !s.quick?.length) return helpReply();

  const action = parse(command);
  // A typed "email 1" (or a quick reply that sends one) asks first, naming the address; only the
  // dashboard's Send button, which shows the message before sending, sends at once.
  if (action?.kind === "email" && !opts.confirmed) return run(ctx, { kind: "confirmSend", target: action.target }, store, status);
  if (action) return run(ctx, action, store, status);

  if (!ctx.demo && llmReady()) {
    if (await overBudget()) {
      // Commands only until next month (one warning is logged).
    } else if (await use(org.id, "chat")) {
      status("On it…");
      const onSay = opts.onEvent ? (t: string) => opts.onEvent!({ type: "delta", text: t }) : undefined;
      const d = await understand(ctx, command, s, store, { timeoutMs: AI_MS, onSay });
      if (d) return fromDecision(ctx, d, store, status);
    }
  }
  const loose = parse(command, { loose: true });
  if (loose?.kind === "email" && !opts.confirmed) return run(ctx, { kind: "confirmSend", target: loose.target }, store, status);
  return loose ? run(ctx, loose, store, status) : unknownReply();
}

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
    await store.addTurn(ctx.org.id, { at, user: ctx.userId, role: "user", text: redact(input) });
    await store.addTurn(ctx.org.id, { at, user: ctx.userId, role: "agent", text: redact(asText(reply)) });
  }
  opts.onEvent?.({ type: "done", reply });
  return reply;
}
