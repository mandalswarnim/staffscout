import { db } from "@/lib/db.ts";
import { session, unauthorized } from "@/lib/session.ts";
export const dynamic = "force-dynamic";

const field = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);

// The agency profile used in every pitch, email and call script. Admins only.
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  if (!me.isAdmin) return Response.json({ error: "Only an agency admin can change this." }, { status: 403 });
  // The message sheet asks once for the two names a message is signed with, and changes nothing else.
  if (req.headers.get("content-type")?.includes("application/json")) {
    const j = await req.json().catch(() => ({}));
    const name = String(j.name ?? "").trim().slice(0, 80);
    const senderName = String(j.senderName ?? "").trim().slice(0, 60);
    if (!name || !senderName) return Response.json({ error: "Add your agency's name and your own." }, { status: 400 });
    await db().updateProfile(me.org.id, { name, senderName });
    return Response.json({ ok: true });
  }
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
    // Unticked is test mode. A live email still needs replyTo (checked in sendEmail).
    outreachLive: f.get("outreachLive") === "on",
  });
  return Response.redirect(new URL("/settings?saved=1", req.url), 303);
}
