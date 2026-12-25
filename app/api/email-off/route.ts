import { db } from "@/lib/db.ts";
import { offFrom } from "@/lib/notify/email.ts";

// "Turn it off" in the daily email. Opening the link only shows a button, since mail scanners open
// links too; the button, or an email app's own unsubscribe, posts here.
const page = (body: string, status = 200) =>
  new Response(`<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Daily email: StaffScout</title><body style="font:16px system-ui;max-width:30rem;margin:4rem auto;padding:0 1rem">${body}</body></html>`, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
const BAD = "<p>This link isn’t valid any more. You can turn the email off in Settings.</p>";

export function GET(req: Request) {
  return offFrom(new URL(req.url).searchParams)
    ? page('<h1>Turn off the daily email?</h1><form method="post"><button style="font:inherit;padding:.75rem 1.25rem">Turn it off</button></form>')
    : page(BAD, 400);
}

export async function POST(req: Request) {
  const who = offFrom(new URL(req.url).searchParams);
  if (!who) return page(BAD, 400);
  await db().setDailyEmail(who.userId, who.orgId, false);
  return page("<h1>Done.</h1><p>You won’t get the daily email any more.</p>");
}
