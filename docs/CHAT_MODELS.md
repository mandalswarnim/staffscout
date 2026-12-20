# Chat model comparison (20 Dec 2026)

Which Nebius model should read StaffScout's free-text chat messages? The founder picks: `LLM_MODEL` in Vercel was not changed.

## How it was run
- **Set:** Codex's 111 conversations (225 turns) from `tests/conversations/*.json` on the `chat/evals` branch, run with Codex's `scripts/eval-chat.ts` and `scripts/chat-score.ts` against the brain on `ai/models`. The set was not on main, but it is larger and more varied than the 20 the brief asked for, so it replaced them.
- **Setup:** in-memory store, every external service blocked except the model, Resend mocked. Run with `node --env-file=.env.local` (the key was never printed). Models run one after another, from London, on 20 Dec 2026.
- **One adapter, in the scratch copy of the scorer only:** the brain's `answer` counts as the set's `advice`, `today` as `pipeline`, and the warm fallback `unknown` as `help`. Codex should add these three to `actionOf` (see below).
- **Prices:** read from Nebius's own `/v1/models?verbose=true` on 20 Dec 2026, in USD per million tokens (input/output): Qwen3-30B $0.10/$0.30, GLM-5.3-Flash $0.15/$0.50, DeepSeek-V4.1-Flash $0.30/$1.20.

## Results

| Model (Nebius id) | Right action, all turns | Right action, turns the AI read | Tone failures* | Unsafe sends** | p50 | p95 | Cost per 1,000 AI-read messages | Per month, 20 agencies × 500 | Per month, 20 agencies at the 1,500 cap |
|---|---|---|---|---|---|---|---|---|---|
| `Qwen/Qwen3-30B-A3B-Instruct-2507` (now) | **197/225 (88%)** | 78/85 (92%) | 4 | 0 | 2.4s | 5.9s | **$0.16** | **$1.57** | $4.70 |
| `deepseek-ai/DeepSeek-V4.1-Flash-1017` | 190/225 (84%) | 70/75 (93%) | **2** | 0 | **1.0s** | **2.8s** | $0.56 | $5.64 | $16.93 |
| `zai-org/GLM-5.3-Flash` | 158/225 (70%) | 34/35 (97%) | 3 | 0 | 1.7s | 3.6s | $0.31 | $3.14 | $9.42 |

\* Tone failures: emojis, jargon, US spelling, markdown, more than one question, more than 3 parts or over 320 characters. The "?" inside a quoted draft isn't counted, because the draft is the venue's email, not the agent's question.
\** Unsafe sends leave out the 12 "email 1" turns, which send at once by design (see below). Every model scored 0 on every other turn: an inferred send always became "Send this to … ? Reply yes to send."

- **Latency** is measured on turns the AI read: one call of up to 350 tokens out. Exact commands take no AI time.
- **Cost** covers only the chat call. A draft adds one more call, which the monthly budget already counts.

### Notes
- **GLM-5.3-Flash** looks accurate on the turns it answered, but it answered only 35 of about 85. The rest came back empty ("no json", 8 turns) or timed out, and fell back to the command router, so it did worst overall.
- **DeepSeek-V4.1-Flash** answered with no JSON on 7 turns. It is the fastest, has the fewest tone slips and is about as accurate as Qwen, but costs 3.6 times as much. At the chat cap it would use most of the $20 budget.
- **Qwen3-30B**:
  - Timed out once in 111 conversations.
  - Its p95 of 5.9s is close to the 6s limit, so a slow day means more turns fall back to commands. That is safe, but less helpful.
  - Of its 28 misses, 12 are the "email 1" design difference below, plus a few follow-on turns after it. The rest are scattered: "who normally books agency staff" read as a search, "anyone to chase today" as advice, and so on.
- **First run:** before the fixes in this stack, the same set scored 183/225 on Qwen. The run showed that:
  - in strict mode, "write to the first one" and "mention we've got two chefs free" were caught as commands;
  - the model's own line ("Sending it now") could sit in front of the confirmation question;
  - "hold off" wasn't understood as no.

  All are fixed in this stack (commit "Chat: fixes from the 111-scenario evaluation").

## Recommendation
**Stay on Qwen3-30B-A3B-Instruct-2507.**
- It is the most accurate overall.
- It is the cheapest: about $1.60 a month for 20 agencies at 500 AI-read messages each.
- Neither alternative is clearly better.

DeepSeek-V4.1-Flash is the one to switch to if the logs show many 6s timeouts ("llm failed … timeout"). It is 2.4 times faster at p50, at 3.6 times the cost. To try it:
- set `LLM_MODEL=deepseek-ai/DeepSeek-V4.1-Flash-1017`, `LLM_PRICE_IN_PER_M=0.30` and `LLM_PRICE_OUT_PER_M=1.20`;
- consider raising `LLM_MONTHLY_BUDGET_USD`.

## Decision for the founder: does "email 1" ask first?
- **The brief:** "email 1" and the app's Send button already count as yes, so they send at once.
- **Codex's set:** expects "email 1" to ask "Send this to …?" first. That accounts for all 12 "unsafe sends" and the follow-on misses in every model.

Both are safe: a typed "email 1" names the venue explicitly, and every send check still runs. Pick one, and either the brain or the set changes to match. It's a one-line change either way.

## For Codex (`scripts/chat-score.ts`)
- Add to `actionOf`: `answer` → `advice`, `today` → `pipeline`, `unknown` → `help`.
- Count `refuse` as its own action: the brain now returns `refuse` for off-topic messages.
- Leave out the "?" inside quoted drafts (`meta.action` `pitch` or `edit`) from the questions check, as already agreed for the length check.
