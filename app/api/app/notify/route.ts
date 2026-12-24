import { session, unauthorized } from "@/lib/session.ts";
import { db } from "@/lib/db.ts";
import { push, subOf } from "@/lib/notify/push.ts";
import { email } from "@/lib/notify/email.ts";

// The signed-in member's own reminders: this phone or browser, and the daily email.
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  const j = await req.json().catch(() => ({}));
  const store = db();
  if (j.verb === "email" && typeof j.on === "boolean") {
    if (j.on && !email.ready()) return Response.json({ ok: false }, { status: 503 });
    await store.setDailyEmail(me.userId, me.org.id, j.on);
    return Response.json({ ok: true });
  }
  if (j.verb === "off" && typeof j.endpoint === "string") {
    await store.removePush(j.endpoint, me.userId);
    return Response.json({ ok: true });
  }
  if (j.verb === "on") {
    const sub = subOf(j.sub);
    if (!sub || !push.ready()) return Response.json({ ok: false }, { status: sub ? 503 : 400 });
    await store.savePush(me.userId, me.org.id, sub);
    const note = { title: "StaffScout", body: "Reminders are on for this device.", url: "/dashboard" };
    const ok = await push.send({ userId: me.userId, orgId: me.org.id, dailyEmail: false, pushes: [sub] }, note);
    if (!ok) await store.removePush(sub.endpoint, me.userId);
    return Response.json({ ok }, { status: ok ? 200 : 502 });
  }
  return Response.json({ ok: false }, { status: 400 });
}
