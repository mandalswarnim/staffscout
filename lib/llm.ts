// Minimal OpenAI-compatible client. Works with Nebius Token Factory, OpenAI, etc.
export async function complete(system: string, user: string, timeoutMs = 8000): Promise<string | null> {
  const base = process.env.LLM_BASE_URL;
  const key = process.env.LLM_API_KEY;
  if (!base || !key) return null;
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.LLM_MODEL || "gpt-4o-mini",
        temperature: 0.4,
        max_tokens: 300,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      console.warn("llm status", res.status);
      return null;
    }
    const json = (await res.json()) as any;
    return json.choices?.[0]?.message?.content?.trim() ?? null;
  } catch (e) {
    console.warn("llm failed", (e as Error).message);
    return null;
  }
}
