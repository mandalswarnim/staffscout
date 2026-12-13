import { handle } from "@/lib/brain.ts";
import { db } from "@/lib/db.ts";
import { redact } from "@/lib/privacy.ts";
import { allow, clientIp } from "@/lib/ratelimit.ts";

export const dynamic = "force-dynamic";

const DEMO_PER_DAY = Number(process.env.DEMO_MESSAGES_PER_DAY) || 400;

// The public demo on the landing page: sample venues only, no contact lookups, no email.
// It has its own org, so it can never reach an agency's data.
export async function POST(req: Request) {
  if (!allow(clientIp(req), 10, 60_000)) {
    return Response.json({ error: "Slow down a little: try again in a minute." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const text = String(body.text ?? body.message ?? "").slice(0, 300);
  const store = db();
  const org = await store.ensureOrg("demo", "Demo Staffing");
  const today = new Date(new Date().toISOString().slice(0, 10));
  if ((await store.usageSince("demo", "demo", today)) >= DEMO_PER_DAY) {
    return Response.json({ error: "The demo is busy today. Start a free trial to keep going." }, { status: 429 });
  }
  await store.addUsage("demo", "demo");
  const t0 = Date.now();
  const reply = await handle({ org, userId: "demo", demo: true }, text);
  const at = new Date().toISOString();
  await store.addTurn("demo", { at, user: "demo", role: "user", text: redact(text) });
  await store.addTurn("demo", { at, user: "demo", role: "agent", text: redact(reply) });
  return Response.json({ reply, ms: Date.now() - t0 });
}
