import { authorised } from "@/lib/cron.ts";
import { runDaily } from "@/lib/notify/daily.ts";

// Weekday reminders for members who asked for them (vercel.json).
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!authorised(req)) return new Response("Unauthorized", { status: 401 });
  try {
    const r = await runDaily();
    console.log("daily", JSON.stringify(r));
    return Response.json(r);
  } catch (e) {
    console.error("daily failed", (e as Error).message);
    return Response.json({ error: "daily failed" }, { status: 500 });
  }
}
