import { db } from "../db.ts";

// One monthly LLM budget for the whole service (every agency, chat and drafting). Each response's
// token counts are priced from env (USD per million tokens) and stored; at or over the budget the
// AI is skipped: chat becomes commands only and drafts use the template. One warning per month.

const num = (v: string | undefined, fallback: number) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : fallback);
// Defaults are Nebius's prices for Qwen3-30B-A3B-Instruct-2507; set both when changing model.
export const prices = () => ({ in: num(process.env.LLM_PRICE_IN_PER_M, 0.1), out: num(process.env.LLM_PRICE_OUT_PER_M, 0.3) });
export const monthlyBudget = () => num(process.env.LLM_MONTHLY_BUDGET_USD, 20);
export const costOf = (tokensIn: number, tokensOut: number) => (tokensIn * prices().in + tokensOut * prices().out) / 1e6;

const monthStart = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
let cache: { month: number; usd: number; at: number } | null = null;
let warned = -1;

/** For tests. */
export function resetBudget() {
  cache = null;
  warned = -1;
}

async function spent(now: Date): Promise<number> {
  const month = monthStart(now).getTime();
  // Read at most once a minute per instance; between reads, this instance's own spend is added.
  if (!cache || cache.month !== month || now.getTime() - cache.at > 60_000) {
    cache = { month, usd: await db().llmSpendSince(monthStart(now)), at: now.getTime() };
  }
  return cache.usd;
}

export async function overBudget(now = new Date()): Promise<boolean> {
  try {
    const usd = await spent(now);
    const over = usd >= monthlyBudget();
    if (over && warned !== monthStart(now).getTime()) {
      warned = monthStart(now).getTime();
      console.warn(`llm budget reached: $${usd.toFixed(2)} of $${monthlyBudget()} this month; chat is commands only and drafts use the template`);
    }
    return over;
  } catch (e) {
    console.warn("llm budget check failed", (e as Error).message);
    return false;
  }
}

export async function recordSpend(model: string, tokensIn: number, tokensOut: number, now = new Date()): Promise<number> {
  const usd = costOf(tokensIn, tokensOut);
  try {
    await db().addLlmSpend({ model, tokensIn, tokensOut, usd });
    if (cache && cache.month === monthStart(now).getTime()) cache.usd += usd;
  } catch (e) {
    console.warn("llm spend not recorded", (e as Error).message);
  }
  return usd;
}
