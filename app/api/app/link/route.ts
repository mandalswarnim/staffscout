import { db } from "@/lib/db.ts";
import { session, unauthorized } from "@/lib/session.ts";
export const dynamic = "force-dynamic";

// A one-time code the member texts to the StaffScout number ("LINK ABCD-EFGH") to connect their
// iMessage to their account. It expires after 15 minutes.
export async function POST() {
  const me = await session();
  if (!me) return unauthorized();
  const code = await db().createLinkCode(me.userId, me.org.id);
  return Response.json({ code, number: process.env.LINQ_PHONE_NUMBER ?? "" });
}

export async function DELETE() {
  const me = await session();
  if (!me) return unauthorized();
  await db().unlink(me.userId, me.org.id);
  return Response.json({ ok: true });
}
