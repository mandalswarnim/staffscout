import { overBudget, recordSpend } from "./chat/budget.ts";

// Minimal OpenAI-compatible client. Works with Nebius Token Factory, OpenAI, etc.
// Every call checks the monthly budget first and records its tokens after (lib/chat/budget.ts).

export type LlmMessage = { role: "system" | "user" | "assistant"; content: string };
export type LlmResult = { text: string; model: string; tokensIn: number; tokensOut: number; ms: number };
/** `onDelta`: stream the answer, calling it with each new piece of text. */
export type LlmOpts = { maxTokens?: number; temperature?: number; timeoutMs?: number; json?: boolean; onDelta?: (text: string) => void };

type Usage = { prompt_tokens?: number; completion_tokens?: number };

export const llmModel = () => process.env.LLM_MODEL || "gpt-4o-mini";
export const llmReady = () => !!(process.env.LLM_BASE_URL && process.env.LLM_API_KEY);

export async function llm(messages: LlmMessage[], { maxTokens = 300, temperature = 0.4, timeoutMs = 8000, json = false, onDelta }: LlmOpts = {}): Promise<LlmResult | null> {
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
        ...(onDelta ? { stream: true, stream_options: { include_usage: true } } : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      console.warn("llm status", res.status);
      return null;
    }
    let content = "";
    let usage: Usage | undefined;
    if (onDelta && res.body && (res.headers.get("content-type") ?? "").includes("text/event-stream")) {
      // Server-sent events: "data: {chunk}" lines, then "data: [DONE]". Usage comes in the last chunk.
      const decoder = new TextDecoder();
      let buf = "";
      for await (const bytes of res.body as unknown as AsyncIterable<Uint8Array>) {
        buf += decoder.decode(bytes, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]") continue;
          try {
            const chunk = JSON.parse(data) as { choices?: { delta?: { content?: string } }[]; usage?: Usage };
            const piece = chunk.choices?.[0]?.delta?.content ?? "";
            if (piece) {
              content += piece;
              onDelta(piece);
            }
            if (chunk.usage) usage = chunk.usage;
          } catch {
            // A partial or odd line: skip it.
          }
        }
      }
    } else {
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: Usage };
      content = body.choices?.[0]?.message?.content ?? "";
      usage = body.usage;
    }
    const tokensIn = usage?.prompt_tokens ?? 0;
    const tokensOut = usage?.completion_tokens ?? 0;
    await recordSpend(model, tokensIn, tokensOut);
    const text = content.trim();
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
