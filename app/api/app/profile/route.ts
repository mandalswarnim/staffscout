import { db } from "@/lib/db.ts";
import { session, unauthorized } from "@/lib/session.ts";
export const dynamic = "force-dynamic";

const field = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);

// The agency profile used in every pitch, email and call script. Admins only.
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  if (!me.isAdmin) return Response.json({ error: "Only an agency admin can change this." }, { status: 403 });
  const f = await req.formData();
  const replyTo = field(f, "replyTo", 200);
  if (replyTo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(replyTo)) {
    return Response.redirect(new URL("/settings?error=email", req.url), 303);
  }
  await db().updateProfile(me.org.id, {
    name: field(f, "name", 80),
    senderName: field(f, "senderName", 60),
    pitch: field(f, "pitch", 300),
    proof: field(f, "proof", 200),
    replyTo,
    // Live outreach needs an inbox for replies and opt-outs.
    outreachLive: f.get("outreachLive") === "on" && !!replyTo,
  });
  return Response.redirect(new URL("/settings?saved=1", req.url), 303);
}
