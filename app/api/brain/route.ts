import { handle } from "@/lib/brain.ts";
import { addTurn } from "@/lib/store.ts";
import { hashWebUser, redact } from "@/lib/privacy.ts";

export const dynamic = "force-dynamic";

// Judges can test the agent here without an iPhone.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const text = String(body.text ?? body.message ?? "").slice(0, 500);
  const user = hashWebUser(String(body.user ?? "web-demo"));
  const t0 = Date.now();
  const reply = await handle(user, text);
  await addTurn({ at: new Date().toISOString(), user, role: "user", text: redact(text) });
  await addTurn({ at: new Date().toISOString(), user, role: "agent", text: redact(reply) });
  return Response.json({ reply, ms: Date.now() - t0 });
}
