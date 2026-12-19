import { demoReply } from "@/lib/demo.ts";
import { db } from "@/lib/db.ts";
import { hashUser } from "@/lib/privacy.ts";
import { allow, clientIp } from "@/lib/ratelimit.ts";

export const dynamic = "force-dynamic";

const DEMO_PER_DAY = Number(process.env.DEMO_MESSAGES_PER_DAY) || 400;

export async function POST(req: Request) {
  const client = hashUser("demo-ip:" + clientIp(req));
  const busy = () => Response.json({ error: "The demo is busy. Try again later." }, { status: 429 });
  if (!allow(client, 10, 60_000)) return busy();
  const body = await req.json().catch(() => null);
  const text = String(body?.text ?? body?.message ?? "").trim().slice(0, 300);
  if (!text) return Response.json({ error: "Enter a message." }, { status: 400 });
  const token = typeof body.session === "string" && /^[a-f0-9-]{36}$/.test(body.session)
    ? body.session : crypto.randomUUID();
  const store = db();
  await store.ensureOrg("demo", "Demo Staffing");
  const today = new Date(new Date().toISOString().slice(0, 10));
  if (!(await store.reserveUsage("demo", "demo", today, DEMO_PER_DAY, client))) return busy();
  const t0 = Date.now();
  const reply = await demoReply(token, text, store);
  return Response.json({ reply, ms: Date.now() - t0 }, { headers: { "Cache-Control": "no-store" } });
}
