import { DEMO_STATE_MAX, demoReply } from "@/lib/demo.ts";
import { allow, clientIp } from "@/lib/ratelimit.ts";

export const dynamic = "force-dynamic";

// The landing page's demo. Sample data only: it never touches the database, the AI or a paid service.
export async function POST(req: Request) {
  if (!allow("demo:" + clientIp(req), 20, 60_000)) {
    return Response.json({ error: "The demo is busy. Try again in a minute." }, { status: 429 });
  }
  const raw = await req.text();
  if (raw.length > DEMO_STATE_MAX + 2000) return Response.json({ error: "Enter a shorter message." }, { status: 413 });
  let body: { text?: unknown; state?: unknown } = {};
  try {
    body = JSON.parse(raw) ?? {};
  } catch {}
  const text = String(body.text ?? "").trim().slice(0, 300);
  if (!text) return Response.json({ error: "Enter a message." }, { status: 400 });
  const t0 = Date.now();
  const { reply, state } = await demoReply(text, body.state);
  return Response.json({ reply, state, ms: Date.now() - t0 }, { headers: { "Cache-Control": "no-store" } });
}
