import { authorised } from "@/lib/cron.ts";
import { runMorning } from "@/lib/morning.ts";

// The morning iMessage to every linked member who wants it. Called daily by Vercel Cron (vercel.json).
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!authorised(req)) return new Response("Unauthorized", { status: 401 });
  const summary = await runMorning();
  console.log("morning", JSON.stringify(summary));
  return Response.json(summary);
}
