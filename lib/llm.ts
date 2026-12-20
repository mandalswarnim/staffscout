import { overBudget, recordSpend } from "./chat/budget.ts";

// Minimal OpenAI-compatible client. Works with Nebius Token Factory, OpenAI, etc.
// Every call checks the monthly budget first and records its tokens after (lib/chat/budget.ts).

export type LlmMessage = { role: "system" | "user" | "assistant"; content: string };
export type LlmResult = { text: string; model: string; tokensIn: number; tokensOut: number; ms: number };
export type LlmOpts = { maxTokens?: number; temperature?: number; timeoutMs?: number; json?: boolean };

export const llmModel = () => process.env.LLM_MODEL || "gpt-4o-mini";
export const llmReady = () => !!(process.env.LLM_BASE_URL && process.env.LLM_API_KEY);

export async function llm(messages: LlmMessage[], { maxTokens = 300, temperature = 0.4, timeoutMs = 8000, json = false }: LlmOpts = {}): Promise<LlmResult | null> {
  const base = process.env.LLM_BASE_URL;
  const key = process.env.LLM_API_KEY;
  if (!base || !key) return null;
  if (await overBudget()) return null;
  const model = llmModel();
  const t0 = Date.now();
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        messages,
        ...(json ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      console.warn("llm status", res.status);
      return null;
    }
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    const tokensIn = body.usage?.prompt_tokens ?? 0;
    const tokensOut = body.usage?.completion_tokens ?? 0;
    await recordSpend(model, tokensIn, tokensOut);
    const text = body.choices?.[0]?.message?.content?.trim();
    return text ? { text, model, tokensIn, tokensOut, ms: Date.now() - t0 } : null;
  } catch (e) {
    console.warn("llm failed", (e as Error).message);
    return null;
  }
}

/** One system and one user message, the text back (or null). Used for drafting. */
export async function complete(system: string, user: string, timeoutMs = 8000): Promise<string | null> {
  const r = await llm([{ role: "system", content: system }, { role: "user", content: user }], { timeoutMs });
  return r?.text ?? null;
}
